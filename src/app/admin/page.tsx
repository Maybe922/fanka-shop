import { CouponWorkspace } from "@/components/coupons/CouponWorkspace";
import { ReferralWorkspace } from "@/components/referrals/ReferralWorkspace";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Alert, Button } from "@heroui/react";
import { isAdminEmail } from "@/lib/admin-auth";
import { getBuyer } from "@/lib/supabase/auth-server";
import {
  getAdminProducts,
  getOrdersPage,
  getAllCards,
  getPaidOrderStats,
  expireStaleOrders,
} from "@/lib/data";
import { signOut } from "@/app/(store)/login/actions";
import { ThemeToggle } from "@/components/ThemeToggle";
import { InventoryWorkspace } from "@/components/admin/InventoryWorkspace";
import { TrafficOverview } from "@/components/admin/TrafficOverview";
import { StatsOverview } from "@/components/admin/StatsOverview";
import { OrdersTable } from "@/components/admin/OrdersTable";
import { site } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string; page?: string; tab?: string; q?: string; product?: string }>;
}) {
  const buyer = await getBuyer();
  if (!buyer) redirect("/login?next=/admin");
  if (!isAdminEmail(buyer.email)) redirect("/");

  // 回收超时未付订单的库存，确保下方列表状态与库存是最新的。
  await expireStaleOrders();

  const { error, ok, page: pageParam, tab: tabParam, product: selectedProduct, q = "" } = await searchParams;
  const tab = tabParam === "coupons" ? "coupons" : tabParam === "referrals" ? "referrals" : tabParam === "inventory" ? "inventory" : tabParam === "orders" || pageParam ? "orders" : "overview";
  const ORDERS_PAGE_SIZE = 20;
  const page = Math.max(1, Number(pageParam) || 1);
  const [products, ordersPage, cards, paidStats] = await Promise.all([
    getAdminProducts(),
    tab === "orders" ? getOrdersPage(page, ORDERS_PAGE_SIZE, q.slice(0,100)) : Promise.resolve({ orders: [], total: 0 }),
    tab === "inventory" ? getAllCards() : Promise.resolve([]),
    getPaidOrderStats(),
  ]);

  const stockLeft = products.reduce((sum, p) => sum + p.stock, 0);
  // 上架但售罄的商品——顶部横幅提醒补货（下架的不催；客服定制无库存概念，也不催）。
  const soldOutActive = products.filter(
    (p) => p.is_active && !p.contact_only && p.stock < 1,
  );

  return (
    <main className="flex-1">
      <header className="sticky top-0 z-50 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-3.5">
          <div className="flex items-baseline gap-3">
            <span className="text-lg font-semibold tracking-tight">
              {site.name} · 后台
            </span>
            <Link
              href="/"
              className="text-sm text-muted transition-colors hover:text-foreground"
            >
              查看前台 ↗
            </Link>
          </div>
          <div className="flex items-center gap-3 text-sm text-muted">
            <span className="hidden max-w-[12rem] truncate sm:inline">
              {buyer.email}
            </span>
            <Link href="/admin/reviews">评价管理</Link>
            <ThemeToggle />
            <form action={signOut}>
              <Button type="submit" variant="ghost" size="sm">
                退出登录
              </Button>
            </form>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-7 px-5 py-8 lg:grid-cols-[180px_minmax(0,1fr)]">
        <aside>
          <nav aria-label="后台分组" className="flex gap-2 overflow-x-auto lg:sticky lg:top-24 lg:flex-col">
            {[["overview", "数据概览", "访问 · 注册"], ["inventory", "商品与进货", "批量入库 · 库存管理"], ["orders", "订单管理", "交易记录 · 订单状态"], ["referrals", "推广管理", "邀请资格 · 来源业绩"], ["coupons", "优惠码", "自定义优惠 · 使用统计"]].map(([key, label, detail]) => <Link key={key} href={`/admin?tab=${key}`} aria-current={tab === key ? "page" : undefined} className={`shrink-0 rounded-2xl px-4 py-3 transition-colors ${tab === key ? "bg-accent text-accent-foreground" : "text-muted hover:bg-default/60"}`}><span className="block text-sm font-semibold">{label}</span><span className={`mt-1 hidden text-xs lg:block ${tab === key ? "opacity-80" : "text-muted"}`}>{detail}</span></Link>)}
          </nav>
        </aside>
        <div className="min-w-0 space-y-6">
        {(error || ok) && (
          <Alert status={error ? "danger" : "success"}>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{error ?? ok}</Alert.Description>
            </Alert.Content>
          </Alert>
        )}

        {soldOutActive.length > 0 && (
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>
                {soldOutActive.length} 个上架商品已售罄
              </Alert.Title>
              <Alert.Description>
                {soldOutActive.map((p) => p.name).join("、")}
                ——买家现在看到的是「暂时缺货」。 <Link href="/admin?tab=inventory" className="font-semibold underline">前往进货 →</Link>
              </Alert.Description>
            </Alert.Content>
          </Alert>
        )}

        {tab === "overview" && <>
        <div><h1 className="text-2xl font-semibold">数据概览</h1><p className="mt-2 text-sm text-muted">查看网站访问与新注册账号。</p></div>
        <TrafficOverview />
        </>}

        {tab === "coupons" && <CouponWorkspace products={products} />}

        {tab === "referrals" && <ReferralWorkspace admin />}

        {tab === "inventory" && <InventoryWorkspace products={products} cards={cards} initialProduct={selectedProduct} />}

        {tab === "orders" && <>
        <StatsOverview
          stockLeft={stockLeft}
          soldOrders={paidStats.soldOrders}
          revenueCents={paidStats.revenueCents}
        />
        <section id="orders">
          <h2 className="mb-4 text-lg font-semibold tracking-tight">订单管理</h2>
          <form action="/admin" className="mb-4 flex flex-wrap gap-2">
            <input type="hidden" name="tab" value="orders" />
            <input name="q" aria-label="完整订单号" defaultValue={q} maxLength={100} placeholder="输入完整订单号，例如 FK…" className="min-w-72 rounded-lg border border-border px-3 py-2 text-sm" />
            <button type="submit" className="rounded-lg border px-4 py-2 text-sm">查找订单</button>
            {q && <a href="/admin?tab=orders" className="px-3 py-2 text-sm text-muted">清除搜索</a>}
          </form>
          <p className="mb-4 text-sm text-muted">停用客户访问后，后台仍保留订单和卡密。退款、供应商换卡及新卡入库由你自行处理。</p>
          <OrdersTable
            orders={ordersPage.orders}
            page={page}
            pageSize={ORDERS_PAGE_SIZE}
            total={ordersPage.total}
            query={q}
          />
        </section>
        </>}
        </div>
      </div>
    </main>
  );
}
