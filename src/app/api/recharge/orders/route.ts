import { getBuyer } from "@/lib/supabase/auth-server";
import { listRechargeOrders, rechargeEnabled } from "@/lib/recharge/server";
import { rechargeReply, rechargeFailure } from "@/lib/recharge/http";
import { UUID } from "@/lib/recharge/policy";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const buyer = await getBuyer();
    if (!buyer) return rechargeReply({error:"请先登录"},401);
    if (!rechargeEnabled()) return rechargeReply({error:"本站充值通道暂未开放，请稍后再试"},503);
    const query = new URL(request.url).searchParams;
    const scope = query.get("scope") ?? "recent";
    const rawPage = query.get("page") ?? "0";
    const order = query.get("order") ?? "";
    if (!["recent","history"].includes(scope) || !/^\d{1,6}$/.test(rawPage) || (order && !UUID.test(order))) return rechargeReply({error:"订单筛选参数无效"},400);
    return rechargeReply(await listRechargeOrders(buyer.id,scope === "history" ? "history" : "recent",Number(rawPage),order));
  } catch(e) {return rechargeFailure(e);}
}
