import Link from "next/link";
import { pageMetadata, HOME_TITLE, HOME_DESCRIPTION, SITE_URL, jsonLd } from "@/lib/seo";
export const metadata = pageMetadata(HOME_TITLE, HOME_DESCRIPTION, "/");
import { ArrowDown, ArrowUpRight, Headphones, KeyRound, MousePointer2, Wallet } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/storefront/SiteFooter";
import { ProductCatalog } from "@/components/storefront/ProductCatalog";
import { PurchaseDemo } from "@/components/purchase-demo/PurchaseDemo";
import { getPublicProducts } from "@/lib/data";

export const dynamic = "force-dynamic";

// 商品区单独作为异步组件：与 SiteHeader（登录态）并行渲染，不再串行等待商品查询。
async function ProductListing() {
  const products = await getPublicProducts();
  return (
    <>
      <div className="mb-6 flex items-end justify-between gap-4 border-t border-border pt-6">
        <div>
          <div className="hidden sm:block"><p className="store-eyebrow mb-2">CURATED FOR YOU</p></div>
          <h2 id="products-title" className="text-xl font-semibold tracking-tight sm:text-2xl">AI 订阅，按需选择</h2>
        </div>
        <span className="shrink-0 text-xs text-muted"><span className="font-mono text-foreground">{products.length}</span> 款商品</span>
      </div>
      <ProductCatalog products={products} />
    </>
  );
}

export default function Home() {
  return (
    <>
      <SiteHeader />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({ "@context": "https://schema.org", "@type": "WebSite", name: "双吉AI", url: SITE_URL, inLanguage: "zh-CN" }) }} />
      <main id="main-content" className="flex-1">
        <section className="store-shell py-6 sm:py-8" aria-labelledby="store-heading">
          <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr] lg:items-center lg:gap-16">
            <div>
              <p className="store-eyebrow mb-4"><span className="h-1.5 w-1.5 rounded-full bg-accent" /> 为日常，添一点 AI</p>
              <h1 id="store-heading" className="max-w-xl text-[26px] font-semibold leading-[1.3] tracking-tight sm:text-[38px]">
                好用的 AI，<span className="inline-block">从这里开始。</span>
              </h1>
              <p className="mt-3 max-w-lg text-sm leading-6 text-muted sm:text-[15px]">
                选购 ChatGPT Plus、Pro 等 AI 订阅。自助下单获取卡密，<br className="hidden sm:block" />
                或与客服一起，确认适合你的套餐。
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-5">
                <a href="#products" className="inline-flex items-center gap-2 text-sm font-medium text-foreground underline decoration-border underline-offset-8 hover:decoration-accent">
                  浏览商品 <ArrowDown size={15} aria-hidden="true" />
                </a>
                <PurchaseDemo compact compactLabel="观看购买演示" />
              </div>
            </div>
            <aside className="hidden rounded-2xl border border-border bg-surface p-4 sm:p-5 lg:block" aria-label="自助购买流程">
              <div className="mb-4 flex items-center justify-between">
                <span className="text-sm font-medium">从选购到交付，很简单</span>
                <span className="font-mono text-[10px] tracking-widest text-muted">HOW IT WORKS</span>
              </div>
              <ol className="grid grid-cols-3 gap-3">
                {[
                  { icon: MousePointer2, title: "选好商品", detail: "确认套餐与库存" },
                  { icon: Wallet, title: "完成支付", detail: "按收银台指引" },
                  { icon: KeyRound, title: "查看卡密", detail: "订单中查看交付" },
                ].map(({ icon: Icon, title, detail }, i) => (
                  <li key={title}>
                    <div className="mb-2 flex items-center gap-2">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-background">
                        <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
                      </span>
                      <span className="font-mono text-[10px] text-muted">0{i + 1}</span>
                    </div>
                    <p className="text-[13px] font-medium">{title}</p>
                    <p className="mt-1 text-[11px] leading-5 text-muted">{detail}</p>
                  </li>
                ))}
              </ol>
              <Link href="/help" className="mt-4 flex items-center justify-between border-t border-separator pt-3 text-xs text-muted hover:text-foreground">
                第一次购买？查看完整指引 <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            </aside>
          </div>
        </section>
        <section id="products" aria-labelledby="products-title" className="store-shell scroll-mt-24 pb-12 sm:pb-16">
          <ProductListing />
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-surface px-5 py-4">
            <div className="flex items-center gap-3">
              <Headphones size={20} strokeWidth={1.6} className="shrink-0 text-muted" aria-hidden="true" />
              <div><p className="text-sm font-medium">还没想好选哪款？</p><p className="mt-1 text-xs text-muted">先看看购买指引，或通过顶部客服入口联系我们。</p></div>
            </div>
            <Link href="/help" className="inline-flex items-center gap-2 text-xs font-medium hover:text-accent">看看购买指南 <ArrowUpRight size={15} aria-hidden="true" /></Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
