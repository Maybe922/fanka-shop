import Link from "next/link";
import { Button, Card, Chip, buttonVariants } from "@heroui/react";
import { ArrowUpRight, Flame, Headphones, Package, Zap } from "lucide-react";
import { ContactBuyButton } from "@/components/ContactBuyButton";
import { Price } from "@/components/Price";
import { site } from "@/lib/site";
import { responsiveStorageImage } from "@/lib/storage-image";
import type { PublicProduct } from "@/lib/types";

// 卡片在手机上占满一行，平板两列，桌面三列（容器最宽 72rem）。
const CARD_IMAGE_WIDTHS = [400, 640, 960] as const;
const CARD_IMAGE_SIZES = "(min-width: 1024px) 370px, (min-width: 640px) 50vw, 100vw";

export function ProductCard({ product, priority = false }: { product: PublicProduct; priority?: boolean }) {
  const contactOnly = product.contact_only;
  const soldOut = !contactOnly && product.stock < 1;
  return (
    <Card className="store-product group gap-0 overflow-hidden rounded-2xl border border-border bg-surface p-0 shadow-none">
      <div className="relative overflow-hidden border-b border-separator bg-surface-secondary">
        {product.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img {...responsiveStorageImage(product.image_url, CARD_IMAGE_WIDTHS)} sizes={CARD_IMAGE_SIZES}
            alt="" loading={priority ? "eager" : "lazy"} decoding="async" width={640} height={360}
            className={`aspect-[16/8] w-full object-cover ${soldOut ? "grayscale" : ""}`} />
        ) : (
          <div className="flex aspect-[16/8] items-center justify-center"><Package size={40} strokeWidth={1} className="text-muted" aria-hidden="true" /></div>
        )}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
            {contactOnly ? <Headphones size={13} aria-hidden="true" /> : <Zap size={13} aria-hidden="true" />}
            {contactOnly ? "客服定制" : "自助购买"}
          </span>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {site.hotProductIds.includes(product.id) && (
              <Chip size="sm" variant="soft" color="warning" className="rounded-md text-[10px]">
                <Flame size={12} aria-hidden="true" /> 热销
              </Chip>
            )}
            <Chip size="sm" variant="soft" color={contactOnly || soldOut ? "default" : "success"} className="rounded-md text-[10px]">
              {contactOnly ? "咨询套餐" : soldOut ? "暂时缺货" : product.stock >= 3 ? "库存充足" : `库存 ${product.stock}`}
            </Chip>
          </div>
        </div>
        <h3 className="text-base font-semibold leading-6 tracking-tight"><Link href={`/products/${product.id}`} className="hover:text-accent">{product.name}</Link></h3>
        <p className="mt-2 line-clamp-2 min-h-10 whitespace-pre-line text-xs leading-5 text-muted">
          {product.description || (contactOnly ? "联系人工客服，确认套餐与交付方式。" : "付款确认后自动发卡，使用指引随订单提供。")}
        </p>
        <div className="mb-4 mt-5 flex items-end justify-between gap-3">
          <Price cents={product.price_cents} className="flex items-baseline text-[26px] font-semibold leading-none tracking-tight" symbolClassName="mr-1 text-sm text-muted" />
        </div>
        <div className="mt-auto">
          {contactOnly ? <ContactBuyButton fullWidth compact label="咨询购买" /> : soldOut ? (
            <Button isDisabled fullWidth variant="secondary">暂时缺货</Button>
          ) : (
            <Link href={`/checkout/${product.id}`} aria-label={`立即购买 ${product.name}`} className={`${buttonVariants({ variant: "primary" })} w-full`}>
              立即购买 <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </Card>
  );
}
