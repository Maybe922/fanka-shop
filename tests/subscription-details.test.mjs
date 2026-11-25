import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickSubscriptionDetails, currencyLabel, platformLabel, periodLabel, daysLeft, ageLabel, beijingDate } from '../src/lib/subscription-details.ts';
import { inspectAccountSession, refineWithDetails, sessionQueryInput } from '../src/lib/account-check.ts';

// Synthetic response shaped like accounts/check/v4-2023-04-27 (all values invented).
const ACCOUNT = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const response = (entitlement = {}, last = {}, account = {}) => ({
  user_created_at: '2026-05-06T06:44:14Z',
  account_ordering: [ACCOUNT, 'other-workspace'],
  accounts: {
    [ACCOUNT]: {
      account: { account_id: ACCOUNT, account_user_id: 'secret-user-id', structure: 'personal', plan_type: 'plus', plan_display_name: 'Plus', created_time: '2026-05-06T06:44:14.053208Z', ...account },
      entitlement: { subscription_id: 'secret-sub', has_active_subscription: true, expires_at: '2026-12-11T09:22:29+00:00', renews_at: '2026-12-11T03:22:29+00:00', cancels_at: null, billing_period: 'monthly', billing_currency: 'PHP', is_delinquent: false, ...entitlement },
      last_active_subscription: { subscription_id: 'secret-sub', purchase_origin_platform: 'chatgpt_web', will_renew: false, ...last },
    },
    'other-workspace': { account: { structure: 'workspace', plan_type: 'team' }, entitlement: { has_active_subscription: true } },
  },
});

test('picks only whitelisted fields for the exact session account', () => {
  const d = pickSubscriptionDetails(response(), ACCOUNT);
  assert.deepEqual(d, {
    planType: 'plus', planName: 'Plus', structure: 'personal', active: true,
    expiresAt: '2026-12-11T09:22:29.000Z', renewsAt: '2026-12-11T03:22:29.000Z', cancelsAt: null,
    billingPeriod: 'monthly', billingCurrency: 'PHP', willRenew: false, purchasePlatform: 'chatgpt_web',
    delinquent: false, createdAt: '2026-05-06T06:44:14.053Z',
  });
  assert.ok(!JSON.stringify(d).includes('secret'));
});

test('never falls back to another workspace or prototype keys', () => {
  assert.equal(pickSubscriptionDetails(response(), 'missing-account'), null);
  assert.equal(pickSubscriptionDetails(response(), '__proto__'), null);
  assert.equal(pickSubscriptionDetails(null, ACCOUNT), null);
  assert.equal(pickSubscriptionDetails({ accounts: [] }, ACCOUNT), null);
});

test('malformed or missing fields become null, not guesses', () => {
  const d = pickSubscriptionDetails(response({ expires_at: 'soon', has_active_subscription: 'yes', billing_currency: 7 }, { will_renew: undefined }), ACCOUNT);
  assert.equal(d.expiresAt, null);
  assert.equal(d.active, null);
  assert.equal(d.billingCurrency, null);
  assert.equal(d.willRenew, null);
});

test('display labels', () => {
  assert.equal(currencyLabel('PHP'), '菲律宾比索 · PHP');
  assert.equal(currencyLabel('XYZ'), 'XYZ');
  assert.equal(platformLabel('chatgpt_web'), '网页订阅');
  assert.equal(platformLabel('ios'), '苹果 App Store');
  assert.equal(platformLabel('android'), 'Google Play');
  assert.equal(platformLabel('something_new'), '其他渠道');
  assert.equal(periodLabel('monthly'), '月付');
  assert.equal(periodLabel('annual'), '年付');
  const now = Date.parse('2026-11-25T11:49:00Z');
  assert.equal(daysLeft('2026-12-11T09:22:29Z', now), 15);
  assert.equal(beijingDate('2026-12-11T09:22:29Z'), '2026/12/11');
  assert.equal(ageLabel('2026-05-06T06:44:14Z', now), '6 个月前');
});

const session = { user: { email: 'test@example.invalid', name: '小双' }, accessToken: 'h.p.s', expires: '2027-01-01T00:00:00Z', account: { id: ACCOUNT, planType: 'plus', structure: 'personal', createdTime: 1778049854.05 } };
const now = Date.parse('2026-11-25T11:49:00Z');

test('basic result carries name and creation time but no credentials', () => {
  const r = inspectAccountSession(JSON.stringify(session), now);
  assert.equal(r.status, 'member');
  assert.equal(r.name, '小双');
  assert.equal(r.createdAt, new Date(1778049854050).toISOString());
  assert.ok(!JSON.stringify(r).includes('h.p.s') && !JSON.stringify(r).includes(ACCOUNT));
  assert.deepEqual(sessionQueryInput(JSON.stringify(session)), { accessToken: 'h.p.s', accountId: ACCOUNT });
  assert.equal(sessionQueryInput(JSON.stringify({ ...session, account: { id: '../x' } })), null);
  assert.equal(sessionQueryInput('not json'), null);
});

test('online details refine the verdict', () => {
  const basic = inspectAccountSession(JSON.stringify(session), now);
  assert.equal(refineWithDetails(basic, pickSubscriptionDetails(response(), ACCOUNT)).status, 'member');
  const lapsed = refineWithDetails(basic, pickSubscriptionDetails(response({ has_active_subscription: false }), ACCOUNT));
  assert.equal(lapsed.status, 'ready');
  assert.equal(lapsed.planLabel, '免费版（付费订阅已结束）');
  const team = refineWithDetails(basic, pickSubscriptionDetails(response({}, {}, { structure: 'workspace', plan_type: 'team' }), ACCOUNT));
  assert.equal(team.status, 'workspace');
  const expiredLogin = inspectAccountSession(JSON.stringify({ ...session, expires: '2020-01-01T00:00:00Z' }), now);
  assert.equal(refineWithDetails(expiredLogin, pickSubscriptionDetails(response({ has_active_subscription: false }), ACCOUNT)).status, 'expired');
});
