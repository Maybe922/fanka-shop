import { createHmac } from 'node:crypto';

// 飞书群「自定义机器人」webhook：店铺发给老板的所有消息都走这里（订单/充值通知、
// 缺货/售罄告警、备份失败告警）。纯出站、无依赖，Next 路由和服务器 cron 脚本共用。
// 仅服务端使用：webhook 地址本身就是发送凭证。

/** 只接受飞书/Lark 的 hook 地址，防止配置错把消息发到别处。 */
export function validWebhookUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ['open.feishu.cn', 'open.larksuite.com'].includes(url.host)
      && /^\/open-apis\/bot\/v2\/hook\/[\w-]+$/.test(url.pathname) && !url.search && !url.hash;
  } catch { return false; }
}

/**
 * 卡片消息。正文用 plain_text 而不是 lark_md，商品名等内容无法注入格式或 @所有人。
 * @param {{ title: string, text: string, template?: string, url?: string, button?: string }} card
 */
export function feishuCard({ title, text, template = 'blue', url, button = '打开后台' }) {
  const elements = [{ tag: 'div', text: { tag: 'plain_text', content: text } }];
  if (url) elements.push({ tag: 'action', actions: [{ tag: 'button', type: 'primary',
    text: { tag: 'plain_text', content: button }, url }] });
  return { msg_type: 'interactive', card: {
    config: { wide_screen_mode: true },
    header: { template, title: { tag: 'plain_text', content: title } },
    elements,
  } };
}

/** 签名校验：base64(HmacSHA256(key = "{timestamp}\n{secret}", data = ""))，放在 body 里。 */
export function signBody(body, secret = '', nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!secret) return body;
  const timestamp = String(nowSeconds);
  return { ...body, timestamp,
    sign: createHmac('sha256', `${timestamp}\n${secret}`).update('').digest('base64') };
}

// 飞书多数错误也回 HTTP 200，以响应体 code 为准。
const RATE_LIMITED = new Set([11232]);
// 签名/时间戳、IP 白名单、关键词、地址失效、请求格式错误：重试无用，需要人工改配置。
const PERMANENT = new Set([19001, 19021, 19022, 19024, 9499]);

/** @returns {{ ok: true } | { ok: false, code: number, retryAfter?: number, permanent?: boolean }} */
export function feishuResult(status, data) {
  const code = data?.code ?? data?.StatusCode;
  if (status >= 200 && status < 300 && code === 0) return { ok: true };
  if (status === 429 || RATE_LIMITED.has(code)) return { ok: false, code: 429, retryAfter: 60 };
  return { ok: false, code: Number.isInteger(code) ? code : status,
    permanent: PERMANENT.has(code) || [400, 401, 403, 404].includes(status) };
}

/**
 * 发送一条消息。网络层失败会抛错（错误信息里不含 webhook 地址），飞书拒收则返回 ok:false。
 * @param {string} webhookUrl
 * @param {object} body feishuCard() 的结果
 * @param {string} [secret]
 * @param {number} [timeoutMs]
 */
export async function postFeishu(webhookUrl, body, secret = '', timeoutMs = 12000) {
  if (!validWebhookUrl(webhookUrl)) throw Error('Invalid Feishu webhook URL');
  let response;
  try {
    response = await fetch(webhookUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
      body: JSON.stringify(signBody(body, secret)), signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
  } catch { throw Error('Feishu delivery response unavailable'); }
  return feishuResult(response.status, await response.json().catch(() => null));
}
