import { getBuyer } from "@/lib/supabase/auth-server";
import { isAdminEmail } from "@/lib/admin-auth";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const reply = (body: object, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
});

export async function POST(req: Request) {
  const buyer = await getBuyer();
  if (!buyer || !isAdminEmail(buyer.email)) return reply({ error: "仅管理员可以操作" }, 403);
  const origins = new Set([new URL(req.url).origin, "https://cngptplus.shop", "https://www.cngptplus.shop"]);
  if (!origins.has(req.headers.get("origin") ?? "")) return reply({ error: "请求来源无效" }, 403);
  const body = await req.json().catch(() => null);
  if (!body || typeof body.tradeOrderId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(body.tradeOrderId) ||
      typeof body.reason !== "string" || !body.reason.trim() || body.reason.trim().length > 500 || body.confirmed !== true) {
    return reply({ error: "请填写停用原因，并确认停用此订单的客户访问" }, 400);
  }
  const { error } = await createServiceClient().rpc("disable_order_customer", {
    p_trade_order_id: body.tradeOrderId, p_reason: body.reason.trim(),
  });
  if (error) {
    if (/ORDER_DISABLE_REQUIRES_(RECHARGE|SMS)_REVIEW/.test(error.message)) {
      return reply({ error: "此订单已有充值或接码记录，需要先核实履约情况，暂不能在此停用。" }, 409);
    }
    if (error.message.includes("PAID_ORDER_NOT_FOUND")) return reply({ error: "订单不存在或尚未支付，不能停用" }, 409);
    return reply({ error: "停用未完成，请刷新订单状态后重试" }, 503);
  }
  return reply({ ok: true });
}
