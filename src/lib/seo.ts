import type { Metadata } from "next";
import { site } from "@/lib/site";

export const SITE_URL = "https://cngptplus.shop";
export const HOME_TITLE = "ChatGPT Plus、Pro 订阅与卡密购买 · 双吉AI";
export const HOME_DESCRIPTION = "双吉AI 提供 AI 订阅商品选购、ChatGPT Plus 卡充与 Pro 套餐咨询。查看商品价格、购买流程、交付方式和售后说明，选择自助下单或联系客服。";
export const noIndex: Metadata = { robots: { index: false, follow: false } };
export function pageMetadata(title: string, description: string, path: string): Metadata {
  return {
    title, description, alternates: { canonical: `${SITE_URL}${path}` },
    openGraph: { title, description, url: `${SITE_URL}${path}`, siteName: site.name, locale: "zh_CN", type: "website" },
    twitter: { card: "summary", title, description },
  };
}
// Escape user-managed product text before embedding JSON in an HTML script element.
export function jsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
