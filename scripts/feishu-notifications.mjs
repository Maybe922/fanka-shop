// Run every minute under flock. Independent of payment and recharge request handlers.
import { mkdirSync, chmodSync } from 'node:fs';
import path from 'node:path';
import { setDefaultResultOrder } from 'node:dns';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { openLedger, initializeLedger, collectNotices, deliverNotices, feishuMessage,
  validWebhookUrl, recipientFingerprint } from './lib/feishu-notifications.mjs';
import { postFeishu } from '../src/lib/feishu-webhook.mjs';

process.umask(0o077);
// Prefer the server's working IPv4 route when a host also advertises IPv6.
setDefaultResultOrder('ipv4first');
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
process.loadEnvFile(path.join(root, '.env.local'));
process.loadEnvFile(process.env.SHOP_FEISHU_CONFIG || path.join(root, '.env.feishu-notifications'));
const webhookUrl = process.env.SHOP_FEISHU_WEBHOOK_URL;
const secret = process.env.SHOP_FEISHU_WEBHOOK_SECRET || '';
const enabledAt = process.env.SHOP_FEISHU_ENABLED_AT;
if (!validWebhookUrl(webhookUrl)) throw Error('Feishu notification configuration is incomplete');
if (process.argv.includes('--test')) {
  // Connectivity check only: no database, no ledger.
  const event = { kind: 'paid', title: '🔔 飞书通知测试', text: '店铺通知（付款、充值、缺货/售罄、备份失败）会发到这个群。',
    url: 'https://cngptplus.shop/admin?tab=orders' };
  const result = await postFeishu(webhookUrl, feishuMessage(event), secret);
  console.log('[feishu-notices] test', result.ok ? 'sent' : `failed: feishu_${result.code}`);
  process.exit(result.ok ? 0 : 1);
}
if (!Number.isFinite(Date.parse(enabledAt || ''))) throw Error('Feishu notification start time is missing');
const stateDir = process.env.SHOP_FEISHU_STATE_DIR || path.join(root, '..', 'backups', 'fanka', 'feishu-notifications');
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
  // postFeishu never puts the token-bearing webhook URL into its errors.
  return postFeishu(webhookUrl, feishuMessage(event), secret);
}
try {
  initializeLedger(db, enabledAt, recipientFingerprint(webhookUrl));
  let scanFailed = false;
  try { await collectNotices({ db, enabledAt, read }); }
  catch (error) { console.error('[feishu-notices] scan failed:', error.message); scanFailed = true; }
  const result = await deliverNotices({ db, send, pause: () => sleep(300) });
  if (result.sent || result.failed || scanFailed) console.log(new Date().toISOString(), JSON.stringify(result));
  const blocked = db.prepare("select count(*) as count from notices where status='blocked'").get().count;
  const heartbeat = db.prepare('insert or replace into meta values (?,?)');
  heartbeat.run('last_run_at', new Date().toISOString());
  heartbeat.run('last_scan_ok', scanFailed ? 'false' : 'true');
  if (blocked) console.error('[feishu-notices] blocked notices require review:', blocked);
  if (scanFailed || result.failed || blocked) process.exitCode = 1;
} catch (error) {
  console.error('[feishu-notices]', error.message);
  process.exitCode = 1;
} finally { db.close(); }
