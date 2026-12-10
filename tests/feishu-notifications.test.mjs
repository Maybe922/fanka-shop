import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHmac } from 'node:crypto';
import { openLedger, initializeLedger, collectNotices, deliverNotices, savePage, sourceQuery,
  feishuMessage, feishuResult, validWebhookUrl, recipientFingerprint } from '../scripts/lib/feishu-notifications.mjs';

const enabledAt = '2026-10-27T00:00:00.000Z';
const order = { id: '00000000-0000-4000-a000-000000000001', product_id: 'product-1',
  trade_order_id: 'FK-TEST', amount_cents: 11000, paid_at: '2026-10-27T01:02:03.000Z',
  // These must never be included in messages or durable notification state.
  email: 'private@example.invalid', card_secret: 'PRIVATE-CARD', accessToken: 'PRIVATE-TOKEN' };
const recharge = { id: '00000000-0000-4000-a000-000000000002', order_id: order.id,
  state: 'succeeded', confirmed: true, updated_at: '2026-10-27T01:05:00.000Z' };
const fixtureRead = async query => {
  const [table, search] = query.split('?'); const p = new URLSearchParams(search);
  if (table === 'products') return [{ name: 'ChatGPT Plus' }];
  if (table === 'orders' && p.has('id')) return [order];
  if (p.has('or')) return [];
  return table === 'orders' ? [order] : [recharge];
};

test('paid and confirmed success are durably sent once across repeated scans and process restarts', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'shop-notices-')); const file = path.join(dir, 'state.sqlite');
  let db = openLedger(file); const sent = [];
  try {
    initializeLedger(db, enabledAt, 'feishu:1234');
    await collectNotices({ db, enabledAt, read: fixtureRead });
    assert.equal(db.prepare('select count(*) as n from notices').get().n, 2);
    assert.equal(db.prepare('select count(*) as n from meta where key like ?').get('cursor:%').n, 2);
    const send = async event => { sent.push(event); return { ok: true }; };
    assert.deepEqual(await deliverNotices({ db, send }), { sent: 2, failed: 0 });
    db.close(); db = openLedger(file); initializeLedger(db, enabledAt, 'feishu:1234');
    await collectNotices({ db, enabledAt, read: fixtureRead });
    assert.deepEqual(await deliverNotices({ db, send }), { sent: 0, failed: 0 });
    assert.equal(sent.length, 2);
    assert.match(sent[0].text, /实付金额：¥110\.00/);
    assert.match(sent[0].text, /09:02:03/);
    assert.match(sent[1].text, /已兑换/);
    assert.equal(sent[0].title, '✅ 订单付款成功');
    assert.equal(sent[0].url, 'https://cngptplus.shop/admin?tab=orders');
    const stored = JSON.stringify(db.prepare('select * from notices').all());
    for (const secret of [order.email, order.card_secret, order.accessToken]) assert.ok(!stored.includes(secret));
    assert.throws(() => initializeLedger(db, enabledAt, 'feishu:9999'), /configuration changed/);
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('queries exclude unpaid, historical and unconfirmed events and paginate identical timestamps by UUID', () => {
  for (const kind of ['paid', 'recharged']) {
    const column = kind === 'paid' ? 'paid_at' : 'updated_at';
    const q = new URLSearchParams(sourceQuery(kind, { at: enabledAt, id: order.id }, enabledAt).split('?')[1]);
    assert.equal(q.get(column), `gte.${enabledAt}`);
    assert.equal(q.get('order'), `${column}.asc,id.asc`);
    assert.match(q.get('or'), new RegExp(`id.gt.${order.id}`));
    if (kind === 'paid') assert.equal(q.get('status'), 'eq.paid');
    else { assert.equal(q.get('state'), 'eq.succeeded'); assert.equal(q.get('confirmed'), 'eq.true'); }
  }
});

test('lookup failures retain the cursor; only confirmed terminal success creates a recharge notice', async () => {
  const db = openLedger(':memory:');
  try {
    initializeLedger(db, enabledAt, 'feishu:1234');
    await assert.rejects(collectNotices({ db, enabledAt, read: async q => q.startsWith('recharge_orders?')
      ? [{ ...recharge, confirmed: false }] : q.startsWith('orders?') ? [] : fixtureRead(q) }), /Unconfirmed/);
    assert.equal(db.prepare('select count(*) as n from notices').get().n, 0);
    assert.equal(db.prepare('select value from meta where key=?').get('cursor:recharged'), undefined);
    await assert.rejects(collectNotices({ db, enabledAt, read: async q => q.startsWith('orders?') ? [] : fixtureRead(q) }), /unavailable/);
    assert.equal(db.prepare('select value from meta where key=?').get('cursor:recharged'), undefined);
  } finally { db.close(); }
});

test('rate limits wait before retry, transport failures retain pending notices, permission failures are blocked', async () => {
  const db = openLedger(':memory:'); let clock = Date.parse(enabledAt); let calls = 0;
  try {
    await collectNotices({ db, enabledAt, read: fixtureRead });
    const limited = await deliverNotices({ db, now: () => clock, send: async () => { calls++; return { ok: false, code: 429, retryAfter: 120 }; } });
    assert.deepEqual(limited, { sent: 0, failed: 1 }); assert.equal(calls, 1);
    assert.equal(db.prepare('select min(next_attempt_at) as at from notices where attempts=1').get().at, clock + 120000);
    clock += 121000;
    const network = await deliverNotices({ db, now: () => clock, send: async () => { throw Error('sensitive URL must not be stored'); } });
    assert.equal(network.failed, 1);
    assert.ok(!JSON.stringify(db.prepare('select * from notices').all()).includes('sensitive'));
    clock += 3600001;
    assert.equal((await deliverNotices({ db, now: () => clock, send: async () => ({ ok: true }) })).sent, 2);
    await collectNotices({ db, enabledAt, read: fixtureRead });
    assert.equal((await deliverNotices({ db, now: () => clock, send: async () => { throw Error('must not send again'); } })).sent, 0);
    db.prepare("update notices set status='pending'").run();
    await deliverNotices({ db, now: () => clock, send: async () => ({ ok: false, permanent: true, code: 403 }) });
    assert.equal(db.prepare("select count(*) as n from notices where status='blocked'").get().n, 2);
  } finally { db.close(); }
});

test('page insertion and cursor advancement are atomic on invalid events', () => {
  const db = openLedger(':memory:');
  try {
    const event = { key: 'paid:test', kind: 'paid', orderId: order.id, eventTime: order.paid_at };
    assert.throws(() => savePage(db, 'paid', [order], [event, { ...event, key: 'paid:bad', orderId: null }]));
    assert.equal(db.prepare('select count(*) as n from notices').get().n, 0);
    assert.equal(db.prepare('select count(*) as n from meta').get().n, 0);
  } finally { db.close(); }
});

test('feishu card is signed in the body and keeps product names out of markdown', () => {
  const event = { kind: 'paid', title: '✅ 订单付款成功', text: '商品：**粗体** <at id=all></at>', url: 'https://cngptplus.shop/admin?tab=orders' };
  const body = feishuMessage(event, 'SEC', 1700000000);
  assert.equal(body.msg_type, 'interactive');
  assert.equal(body.timestamp, '1700000000');
  assert.equal(body.sign, createHmac('sha256', '1700000000\nSEC').update('').digest('base64'));
  assert.equal(body.card.header.template, 'green');
  assert.deepEqual(body.card.elements[0].text, { tag: 'plain_text', content: event.text });
  assert.equal(body.card.elements[1].actions[0].url, event.url);
  assert.ok(!JSON.stringify(body).includes('"SEC"'));
  const unsigned = feishuMessage({ ...event, kind: 'recharged' }, '');
  assert.equal(unsigned.sign, undefined); assert.equal(unsigned.card.header.template, 'blue');
});

test('feishu responses: HTTP 200 with non-zero code fails; rate limit waits; config errors block', () => {
  assert.deepEqual(feishuResult(200, { code: 0, msg: 'success', data: {} }), { ok: true });
  assert.deepEqual(feishuResult(200, { StatusCode: 0, StatusMessage: 'success' }), { ok: true });
  assert.deepEqual(feishuResult(200, { code: 11232, msg: 'frequency limited' }), { ok: false, code: 429, retryAfter: 60 });
  assert.equal(feishuResult(200, { code: 19021, msg: 'sign match fail' }).permanent, true);
  assert.equal(feishuResult(200, { code: 19024, msg: 'Key Words Not Found' }).permanent, true);
  assert.equal(feishuResult(502, null).permanent, false);
  assert.equal(feishuResult(200, null).ok, false);
});

test('only feishu hook URLs are accepted and the ledger never stores the URL', () => {
  const url = 'https://open.feishu.cn/open-apis/bot/v2/hook/0a1b2c3d-aaaa-bbbb-cccc-0123456789ab';
  assert.ok(validWebhookUrl(url));
  assert.ok(validWebhookUrl('https://open.larksuite.com/open-apis/bot/v2/hook/abc'));
  for (const bad of ['http://open.feishu.cn/open-apis/bot/v2/hook/abc', 'https://evil.example/open-apis/bot/v2/hook/abc',
    `${url}?x=1`, 'https://open.feishu.cn/open-apis/bot/v2/hook/', '', undefined]) assert.ok(!validWebhookUrl(bad));
  const fingerprint = recipientFingerprint(url);
  assert.match(fingerprint, /^feishu:[0-9a-f]{16}$/);
  assert.ok(!fingerprint.includes('0a1b2c3d'));
});

test('shared sender: alert cards, URL guard, signed POST and HTTP-200 errors', async () => {
  const { feishuCard, postFeishu } = await import('../src/lib/feishu-webhook.mjs');
  const card = feishuCard({ title: '⚠️ 已付但缺货', text: '订单 FK-1', template: 'red' });
  assert.equal(card.card.elements.length, 1);
  assert.equal(card.card.header.template, 'red');
  await assert.rejects(postFeishu('https://evil.example/open-apis/bot/v2/hook/x', card), /Invalid Feishu webhook URL/);
  const hook = 'https://open.feishu.cn/open-apis/bot/v2/hook/abc-123';
  const realFetch = globalThis.fetch; const calls = [];
  try {
    globalThis.fetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) });
      return new Response(JSON.stringify(calls.length === 1 ? { code: 0 } : { code: 19021, msg: 'sign match fail' }), { status: 200 }); };
    assert.deepEqual(await postFeishu(hook, card, 'SEC'), { ok: true });
    assert.equal(calls[0].url, hook);
    assert.ok(calls[0].body.sign && calls[0].body.timestamp);
    assert.equal((await postFeishu(hook, card)).permanent, true);
    assert.equal(calls[1].body.sign, undefined);
    globalThis.fetch = async () => { throw Error(`connect failed ${hook}`); };
    await assert.rejects(postFeishu(hook, card), error => !error.message.includes('abc-123'));
  } finally { globalThis.fetch = realFetch; }
});
