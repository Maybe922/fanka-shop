import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RechargePageContent } from "@/components/storefront/RechargePageContent";
import { UUID } from "@/lib/recharge/policy";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {title:"本站充值 · 双吉AI",robots:{index:false,follow:false}};
export default async function RechargePage({searchParams}:{searchParams:Promise<{order?:string}>}) {
  const {order} = await searchParams;
  // Existing order-detail links must still reach older cards, including those beyond page one.
  if (typeof order === "string" && UUID.test(order)) redirect(`/recharge/history?order=${order}`);
  return <RechargePageContent scope="recent"/>;
}
