import "server-only";
import type { RechargeState } from "@/lib/recharge/policy";

export type ProviderResult = {
  state: RechargeState; confirmed: boolean; message: string; delay: number;
  requestId: string | null; httpStatus: number | null; errorCode: string | null;
};
// Hongyun API v3 (https://hongyunai.pro/api/v3/llms.txt). The channel is detected from the card, so no product is sent.
const BASE = "https://hongyunai.pro/api/v3/orders";
// v2 overload codes; v3 does not document them, kept so a "nothing was created" overload still allows an identical retry.
const SAFE_RETRY = new Set(["SERVICE_NOT_READY", "ORDER_WORKER_OFFLINE", "ORDER_QUEUE_BUSY"]);
const identifier = (v: unknown) => typeof v === "string" && /^[A-Za-z0-9_.:-]{1,128}$/.test(v) ? v : null;

function delaySeconds(header: string | null, value: unknown, now: number): number {
  const headerDelay = header === null ? 0 : /^\d+(\.\d+)?$/.test(header) ? Number(header) : Math.max(0, (Date.parse(header) - now) / 1000);
  return Math.max(15, Number.isFinite(headerDelay) ? Math.ceil(headerDelay) : 0, typeof value === "number" && Number.isFinite(value) ? Math.ceil(value) : 0);
}
function safeMessage(value: unknown, secrets: string[]): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  let text = value.trim();
  for (const secret of secrets) if (secret) text = text.split(secret).join("[已隐藏]");
  // An upstream error must never echo session JSON, a token, or a card into logs/storage/UI.
  if (/access.?token|refresh.?token|authorization|"user"\s*:|"credential"\s*:|[{}]/i.test(text)) return "充值通道返回错误，请携订单号及请求编号联系客服";
  return text.replace(/(?:hyv\d_|eyJ)[A-Za-z0-9_.-]+|[A-Za-z0-9_-]{16,}/g, "[已隐藏]").replace(/[\u0000-\u001f]/g, " ").slice(0, 300);
}
export function interpretResponse(status: number, body: unknown, retryAfter: string | null, method: "GET" | "POST", orderId: string, secrets: string[] = [], now = Date.now()): ProviderResult {
  const root = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const data = root.data && typeof root.data === "object" ? root.data as Record<string, unknown> : {};
  const error = root.error && typeof root.error === "object" ? root.error as Record<string, unknown> : {};
  const code = identifier(error.code);
  const base = { confirmed: false, delay: delaySeconds(retryAfter, error.retry_after_seconds ?? data.next_poll_seconds, now), requestId: identifier(root.trace_id), httpStatus: status, errorCode: code };
  // A terminal status counts only with final=true AND the original business identifier.
  if (status >= 200 && status < 300 && root.ok === true && data.order_id === orderId) {
    if ((data.status === "succeeded" || data.status === "failed") && data.final === true) {
      return { ...base, state: data.status, confirmed: true, errorCode: data.status === "failed" ? identifier(data.reason_code) : null, message: data.status === "succeeded" ? "充值成功，请回到 ChatGPT 刷新并查看订阅状态" : safeMessage(data.message, secrets) ?? "充值通道确认本次失败，请联系客服；系统不会自动重充" };
    }
    if (data.status === "processing") return { ...base, state: "processing", message: "充值处理中，请耐心等待" };
    // verifying: the channel is confirming the payment result by itself. Not a failure, not resubmittable.
    if (data.status === "verifying") return { ...base, state: "processing", message: "充值结果正在自动核验，通常 1 分钟内完成；请勿重复充值或申请退款" };
  }
  if (root.ok === false && method === "POST" && code && SAFE_RETRY.has(code)) {
    return { ...base, state: "retryable", message: "通道暂忙，已确认本次没有新建充值单。请等待后用原内容重试；不要更换账号或卡密" };
  }
  if (root.ok === false && code === "ORDER_RESULT_UNAVAILABLE") return { ...base, state: "unknown", message: "暂时无法获取原单结果，正在继续查询；请勿重复充值" };
  // 401/403 are about the shop's own key or network, never something to show a buyer verbatim.
  if (status === 401 || status === 403) return { ...base, state: "blocked", message: "充值通道暂时无法受理，请保存订单号联系客服；请勿重复充值" };
  if ([400, 409, 422].includes(status)) return { ...base, state: "blocked", message: safeMessage(error.message, secrets) ?? "充值需要人工核对，请保存订单号联系客服；请勿重复充值" };
  // 404, non-JSON errors, timeouts and unconfirmed terminal results are NEVER failure.
  return { ...base, state: "unknown", message: "充值结果尚未确认，系统将查询原单；请勿重复提交或去其他渠道重充" };
}

export async function callProvider(orderId: string, payload?: { cdk: string; credential: Record<string, unknown> }): Promise<ProviderResult> {
  const key = process.env.HONGYUN_API_KEY;
  if (!key) throw new Error("Recharge channel is not configured");
  const method = payload ? "POST" : "GET";
  try {
    const response = await fetch(`${BASE}${payload ? "" : `/${encodeURIComponent(orderId)}`}`, {
      method, headers: { Authorization: `Bearer ${key}`, ...(payload ? { "Content-Type": "application/json" } : {}) },
      // The complete session object goes through untouched; overwrite stays at its default (false).
      ...(payload ? { body: JSON.stringify({ order_id: orderId, cdk: payload.cdk, session: payload.credential }) } : {}),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000),
    });
    const body: unknown = await response.json().catch(() => null);
    const result = interpretResponse(response.status, body, response.headers.get("retry-after"), method, orderId,
      [key, payload?.cdk ?? "", typeof payload?.credential.accessToken === "string" ? payload.credential.accessToken : ""]);
    return result.requestId ? result : { ...result, requestId: identifier(response.headers.get("x-trace-id")) };
  } catch {
    return { state: "unknown", confirmed: false, delay: 15, requestId: null, httpStatus: null, errorCode: "TRANSPORT_UNCERTAIN", message: "网络响应中断，充值结果尚未确认。系统将先查询原单，请勿重复提交" };
  }
}
