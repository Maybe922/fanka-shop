import { DatabaseSync } from 'node:sqlite';

const ADMIN_URL = 'https://cngptplus.shop/admin?tab=orders';
const PAGE_SIZE = 100;
const time = value => new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
}).format(new Date(value)).replaceAll('/', '-');

export function notification(kind, row, order = row, productName = '') {
  const eventTime = kind === 'paid' ? row.paid_at : row.updated_at;
  const lines = [kind === 'paid' ? '✅ 订单付款成功' : '🎉 本站充值成功',
    `商品：${String(productName || '商城商品').replace(/[\r\n]/g, ' ').slice(0, 120)}`,
    `订单号：${order.trade_order_id}`];
  if (kind === 'paid') lines.push(`实付金额：¥${(order.amount_cents / 100).toFixed(2)}`);
  lines.push(`${kind === 'paid' ? '付款' : '成功确认'}时间：${time(eventTime)}（北京时间）`);
  if (kind === 'recharged') lines.push('通道已确认成功，订单显示「已兑换」。');
  return { key: `${kind}:${order.id}`, kind, orderId: order.id, eventTime,
    text: lines.join('\n'), replyMarkup: { inline_keyboard: [[{ text: '查看后台订单', url: ADMIN_URL }]] } };
}

export function openLedger(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`pragma busy_timeout=5000;
    create table if not exists meta (key text primary key, value text not null);
    create table if not exists notices (
      event_key text primary key, kind text not null, order_id text not null,
      event_time text not null, payload text not null,
      status text not null default 'pending', attempts integer not null default 0,
      next_attempt_at integer not null default 0, telegram_message_id integer,
      sent_at text, last_error text
    );`);
  return db;
}

export function initializeLedger(db, enabledAt, chatId) {
  if (!Number.isFinite(Date.parse(enabledAt))) throw Error('Invalid notification start time');
  const previous = db.prepare('select value from meta where key=?');
  // Never silently change recipients or rewind the initial scan on a restart.
  for (const [key, value] of [['enabled_at', enabledAt], ['chat_id', String(chatId)]]) {
    const existing = previous.get(key)?.value;
    if (existing !== undefined && existing !== value) throw Error(`Notification ledger configuration changed: ${key}`);
    db.prepare('insert or ignore into meta values (?,?)').run(key, value);
  }
}

export function savePage(db, kind, rows, events) {
  if (!rows.length) return;
  const last = rows.at(-1);
  const cursor = { at: kind === 'paid' ? last.paid_at : last.updated_at, id: last.id };
  db.exec('begin immediate');
  try {
    const insert = db.prepare('insert into notices(event_key,kind,order_id,event_time,payload) values (?,?,?,?,?) on conflict(event_key) do nothing');
    for (const event of events) insert.run(event.key, event.kind, event.orderId, event.eventTime, JSON.stringify(event));
    db.prepare('insert or replace into meta values (?,?)').run(`cursor:${kind}`, JSON.stringify(cursor));
    db.exec('commit');
  } catch (error) { db.exec('rollback'); throw error; }
}

export function sourceQuery(kind, cursor, enabledAt) {
  const column = kind === 'paid' ? 'paid_at' : 'updated_at';
  const query = new URLSearchParams({ select: kind === 'paid'
    ? 'id,trade_order_id,product_id,amount_cents,paid_at'
    : 'id,order_id,state,confirmed,updated_at',
    order: `${column}.asc,id.asc`, limit: String(PAGE_SIZE),
    [column]: `gte.${enabledAt}` });
  if (kind === 'paid') query.set('status', 'eq.paid');
  else { query.set('state', 'eq.succeeded'); query.set('confirmed', 'eq.true'); }
  if (cursor) query.set('or', `(${column}.gt.${cursor.at},and(${column}.eq.${cursor.at},id.gt.${cursor.id}))`);
  return `${kind === 'paid' ? 'orders' : 'recharge_orders'}?${query}`;
}

export async function collectNotices({ db, enabledAt, read }) {
  let queued = 0;
  const productCache = new Map();
  async function product(id) {
    if (!productCache.has(id)) {
      const rows = await read(`products?${new URLSearchParams({ select: 'name', id: `eq.${id}` })}`);
      productCache.set(id, rows[0]?.name || '商城商品');
    }
    return productCache.get(id);
  }
  for (const kind of ['paid', 'recharged']) {
    // Bounded work per run; durable cursors resume the backlog next minute.
    for (let page = 0; page < 10; page++) {
      const value = db.prepare('select value from meta where key=?').get(`cursor:${kind}`)?.value;
      const rows = await read(sourceQuery(kind, value ? JSON.parse(value) : null, enabledAt));
      if (!rows.length) break;
      const events = [];
      for (const row of rows) {
        if (kind === 'paid') events.push(notification(kind, row, row, await product(row.product_id)));
        else {
          // Recheck confirmed terminal state before creating a success notice.
          if (row.state !== 'succeeded' || row.confirmed !== true) throw Error('Unconfirmed recharge in success scan');
          const orders = await read(`orders?${new URLSearchParams({ select: 'id,trade_order_id,product_id', id: `eq.${row.order_id}`, status: 'eq.paid' })}`);
          if (!orders[0]) throw Error('Recharge order unavailable; scan retained for retry');
          events.push(notification(kind, row, orders[0], await product(orders[0].product_id)));
        }
      }
      savePage(db, kind, rows, events); queued += events.length;
      if (rows.length < PAGE_SIZE) break;
    }
  }
  return queued;
}

export async function deliverNotices({ db, send, now = Date.now, limit = 20 }) {
  let sent = 0, failed = 0;
  const rows = db.prepare("select * from notices where status='pending' and next_attempt_at<=? order by event_time,event_key limit ?").all(now(), limit);
  for (const row of rows) {
    const attempt = row.attempts + 1;
    db.prepare('update notices set attempts=? where event_key=?').run(attempt, row.event_key);
    try {
      const result = await send(JSON.parse(row.payload));
      if (result.ok === true && Number.isSafeInteger(result.messageId)) {
        db.prepare("update notices set status='sent',telegram_message_id=?,sent_at=?,last_error=null where event_key=?").run(result.messageId, new Date(now()).toISOString(), row.event_key);
        sent++;
      } else {
        const delay = Math.min(3600, Math.max(60, Number(result.retryAfter) || 0, 30 * 2 ** Math.min(attempt, 7)));
        const status = result.permanent ? 'blocked' : 'pending';
        db.prepare('update notices set status=?,next_attempt_at=?,last_error=? where event_key=?')
          .run(status, now() + delay * 1000, `telegram_${Number(result.code) || 'unavailable'}`, row.event_key);
        failed++;
        // Respect the bot-wide Retry-After; don't hammer other queued notices.
        if (result.code === 429) break;
      }
    } catch {
      db.prepare('update notices set next_attempt_at=?,last_error=? where event_key=?')
        .run(now() + Math.min(3600, 30 * 2 ** Math.min(attempt, 7)) * 1000, 'transport_uncertain', row.event_key);
      failed++;
      break;
    }
  }
  return { sent, failed };
}
