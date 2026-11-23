// Run every minute under flock. Independent of payment and recharge request handlers.
import { mkdirSync, chmodSync } from 'node:fs';
import path from 'node:path';
import { setDefaultResultOrder } from 'node:dns';
import { fileURLToPath } from 'node:url';
import { openLedger, initializeLedger, collectNotices, deliverNotices } from './lib/telegram-notifications.mjs';

process.umask(0o077);
// Prefer the server's working IPv4 route when Telegram also advertises IPv6.
setDefaultResultOrder('ipv4first');
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
process.loadEnvFile(path.join(root, '.env.local'));
process.loadEnvFile(process.env.SHOP_TELEGRAM_CONFIG || path.join(root, '.env.telegram-notifications'));
const token = process.env.SHOP_TELEGRAM_BOT_TOKEN;
const chatId = process.env.SHOP_TELEGRAM_CHAT_ID;
const enabledAt = process.env.SHOP_TELEGRAM_ENABLED_AT;
if (!token || !/^-?\d+$/.test(chatId || '') || !Number.isFinite(Date.parse(enabledAt || ''))) {
  throw Error('Telegram notification configuration is incomplete');
}
const stateDir = process.env.SHOP_TELEGRAM_STATE_DIR || path.join(root, '..', 'backups', 'fanka', 'telegram-notifications');
mkdirSync(stateDir, { recursive: true, mode: 0o700 });
chmodSync(stateDir, 0o700);
const dbPath = path.join(stateDir, 'notices.sqlite');
const db = openLedger(dbPath);
chmodSync(dbPath, 0o600);
const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!base?.startsWith('https://') || !key) throw Error('Notification database access is not configured');
async function read(query) {
  let response;
  try { response = await fetch(`${base}/rest/v1/${query}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000),
    redirect: 'error', cache: 'no-store',
  }); } catch { throw Error('Notification database connection failed'); }
  if (!response.ok) throw Error(`Notification database HTTP ${response.status}`);
  const rows = await response.json();
  if (!Array.isArray(rows)) throw Error('Invalid notification database response');
  return rows;
}
async function send(event) {
  // Never expose the token-bearing URL in error logs.
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
      body: JSON.stringify({ chat_id: chatId, text: event.text, reply_markup: event.replyMarkup,
        link_preview_options: { is_disabled: true } }), signal: AbortSignal.timeout(12000),
    });
    const data = await response.json().catch(() => null);
    return { ok: response.ok && data?.ok === true, messageId: data?.result?.message_id,
      code: data?.error_code || response.status, retryAfter: data?.parameters?.retry_after,
      permanent: data?.ok === false && [400, 401, 403].includes(data.error_code) };
  } catch { throw Error('Telegram delivery response unavailable'); }
}
try {
  initializeLedger(db, enabledAt, chatId);
  let scanFailed = false;
  try { await collectNotices({ db, enabledAt, read }); }
  catch (error) { console.error('[telegram-notices] scan failed:', error.message); scanFailed = true; }
  const result = await deliverNotices({ db, send });
  if (result.sent || result.failed || scanFailed) console.log(new Date().toISOString(), JSON.stringify(result));
  const blocked = db.prepare("select count(*) as count from notices where status='blocked'").get().count;
  const heartbeat = db.prepare('insert or replace into meta values (?,?)');
  heartbeat.run('last_run_at', new Date().toISOString());
  heartbeat.run('last_scan_ok', scanFailed ? 'false' : 'true');
  if (blocked) console.error('[telegram-notices] blocked notices require review:', blocked);
  if (scanFailed || result.failed || blocked) process.exitCode = 1;
} catch (error) {
  console.error('[telegram-notices]', error.message);
  process.exitCode = 1;
} finally { db.close(); }
