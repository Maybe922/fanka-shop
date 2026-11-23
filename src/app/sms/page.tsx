import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/storefront/SiteFooter";
import { SmsPreview } from "@/components/storefront/SmsPreview";
import { getBuyer } from "@/lib/supabase/auth-server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "短信接码 · 双吉AI", robots: { index: false, follow: false } };

export default async function SmsPage({searchParams}:{searchParams:Promise<{order?:string}>}) {
  const {order}=await searchParams;
  const buyer = await getBuyer();
  return <><SiteHeader /><main className="flex-1"><SmsPreview loggedIn={Boolean(buyer)} initialOrder={order} /></main><SiteFooter /></>;
}
