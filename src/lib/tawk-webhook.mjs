import { createHmac, createHash, timingSafeEqual, randomUUID } from 'node:crypto';
import { mkdirSync, chmodSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import nodemailer from 'nodemailer';
import { sendBrevoEmail } from './brevo-api.mjs';

export const NOTICE_RECIPIENT = 'maybeeric173@gmail.com';

export const PROPERTY_ID = '6ae83ff5aa86233c321973ca';
export const DASHBOARD_URL = `https://dashboard.tawk.to/#/dashboard/${PROPERTY_ID}`;

export function validSignature(raw, signature, secret) {
  if (!secret || !/^[a-f0-9]{40}$/i.test(signature || '')) return false;
  const expected = createHmac('sha1', secret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

export function noticeFromPayload(payload) {
  if (payload?.event !== 'chat:start') return null;
  if (payload?.property?.id !== PROPERTY_ID) throw Error('Invalid property');
  if (payload?.message?.sender?.type !== 'visitor') return null;
  if (typeof payload.chatId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.chatId)
      || typeof payload.time !== 'string' || !Number.isFinite(Date.parse(payload.time))) {
    throw Error('Invalid event');
  }
  const time = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'medium', hour12: false,
  }).format(new Date(payload.time));
  return {
    key: `${PROPERTY_ID}:${payload.chatId}`,
    text: `🔔 双吉AI · 新客服咨询\n\n有访客发起了新会话，请进入 tawk.to 后台查看并回复。\n时间：${time}\n\n请在客服后台回复：${DASHBOARD_URL}`,
  };
}

export function openLedger(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS notices (
      key TEXT PRIMARY KEY, status TEXT NOT NULL, lease_until INTEGER NOT NULL,
      owner TEXT NOT NULL, attempts INTEGER NOT NULL, sent_at INTEGER
    );`);
  return db;
}

export async function deliverNotice(db, notice, send, now = Date.now()) {
  const owner = randomUUID();
  const claimed = db.prepare(`INSERT INTO notices (key,status,lease_until,owner,attempts)
    VALUES (?,'pending',?,?,1) ON CONFLICT(key) DO UPDATE SET
    lease_until=excluded.lease_until,owner=excluded.owner,attempts=notices.attempts+1
    WHERE notices.status!='sent' AND notices.lease_until<=? RETURNING key`)
    .get(notice.key, now + 45000, owner, now);
  if (!claimed) {
    return db.prepare('SELECT status FROM notices WHERE key=?').get(notice.key)?.status === 'sent'
      ? 'duplicate' : 'retry';
  }
  try {
    if (!await send(notice)) throw Error('Delivery failed');
    db.prepare("UPDATE notices SET status='sent',sent_at=?,lease_until=0 WHERE key=? AND owner=?")
      .run(Date.now(), notice.key, owner);
    return 'sent';
  } catch {
    // tawk.to retries non-2xx responses. Keep the claim briefly to avoid retry bursts.
    db.prepare('UPDATE notices SET lease_until=? WHERE key=? AND owner=?')
      .run(Date.now() + 30000, notice.key, owner);
    return 'retry';
  }
}

export function loadConfig() {
  const root = process.cwd();
  const tawk = parseEnv(readFileSync(path.join(root, '.env.tawk-notifications'), 'utf8'));
  const mail = parseEnv(readFileSync(path.join(root, '.env.local'), 'utf8'));
  if (!tawk.TAWK_WEBHOOK_SECRET || (!mail.BREVO_API_KEY && (!mail.BREVO_SMTP_USER || !mail.BREVO_SMTP_PASSWORD))) {
    throw Error('Configuration unavailable');
  }
  return {
    secret: tawk.TAWK_WEBHOOK_SECRET,
    apiKey: mail.BREVO_API_KEY,
    smtpUser: mail.BREVO_SMTP_USER,
    smtpPassword: mail.BREVO_SMTP_PASSWORD,
    stateDir: path.resolve(root, '..', 'backups', 'fanka', 'tawk-notifications'),
  };
}

export async function sendEmailNotice(notice, config, transportOverride) {
  if (!transportOverride && config.apiKey) {
    // HTTPS API: the server's provider blocks outbound SMTP ports.
    return sendBrevoEmail({
      apiKey: config.apiKey,
      sender: { name: '双吉AI 客服提醒', email: 'login@auth.cngptplus.shop' },
      to: NOTICE_RECIPIENT,
      subject: '【双吉AI】有客户发起新咨询，请及时回复',
      text: notice.text,
    });
  }
  const transport = transportOverride || nodemailer.createTransport({
    host: 'smtp-relay.brevo.com', port: 587, secure: false, requireTLS: true,
    auth: { user: config.smtpUser, pass: config.smtpPassword },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    logger: false, debug: false,
  });
  try {
    const result = await transport.sendMail({
      from: '"双吉AI 客服提醒" <login@auth.cngptplus.shop>',
      to: NOTICE_RECIPIENT,
      subject: '【双吉AI】有客户发起新咨询，请及时回复',
      text: notice.text,
      messageId: `<tawk-${createHash('sha256').update(notice.key).digest('hex')}@auth.cngptplus.shop>`,
    });
    return result.accepted?.includes(NOTICE_RECIPIENT) === true;
  } finally { if (!transportOverride) transport.close(); }
}

export async function handleWebhook(request, config, sendOverride, databaseOverride) {
  let raw;
  const reader = request.body?.getReader();
  if (!reader) return new Response('Invalid body', { status: 400 });
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 65536) { await reader.cancel(); return new Response('Too large', { status: 413 }); }
      chunks.push(value);
    }
    raw = Buffer.concat(chunks);
  } catch { return new Response('Invalid body', { status: 400 }); }
  if (!validSignature(raw, request.headers.get('x-tawk-signature'), config.secret)) {
    return new Response('Unauthorized', { status: 401 });
  }
  let notice;
  try { notice = noticeFromPayload(JSON.parse(raw.toString('utf8'))); }
  catch { return new Response('Invalid event', { status: 400 }); }
  if (!notice) return new Response('Ignored', { status: 200 });
  let db;
  try {
    if (databaseOverride) db = databaseOverride;
    else {
      mkdirSync(config.stateDir, { recursive: true, mode: 0o700 });
      const filename = path.join(config.stateDir, 'notices.sqlite');
      db = openLedger(filename);
      chmodSync(filename, 0o600);
    }
    const send = sendOverride || ((item) => sendEmailNotice(item, config));
    const result = await deliverNotice(db, notice, send);
    return new Response(result === 'retry' ? 'Retry' : 'OK', {
      status: result === 'retry' ? 503 : 200,
      ...(result === 'retry' ? { headers: { 'Retry-After': '30' } } : {}),
    });
  } catch { return new Response('Retry', { status: 503 }); }
  finally { if (db && !databaseOverride) db.close(); }
}
