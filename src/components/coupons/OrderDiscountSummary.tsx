import { getBuyer } from "@/lib/supabase/auth-server";
import { createServiceClient } from "@/lib/supabase/server";
import { centsToYuanString } from "@/lib/money";

export async function OrderDiscountSummary({ orderId }: { orderId: string }) {
  const buyer = await getBuyer();
  if (!buyer) return null;
  const db = createServiceClient();
  const { data: order } = await db.from("orders").select("id").eq("id", orderId).eq("user_id", buyer.id).single();
  if (!order) return null;
  const { data } = await db.from("order_discounts").select("code, original_amount_cents, discount_cents, amount_cents").eq("order_id", orderId).single();
  // Legacy deployments/orders have no discount snapshot.
  if (!data) return null;
  return <dl className="mt-4 space-y-2 rounded-2xl bg-default/40 p-4 text-sm">
    <div className="flex justify-between gap-4"><dt className="text-muted">商品原价</dt><dd>¥{centsToYuanString(data.original_amount_cents)}</dd></div>
    <div className="flex justify-between gap-4"><dt className="min-w-0 break-all text-muted">优惠码 {data.code}</dt><dd className="shrink-0 text-success">−¥{centsToYuanString(data.discount_cents)}</dd></div>
    <div className="flex justify-between gap-4 font-semibold"><dt>订单金额</dt><dd>¥{centsToYuanString(data.amount_cents)}</dd></div>
  </dl>;
}
