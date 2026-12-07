import type { Metadata } from "next";
import { RechargePageContent } from "@/components/storefront/RechargePageContent";
import { UUID } from "@/lib/recharge/policy";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {title:"历史订单充值 · 双吉AI",robots:{index:false,follow:false}};
export default async function RechargeHistoryPage({searchParams}:{searchParams:Promise<{order?:string}>}) {
  const query = await searchParams;
  const order = typeof query.order === "string" && UUID.test(query.order) ? query.order : "";
  return <RechargePageContent scope="history" order={order}/>;
}
