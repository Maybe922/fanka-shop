import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PROPERTY_ID, validSignature, noticeFromPayload, openLedger, deliverNotice, handleWebhook, sendEmailNotice, NOTICE_RECIPIENT } from '../src/lib/tawk-webhook.mjs';

const secret = 'test-webhook-secret';
const payload = { event: 'chat:start', property: { id: PROPERTY_ID }, chatId: 'test-chat-123',
  time: '2026-11-02T08:00:00Z', message: { sender: { type: 'visitor' }, text: 'PRIVATE-MESSAGE' },
  visitor: { email: 'PRIVATE-EMAIL', name: 'PRIVATE-NAME' } };
const signed = (body, signature) => new Request('https://example.test/api/tawk', {
  method: 'POST', body, headers: { 'x-tawk-signature': signature ?? createHmac('sha1', secret).update(body).digest('hex') },
});

test('raw body signature rejects tampering and malformed signatures', () => {
  const raw = JSON.stringify(payload);
  const sig = createHmac('sha1', secret).update(raw).digest('hex');
  assert.equal(validSignature(raw, sig, secret), true);
  assert.equal(validSignature(raw + ' ', sig, secret), false);
  for (const bad of ['', 'z'.repeat(40), 'ab', null]) assert.equal(validSignature(raw, bad, secret), false);
});

test('only visitor-start events for this property create minimal notifications', () => {
  assert.equal(noticeFromPayload({ ...payload, event: 'chat:end' }), null);
  assert.equal(noticeFromPayload({ ...payload, message: { sender: { type: 'agent' } } }), null);
  assert.throws(() => noticeFromPayload({ ...payload, property: { id: 'wrong' } }));
  assert.throws(() => noticeFromPayload({ ...payload, chatId: '../../bad' }));
  assert.throws(() => noticeFromPayload({ ...payload, time: 'bad' }));
  assert.equal(JSON.stringify(noticeFromPayload(payload)).includes('PRIVATE'), false);
});

test('concurrent delivery and restart deduplicate; failed sends remain retryable', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tawk-test-'));
  let db = openLedger(path.join(dir, 'test.sqlite'));
  const notice = noticeFromPayload(payload);
  let release;
  try {
    const pending = deliverNotice(db, notice, () => new Promise(resolve => { release = resolve; }));
    assert.equal(await deliverNotice(db, notice, () => assert.fail('duplicate send')), 'retry');
    release(true);
    assert.equal(await pending, 'sent');
    db.close(); db = openLedger(path.join(dir, 'test.sqlite'));
    assert.equal(await deliverNotice(db, notice, () => assert.fail('repeat after restart')), 'duplicate');
    const other = { ...notice, key: 'failed' };
    assert.equal(await deliverNotice(db, other, async () => false), 'retry');
    assert.equal(await deliverNotice(db, other, async () => true, Date.now() + 60000), 'sent');
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('HTTP handler validates before sending and returns failure for webhook retries', async () => {
  const db = openLedger(':memory:');
  let sends = 0;
  const send = async () => { sends++; return true; };
  try {
    assert.equal((await handleWebhook(signed(JSON.stringify(payload), 'bad'), {secret}, send, db)).status, 401);
    assert.equal((await handleWebhook(signed('x'.repeat(65537)), {secret}, send, db)).status, 413);
    assert.equal((await handleWebhook(signed('{bad'), {secret}, send, db)).status, 400);
    assert.equal(sends, 0);
    assert.equal((await handleWebhook(signed(JSON.stringify(payload)), {secret}, send, db)).status, 200);
    assert.equal((await handleWebhook(signed(JSON.stringify(payload)), {secret}, send, db)).status, 200);
    assert.equal(sends, 1);
    const another = JSON.stringify({ ...payload, chatId: 'another' });
    assert.equal((await handleWebhook(signed(another), {secret}, async () => {throw Error('network');}, db)).status, 503);
  } finally { db.close(); }
});


test('email goes only to merchant with stable message ID and no customer message', async () => {
  const sent = [];
  const transport = { sendMail: async (mail) => { sent.push(mail); return {accepted:[NOTICE_RECIPIENT]}; } };
  const notice = noticeFromPayload(payload);
  assert.equal(await sendEmailNotice(notice, {}, transport), true);
  assert.equal(await sendEmailNotice(notice, {}, transport), true);
  assert.equal(sent[0].to, 'maybeeric173@gmail.com');
  assert.equal(sent[0].messageId, sent[1].messageId);
  assert.match(sent[0].text, /https:\/\/dashboard.tawk.to/);
  assert.equal(JSON.stringify(sent).includes('PRIVATE'), false);
  assert.equal(await sendEmailNotice(notice, {}, {sendMail:async()=>({accepted:[]})}), false);
});
