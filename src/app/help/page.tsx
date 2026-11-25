import { pageMetadata, jsonLd } from "@/lib/seo";
import Link from "next/link";
import { Fragment } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { ContactBuyButton } from "@/components/ContactBuyButton";
import { site } from "@/lib/site";
import { PurchaseDemo } from "@/components/purchase-demo/PurchaseDemo";
import { ArrowRight, ScanLine } from "lucide-react";
import { buttonVariants } from "@heroui/react";
import { HelpCenter } from "@/components/storefront/HelpCenter";
import { helpSections } from "@/components/storefront/help-content";
import { SiteFooter } from "@/components/storefront/SiteFooter";

export const metadata = pageMetadata(`购买、付款与充值使用指南 · ${site.name}`, "了解双吉AI的商品选购、邮箱登录、微信与USDT付款、订单查询、本站充值及售后处理流程。首次购买前请阅读商品适用条件与交付说明。", "/help");

const FLOW = ["选好商品", "邮箱登录", "完成付款", "立即充值"];

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: helpSections.flatMap((section) =>
    section.items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer.join("\n") },
    })),
  ),
};

export default function HelpPage() {
  return (
    <>
      <SiteHeader />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(faqJsonLd) }} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 pb-20 pt-10 sm:pt-16 lg:max-w-4xl">
        <p className="text-sm font-medium text-accent">帮助中心</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
          <div className="max-w-xl">
            <h1 className="text-3xl font-semibold tracking-tight sm:text-[40px] sm:leading-[1.15]">常见问题，都在这里。</h1>
            <p className="mt-4 text-[15px] leading-7 text-muted">从选购、付款到充值和找回订单，按顺序整理好了。没找到答案，直接问客服。</p>
          </div>
          <Link href="/account-check" className={`${buttonVariants({ variant: "secondary" })} shrink-0`}>
            <ScanLine size={16} aria-hidden="true" />检测账号<ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>

        <HelpCenter flow={
        <div id="redemption-demo" className="flex scroll-mt-28 flex-wrap items-center justify-between gap-4 border-y border-border py-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            <span className="text-muted">购买流程</span>
            {FLOW.map((step, i) => (
              <Fragment key={step}>
                {i > 0 && <ArrowRight size={14} className="text-muted" aria-hidden="true" />}
                <span className="font-medium">{step}</span>
              </Fragment>
            ))}
          </div>
          <PurchaseDemo label="看看怎么买" />
        </div>
        } />

        <section className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-8" aria-labelledby="contact-title">
          <div>
            <h2 id="contact-title" className="text-lg font-semibold">还是没找到答案？</h2>
            <p className="mt-1 text-sm text-muted">客服在微信和 Telegram 上。已经下单的话，带上订单号处理更快。</p>
          </div>
          <ContactBuyButton label="联系客服" />
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
