import { createServiceClient } from "@/lib/supabase/server";
import { getBuyer } from "@/lib/supabase/auth-server";
import { createXunhuOrder } from "@/lib/xunhupay";
import { centsToYuanString } from "@/lib/money";
import { publicEnv } from "@/lib/env";
import { prepareUsdtQuote, usdtEnabled } from "@/lib/bep20/server";
import { prepareTrc20Quote, trc20Enabled } from "@/lib/trc20/server";
import { ORDER_LIMIT_ERRORS, reserveOrder } from "@/lib/reserve-order";

import { couponCode, COUPON_ERRORS } from "@/lib/coupons/policy";

export const runtime = "nodejs";

// 每个买家同时最多挂这么多笔未支付订单。每笔会预占 1 张卡 20 分钟，
// 上限挡住「狂下单不付款、把小库存占空」让真买家看到缺货的薅法。
const MAX_PENDING_ORDERS = 3;
// 同 IP 未付订单上限：挡「注册一堆小号、每号囤 3 张」的绕过（多账号共用出口 IP）。
const MAX_PENDING_PER_IP = 6;
// 单账号每小时下单总数（不论订单结局）：挡「下单→等 20 分钟过期→再来一轮」的循环占卡。
const MAX_ORDERS_PER_HOUR = 10;

// 取真实客户端 IP：Vercel/nginx 都会把它放进 x-forwarded-for 首位。
function clientIp(req: Request): string | null {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim() || null;
  return req.headers.get("x-real-ip");
}

// POST /api/orders  { productId } → create an order + 虎皮椒 pay url
export async function POST(req: Request) {
  // 必须登录才能下单 —— 订单绑定买家身份（user_id + email），便于找回卡密。
  const buyer = await getBuyer();
  if (!buyer) {
    return Response.json({ error: "请先登录" }, { status: 401 });
  }

  let productId: string;
  let paymentMethod: string;
  let code: string | undefined;
  let expectedAmountCents: number | undefined;
  try {
    const body = (await req.json()) as { productId?: string; paymentMethod?: string; couponCode?: unknown; expectedAmountCents?: unknown };
    productId = String(body.productId ?? "");
    paymentMethod = body.paymentMethod ?? "wechat";
    if (body.couponCode !== undefined) {
      const parsed = couponCode.safeParse(body.couponCode);
      if (!parsed.success || !Number.isSafeInteger(body.expectedAmountCents) || Number(body.expectedAmountCents) < 1) {
        return Response.json({ error: "请先应用有效的优惠码" }, { status: 400 });
      }
      code = parsed.data;
      expectedAmountCents = body.expectedAmountCents as number;
    }
  } catch {
    return Response.json({ error: "请求格式错误" }, { status: 400 });
  }
  if (!productId) {
    return Response.json({ error: "缺少商品" }, { status: 400 });
  }

  if (!["wechat", "usdt_bep20", "usdt_trc20"].includes(paymentMethod)) {
    return Response.json({ error: "不支持的支付方式" }, { status: 400 });
  }

  const supabase = createServiceClient();

  // 先回收超时未付订单的库存，让本次下单能用上释放出来的卡。
  await supabase.rpc("expire_stale_orders");

  // 限流：挡住单账号囤积未付订单挤占库存（先过期清理，再数当前还挂着的）。
  const { count: pendingCount } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("user_id", buyer.id)
    .eq("status", "pending");
  if ((pendingCount ?? 0) >= MAX_PENDING_ORDERS) {
    return Response.json(
      { error: "你有多笔未完成的订单，请先付款或等它们超时后再下单" },
      { status: 429 },
    );
  }

  // 同 IP 未付订单上限（跨账号）。ip 列未建时查询会报错 → 放行不拦，
  // 宁可少一道闸也不能挡住真买家下单。
  const ip = clientIp(req);
  if (ip) {
    const { count: ipPending, error: ipErr } = await supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("ip", ip)
      .eq("status", "pending");
    if (!ipErr && (ipPending ?? 0) >= MAX_PENDING_PER_IP) {
      return Response.json(
        { error: "当前网络下单过于频繁，请稍后再试" },
        { status: 429 },
      );
    }
  }

  // 单账号每小时下单频次（含已过期/已付），挡循环占卡。
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: hourlyCount } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("user_id", buyer.id)
    .gte("created_at", hourAgo);
  if ((hourlyCount ?? 0) >= MAX_ORDERS_PER_HOUR) {
    return Response.json(
      { error: "下单太频繁了，请一小时后再试" },
      { status: 429 },
    );
  }

  const { data: product } = await supabase
    .from("products")
    .select("id, name, price_cents, is_active, contact_only")
    .eq("id", productId)
    .eq("is_active", true)
    .single();

  if (!product) {
    return Response.json({ error: "商品不存在或已下架" }, { status: 404 });
  }

  // 客服定制商品不支持在线下单，防止付款后无卡可发。
  if (product.contact_only) {
    return Response.json(
      { error: "该商品需联系客服购买，不支持在线下单" },
      { status: 409 },
    );
  }

  const tradeOrderId = `FK${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
  const expiresAt = new Date(Date.now() + 20 * 60 * 1000).toISOString(); // 20 分钟

  const couponParams = {
    p_code: code, p_product_id: productId, p_expected_amount_cents: expectedAmountCents,
    p_trade_order_id: tradeOrderId, p_user_id: buyer.id, p_email: buyer.email ?? null,
    p_ip: ip, p_payment_method: paymentMethod,
  };
  if (paymentMethod === "usdt_bep20" || paymentMethod === "usdt_trc20") {
    const tron = paymentMethod === "usdt_trc20";
    if (!(tron ? trc20Enabled() : usdtEnabled())) return Response.json({ error: "USDT 支付暂未开放，请使用微信支付" }, { status: 503 });
    try {
      const quote = await (tron ? prepareTrc20Quote() : prepareUsdtQuote());
      const { data: reservation, error } = await supabase.rpc(code ? "create_coupon_order" : tron ? "create_usdt_trc20_order" : "create_usdt_order", {
        p_product_id: productId, p_trade_order_id: tradeOrderId, ...(code ? {} : { p_amount_cents: product.price_cents }),
        p_user_id: buyer.id, p_email: buyer.email ?? null, p_ip: ip,
        p_recipient: quote.recipient, p_rate_cny: quote.rate, p_rate_fetched_at: quote.fetchedAt,
        p_start_block: quote.startBlock,
        ...(code ? couponParams : {}),
      });
      if (error) {
        if (COUPON_ERRORS[error.message]) return Response.json({ error: COUPON_ERRORS[error.message] }, { status: 409 });
        const limitError = ORDER_LIMIT_ERRORS[error.message];
        if (limitError) return Response.json({ error: limitError }, { status: 429 });
        throw new Error("USDT reservation failed");
      }
      const orderId = code ? reservation?.orderId : reservation;
      if (!orderId) return Response.json({ error: "该商品暂时缺货" }, { status: 409 });
      return Response.json({ orderId });
    } catch {
      console.error("[usdt] Failed to obtain a fresh quote or reserve order");
      return Response.json({ error: "USDT 报价暂时不可用，请稍后重试或使用微信支付" }, { status: 503 });
    }
  }

  // 原子下单 + 预占 1 张卡（库存随之 -1）。无卡返回 null → 缺货。
  const reservation = code ? await supabase.rpc("create_coupon_order", couponParams) : await reserveOrder(
    supabase,
    {
      p_product_id: productId,
      p_trade_order_id: tradeOrderId,
      p_amount_cents: product.price_cents,
      p_user_id: buyer.id,
      p_email: buyer.email ?? null,
      p_expires_at: expiresAt,
    },
    ip,
  );

  const reserveErr = reservation.error;
  const orderId = code ? reservation.data?.orderId : reservation.data;
  const amountCents = code ? reservation.data?.amountCents : product.price_cents;

  if (reserveErr) {
    if (COUPON_ERRORS[reserveErr.message]) return Response.json({ error: COUPON_ERRORS[reserveErr.message] }, { status: 409 });
    const limitError = ORDER_LIMIT_ERRORS[reserveErr.message];
    if (limitError) {
      return Response.json({ error: limitError }, { status: 429 });
    }
    console.error("[orders] 预占失败", reserveErr.message);
    return Response.json({ error: "下单失败，请重试" }, { status: 500 });
  }
  if (!orderId) {
    return Response.json({ error: "该商品暂时缺货" }, { status: 409 });
  }

  // 记录下单 IP 供限流统计（列未建时静默忽略，不影响下单）。
  if (ip) {
    await supabase.from("orders").update({ ip }).eq("id", orderId);
  }

  const siteUrl = publicEnv.siteUrl || new URL(req.url).origin;

  let result;
  try {
    result = await createXunhuOrder({
    tradeOrderId,
    totalFeeYuan: centsToYuanString(amountCents),
    title: product.name,
    notifyUrl: `${siteUrl}/api/notify`,
    returnUrl: `${siteUrl}/order/${orderId}`,
    });
  } catch {
    // A timeout may already have created a gateway payment. Keep this pending order
    // for callback reconciliation / normal expiry rather than deleting its identity.
    return Response.json({ error: "支付响应超时，请在我的订单中查看或稍后重试" }, { status: 502 });
  }

  if (!result.payUrl) {
    console.error("[orders] 虎皮椒下单失败", result.raw);
    // 回滚：释放预占的卡 + 删除订单，库存恢复。
    await supabase.rpc("cancel_order", { p_order_id: orderId });
    return Response.json({ error: "发起支付失败，请稍后重试" }, { status: 502 });
  }

  // 存下原始 weixin:// 支付码（自建收银台用）；解析失败存 hosted payUrl 兜底。
  await supabase
    .from("orders")
    .update({ pay_code: result.qrCode ?? result.payUrl })
    .eq("id", orderId);

  return Response.json({ orderId });
}
