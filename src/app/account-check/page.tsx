import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/storefront/SiteFooter";
import { AccountCheck } from "@/components/storefront/AccountCheck";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "账号检测 · 双吉AI",
  description: "无需下单，在浏览器内检查 ChatGPT 登录信息中的套餐和账号类型，了解是否适合本站充值。",
  robots: { index: false, follow: false },
};
export default function AccountCheckPage() {
  return <><SiteHeader/><main id="main-content" className="flex-1"><AccountCheck/></main><SiteFooter/></>;
}
