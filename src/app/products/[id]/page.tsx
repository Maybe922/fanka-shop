import {isSmsProduct} from "@/lib/sms/policy";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button, buttonVariants } from "@heroui/react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/storefront/SiteFooter";
import { ContactBuyButton } from "@/components/ContactBuyButton";
import { CheckoutInfo } from "@/components/CheckoutInfo";
import { Price } from "@/components/Price";
import { getSeoProduct, productDescription } from "@/lib/catalog-seo";
import { pageMetadata, SITE_URL, jsonLd } from "@/lib/seo";
import { rechargeProducts } from "@/lib/recharge/server";
import { deliveryModeFor } from "@/lib/delivery";
import { usdtEnabled } from "@/lib/bep20/server";
import { trc20Enabled } from "@/lib/trc20/server";
import { responsiveStorageImage } from "@/lib/storage-image";

export const dynamic = "force-dynamic";
// Resolve relative covers and exclude non-web URL schemes from crawler metadata.
function productImageUrl(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim(), SITE_URL);
    return ["https:", "http:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props) {
  const product = await getSeoProduct((await params).id);
  if (!product) notFound();
  const metadata = pageMetadata(`${product.name} · 价格与购买说明 · 双吉AI`, productDescription(product), `/products/${product.id}`);
  const image = productImageUrl(product.image_url);
  return {
    ...metadata,
    openGraph: { ...metadata.openGraph, ...(image ? { images: [{ url: image, alt: `${product.name} 商品封面` }] } : {}) },
    twitter: { ...metadata.twitter, ...(image ? { card: "summary_large_image" as const, images: [image] } : {}) },
  };
}
export default async function ProductPage({ params }: Props) {
  const product = await getSeoProduct((await params).id);
  if (!product) notFound();
  const url = `${SITE_URL}/products/${product.id}`;
  const image = productImageUrl(product.image_url);
  const onsiteRecharge = !product.contact_only && Boolean(rechargeProducts()[product.id]);
  const serviceRecharge = !product.contact_only && deliveryModeFor(product.id) === "service";
  const structured = { "@context": "https://schema.org", "@graph": [
    { "@type": "Product", name: product.name, description: productDescription(product), sku: product.id, url, ...(image ? { image: [image] } : {}),
      ...(!product.contact_only ? { offers: { "@type": "Offer", url, priceCurrency: "CNY", price: (product.price_cents / 100).toFixed(2), availability: product.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock", seller: { "@type": "Organization", name: "双吉AI" } } } : {}) },
    { "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "商品目录", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: product.name, item: url },
    ] },
  ] };
  return <><SiteHeader /><main className="store-shell flex-1 py-8 sm:py-12">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structured) }} />
    <nav aria-label="面包屑" className="mb-6 text-sm text-muted"><Link href="/" className="hover:text-accent">商品目录</Link><span aria-hidden="true"> / </span><span>{product.name}</span></nav>
    <h1 className="text-3xl font-semibold tracking-tight">{product.name}</h1>
    <p className="mt-4 max-w-3xl whitespace-pre-line text-sm leading-7 text-muted">{productDescription(product)}</p>
    <div className="mt-7 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-6">
        {image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img {...responsiveStorageImage(image, [640, 960, 1280])} sizes="(min-width: 1024px) 790px, 100vw"
            alt={`${product.name} 商品封面`} decoding="async" width={640} height={360}
            className="aspect-video w-full rounded-2xl border border-border object-cover" />
        )}
        <CheckoutInfo onsiteSms={isSmsProduct(product.id)} contactOnly={product.contact_only} onsiteRecharge={onsiteRecharge} serviceRecharge={serviceRecharge} usdtAvailable={usdtEnabled()} trc20Available={trc20Enabled()} />
      </div>
      <aside className="rounded-2xl border border-border bg-surface p-6 lg:sticky lg:top-20">
        <h2 className="text-sm font-medium text-muted">{product.contact_only ? "套餐参考价格" : "商品价格"}</h2>
        <Price cents={product.price_cents} className="mt-3 flex items-baseline text-3xl font-semibold" symbolClassName="mr-1 text-lg" />
        <p className="my-4 text-sm leading-6 text-muted">{product.contact_only ? "具体套餐与交付安排，请在付款前联系客服确认。" : product.stock > 0 ? "当前可购买。登录后确认金额与支付方式。" : "当前暂时缺货，可联系客服了解补货安排。"}</p>
        {product.contact_only ? <ContactBuyButton fullWidth label="咨询购买" /> : product.stock > 0 ? <Link href={`/checkout/${product.id}`} className={`${buttonVariants({ variant: "primary" })} w-full`}>立即购买</Link> : <Button fullWidth isDisabled variant="secondary">暂时缺货</Button>}
        <Link href="/help" className="mt-5 block text-sm text-accent underline underline-offset-4">查看完整购买与充值指南</Link>
      </aside>
    </div>
  </main><SiteFooter /></>;
}
