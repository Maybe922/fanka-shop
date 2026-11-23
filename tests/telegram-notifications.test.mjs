import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openLedger, initializeLedger, collectNotices, deliverNotices, savePage, sourceQuery } from '../scripts/lib/telegram-notifications.mjs';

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
    initializeLedger(db, enabledAt, '1234');
    await collectNotices({ db, enabledAt, read: fixtureRead });
    assert.equal(db.prepare('select count(*) as n from notices').get().n, 2);
    assert.equal(db.prepare('select count(*) as n from meta where key like ?').get('cursor:%').n, 2);
    const send = async event => { sent.push(event); return { ok: true, messageId: sent.length }; };
    assert.deepEqual(await deliverNotices({ db, send }), { sent: 2, failed: 0 });
    db.close(); db = openLedger(file); initializeLedger(db, enabledAt, '1234');
    await collectNotices({ db, enabledAt, read: fixtureRead });
    assert.deepEqual(await deliverNotices({ db, send }), { sent: 0, failed: 0 });
    assert.equal(sent.length, 2);
    assert.match(sent[0].text, /实付金额：¥110\.00/);
    assert.match(sent[0].text, /09:02:03/);
    assert.match(sent[1].text, /已兑换/);
    assert.equal(sent[0].replyMarkup.inline_keyboard[0][0].url, 'https://cngptplus.shop/admin?tab=orders');
    const stored = JSON.stringify(db.prepare('select * from notices').all());
    for (const secret of [order.email, order.card_secret, order.accessToken]) assert.ok(!stored.includes(secret));
    assert.throws(() => initializeLedger(db, enabledAt, '9999'), /configuration changed/);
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
    initializeLedger(db, enabledAt, '1234');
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
    assert.equal((await deliverNotices({ db, now: () => clock, send: async () => ({ ok: true, messageId: 42 }) })).sent, 2);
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
