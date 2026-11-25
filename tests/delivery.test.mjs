import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// delivery.ts imports "server-only"; check its rules through the source so the test stays dependency-free.
const src = readFileSync(new URL('../src/lib/delivery.ts', import.meta.url), 'utf8');
const route = readFileSync(new URL('../src/app/api/orders/[id]/route.ts', import.meta.url), 'utf8');

test('only an explicit allowlist shows card secrets; everything else defaults to service', () => {
  const allow = [...src.matchAll(/"([0-9a-f-]{36})", \/\/ (.+)/g)].map(m => m[2]);
  assert.equal(allow.length, 4);
  for (const name of allow) assert.match(name, /成品号|谷歌邮箱|支付联调测试/);
  const body = src.slice(src.indexOf('export function deliveryModeFor'));
  assert.ok(body.indexOf('"sms"') < body.indexOf('"recharge"') && body.indexOf('"recharge"') < body.indexOf('"card"'));
  assert.match(body, /return "service";\s*}\s*$/);
});

test('order API reads the card secret only in card mode', () => {
  assert.match(route, /\.select\(mode === "card" \? "id,secret" : "id"\)/);
  assert.match(route, /if \(mode === "card" && "secret" in card\) secret = /);
  assert.ok(!/secret = card\.secret[^;]*;\s*$/m.test(route.replace(/if \(mode === "card"[^\n]*\n/, '')));
});
