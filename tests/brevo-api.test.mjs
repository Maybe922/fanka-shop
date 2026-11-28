import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sendBrevoEmail } from '../src/lib/brevo-api.mjs';

const mail = { apiKey: 'xkeysib-test', sender: { name: '双吉AI', email: 'login@auth.cngptplus.shop' }, to: 'buyer@example.invalid', subject: 's', text: 't', html: '<b>h</b>' };

test('posts to the Brevo HTTPS endpoint with the api-key header', async () => {
  let call;
  const ok = await sendBrevoEmail(mail, async (url, init) => { call = { url, init }; return Response.json({ messageId: '<m@x>' }, { status: 201 }); });
  assert.equal(ok, true);
  assert.equal(call.url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(call.init.method, 'POST');
  assert.equal(call.init.headers['api-key'], 'xkeysib-test');
  assert.deepEqual(JSON.parse(call.init.body), { sender: mail.sender, to: [{ email: mail.to }], subject: 's', textContent: 't', htmlContent: '<b>h</b>' });
});

test('anything but 201 with a messageId is a failure', async () => {
  const warn = console.warn; console.warn = () => {};
  try {
    assert.equal(await sendBrevoEmail(mail, async () => Response.json({ code: 'unauthorized' }, { status: 401 })), false);
    assert.equal(await sendBrevoEmail(mail, async () => Response.json({}, { status: 201 })), false);
    assert.equal(await sendBrevoEmail({ ...mail, html: undefined }, async (_u, init) => {
      assert.equal('htmlContent' in JSON.parse(init.body), false);
      return Response.json({ messageId: 'x' }, { status: 201 });
    }), true);
  } finally { console.warn = warn; }
});
