import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { site } from "@/lib/site";
import { reviewsEnabled } from "@/lib/reviews/policy";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border bg-surface">
      <div className="store-shell flex flex-col gap-6 py-7 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={site.logoUrl} alt="" width={32} height={32} className="size-8 object-contain" />
          <div><p className="text-sm font-semibold">{site.name}</p><p className="mt-1 text-[11px] text-muted">让 AI 成为日常的一部分。</p></div>
        </div>
        <nav aria-label="页脚导航" className="flex flex-wrap items-center gap-x-6 gap-y-3 text-xs text-muted">
          <Link href="/" className="hover:text-foreground">商品目录</Link>
          {reviewsEnabled() && <Link href="/reviews" className="hover:text-foreground">用户评价墙</Link>}
          <Link href="/orders" className="hover:text-foreground">我的订单</Link>
          <Link href="/help" className="inline-flex items-center gap-1 hover:text-foreground">帮助中心 <ArrowUpRight size={12} aria-hidden="true" /></Link>
        </nav>
        <p className="font-mono text-[10px] text-muted">© {new Date().getFullYear()} 双吉AI</p>
      </div>
    </footer>
  );
}
