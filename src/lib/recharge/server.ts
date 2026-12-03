import "server-only";
import { createHash } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/server";
import { canonicalJson, parseSession, RECHARGE_WEEK_MS, type RechargeChoice, type RechargeProduct, type RechargeScope, type RechargeState, type RechargeView, UUID } from "@/lib/recharge/policy";
import { callProvider, type ProviderResult } from "@/lib/recharge/provider";

export class RechargeError extends Error {
  status: number; code?: string;
  constructor(message: string, status = 400, code?: string) { super(message); this.status = status; this.code = code; }
}
export function rechargeEnabled() { return process.env.HONGYUN_RECHARGE_ENABLED === "true" && Boolean(process.env.HONGYUN_API_KEY); }
// Payment remains "paid"; only the confirmed recharge ledger determines redemption.
export async function redeemedOrderIds(userId: string, orderIds: string[]): Promise<Set<string>> {
  if (!orderIds.length) return new Set();
  const {data,error} = await createServiceClient().from("recharge_orders")
    .select("order_id").eq("user_id",userId).in("order_id",orderIds)
    .eq("state","succeeded").eq("confirmed",true);
  if (error) throw new RechargeError("充值结果暂时无法读取，请稍后重试",503);
  return new Set((data ?? []).map(row => row.order_id));
}
export function rechargeProducts(): Record<string, RechargeProduct> {
  try {
    const value = JSON.parse(process.env.HONGYUN_PRODUCT_MAP ?? "{}");
    return Object.fromEntries(Object.entries(value).filter(([id, product]) => UUID.test(id) && (product === "chatgpt_card" || product === "chatgpt_ios"))) as Record<string, RechargeProduct>;
  } catch { return {}; }
}
type RecordRow = {
  id: string; order_id: string; provider_order_id: string; product: RechargeProduct;
  state: RechargeState; confirmed: boolean; account_email: string; message: string;
  next_poll_at: string; created_at: string; poll_count: number; post_count: number;
  lease_token: string | null; request_id: string | null; http_status: number | null; error_code: string | null;
};
export function publicRecharge(row: RecordRow, now = Date.now()): RechargeView {
  const stopped = row.poll_count >= 20 || now >= Date.parse(row.created_at) + 300000 || (row.state === "retryable" && row.post_count >= 3);
  return { providerOrderId: row.provider_order_id, state: row.state, confirmed: row.confirmed,
    email: row.account_email, message: row.message, nextPollSeconds: Math.max(15, Math.ceil((Date.parse(row.next_poll_at) - now) / 1000)),
    stopped, requestId: row.request_id, httpStatus: row.http_status, errorCode: row.error_code };
}
export async function listRechargeOrders(userId: string, scope: RechargeScope = "recent", page = 0, selectedOrder = "", now = Date.now()): Promise<{items: RechargeChoice[]; hasMore: boolean}> {
  const db = createServiceClient();
  const query = () => {
    const orders = db.from("orders").select("id, trade_order_id, product_id, paid_at, card_id").eq("user_id",userId).is("customer_disabled_at",null).eq("status","paid");
    return scope === "recent" ? orders.gte("paid_at",new Date(now - RECHARGE_WEEK_MS).toISOString()) : orders;
  };
  const [orders, selected, products] = await Promise.all([
    query().order("paid_at",{ascending:false}).order("id",{ascending:false}).range(page * 100, page * 100 + 100),
    page === 0 && UUID.test(selectedOrder) ? query().eq("id",selectedOrder).limit(1) : Promise.resolve({data:[],error:null}),
    db.from("products").select("id,name"),
  ]);
  if (orders.error || selected.error || products.error) throw new RechargeError("充值订单暂不可用，请稍后重试",503);
  const hasMore = (orders.data?.length ?? 0) > 100;
  const choices = [...new Map([...(selected.data ?? []),...(orders.data ?? []).slice(0,100)].map(o => [o.id,o])).values()];
  if (!choices.length) return {items:[],hasMore};
  const records = await db.from("recharge_orders").select("*").eq("user_id",userId).in("order_id",choices.map(o => o.id));
  if (records.error) throw new RechargeError("充值订单暂不可用，请稍后重试",503);
  const mapping = rechargeProducts();
  const rows = new Map<string,RecordRow>((records.data ?? []).map(r => [r.order_id,r as RecordRow]));
  const names = new Map((products.data ?? []).map(p => [p.id,p.name]));
  const items = choices.flatMap(o => {
    const record = rows.get(o.id), product = record?.product ?? mapping[o.product_id];
    return !product || !o.card_id ? [] : [{id:o.id,orderNo:o.trade_order_id,productName:names.get(o.product_id) ?? "ChatGPT 充值",paidAt:o.paid_at,product,recharge:record ? publicRecharge(record) : null}];
  });
  return {items,hasMore};
}
function databaseError(message: string, code?: string): never {
  if (message === "ORDER_CUSTOMER_DISABLED") throw new RechargeError("订单不存在或已停用",404);
  if (message === "RECHARGE_CONTENT_CHANGED") throw new RechargeError("这笔订单已经绑定充值账号和提交内容，请查询原单或联系客服，不要换账号重充",409);
  if (code === "23505") throw new RechargeError("这张卡密已有充值记录，请联系客服核对原单",409);
  if (["RECHARGE_ORDER_NOT_ELIGIBLE","RECHARGE_CARD_NOT_DELIVERED"].includes(message)) throw new RechargeError("订单尚未支付发卡，或不属于当前账号",404);
  // No ledger row: recharge_begin never committed, so the provider was never called for this order.
  if (message === "RECHARGE_NOT_FOUND") throw new RechargeError("该订单尚未提交本站充值",404,"RECHARGE_NOT_FOUND");
  throw new RechargeError("充值记录暂时无法保存，请稍后查询原单，不要重复充值",503);
}
async function finish(row: RecordRow, result: ProviderResult): Promise<RechargeView> {
  const { data, error } = await createServiceClient().from("recharge_orders").update({
    state: result.state, confirmed: result.confirmed, message: result.message, request_id: result.requestId,
    http_status: result.httpStatus, error_code: result.errorCode,
    next_poll_at: new Date(Date.now()+Math.min(result.delay * 1000, 8640000000000000-Date.now()-1000)).toISOString(),
    lease_token: null, lease_until: null, updated_at: new Date().toISOString(),
  }).eq("id",row.id).eq("lease_token",row.lease_token).select("*").single();
  if (error || !data) throw new RechargeError("充值响应尚未写入记录，请查询原单；不要重新提交充值",503);
  return publicRecharge(data as RecordRow);
}
export async function submitRecharge(userId: string, orderId: string, input: unknown): Promise<RechargeView> {
  const body = input as { session?: unknown; confirmedEmail?: unknown; consent?: unknown } | null;
  if (!body || typeof body.session !== "string" || body.consent !== true) throw new RechargeError("请填写完整登录信息，并确认充值授权");
  let parsed: ReturnType<typeof parseSession>;
  try { parsed = parseSession(body.session); } catch (e) { throw new RechargeError(e instanceof Error ? e.message : "登录信息无效"); }
  if (body.confirmedEmail !== parsed.email) throw new RechargeError("请重新核对目标邮箱并确认");
  const db = createServiceClient();
  const { data: order, error } = await db.from("orders").select("id,product_id,status,card_id").eq("id",orderId).eq("user_id",userId).is("customer_disabled_at",null).single();
  if (error || !order || order.status !== "paid" || !order.card_id) throw new RechargeError("没有找到属于你的已付款发卡订单",404);
  const product = rechargeProducts()[order.product_id];
  if (!product) throw new RechargeError("这个商品暂不支持本站充值，请按订单交付说明操作",409);
  const { data: card, error: cardError } = await db.from("cards").select("id,secret").eq("id",order.card_id).eq("order_id",orderId).eq("status","sold").single();
  if (cardError || !card) throw new RechargeError("卡密尚未交付，请联系客服核对",409);
  const cdk = String(card.secret).trim();
  if ((product === "chatgpt_card" && !/^[A-Za-z0-9]{16}$/.test(cdk)) || !cdk || cdk.length > 512 || /\s/.test(cdk)) throw new RechargeError("订单卡密格式不适用于该充值通道，请联系客服核对",409);
  const hash = (s: string) => createHash("sha256").update(s).digest("hex");
  const payload = { product, cdk, credential: parsed.credential };
  const claim = await db.rpc("recharge_begin", { p_order_id:orderId,p_user_id:userId,p_card_id:card.id,
    p_card_hash:hash(cdk),p_payload_hash:hash(canonicalJson(payload)),p_product:product,p_email:parsed.email });
  if (claim.error || !claim.data) databaseError(claim.error?.message ?? "",claim.error?.code);
  const row = claim.data.record as RecordRow;
  if (claim.data.action !== "submit") return publicRecharge(row);
  return finish(row,await callProvider(row.provider_order_id,payload));
}
export async function pollRecharge(userId: string,orderId: string): Promise<RechargeView> {
  const {data: order, error} = await createServiceClient().from("orders").select("id").eq("id",orderId).eq("user_id",userId).is("customer_disabled_at",null).single();
  if (error || !order) throw new RechargeError("订单不存在或已停用",404);
  const claim = await createServiceClient().rpc("recharge_poll_claim",{p_order_id:orderId,p_user_id:userId});
  if (claim.error || !claim.data) databaseError(claim.error?.message ?? "",claim.error?.code);
  const row = claim.data.record as RecordRow;
  if (claim.data.action !== "poll") return publicRecharge(row);
  return finish(row,await callProvider(row.provider_order_id));
}
