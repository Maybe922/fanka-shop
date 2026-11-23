import { getBuyer } from "@/lib/supabase/auth-server";
import { createServiceClient } from "@/lib/supabase/server";
import { couponQuoteInput, COUPON_ERRORS } from "@/lib/coupons/policy";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
export async function POST(req: Request) {
  if (!await getBuyer()) return Response.json({ error: "请先登录" }, { status: 401, headers });
  const parsed = couponQuoteInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "请输入 4–32 位字母、数字、下划线或短横线优惠码" }, { status: 400, headers });
  const { data, error } = await createServiceClient().rpc("coupon_quote", { p_code: parsed.data.code, p_product_id: parsed.data.productId });
  if (error) return Response.json({ error: COUPON_ERRORS[error.message] ?? "优惠码服务暂不可用，请稍后重试" }, { status: COUPON_ERRORS[error.message] ? 400 : 503, headers });
  return Response.json({ code: data.code, originalAmountCents: data.originalAmountCents, discountCents: data.discountCents, amountCents: data.amountCents }, { headers });
}
