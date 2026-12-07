import Link from "next/link";
import { Button, Popover, buttonVariants } from "@heroui/react";
import { ChevronDown, LogOut, ReceiptText, ScanLine, Settings2, Users, UserRound } from "lucide-react";
import { getMyPromoter, referralsEnabled } from "@/lib/referrals/server";
import { site } from "@/lib/site";
import { CustomerService } from "@/components/CustomerService";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getDisplayBuyer } from "@/lib/supabase/auth-server";
import { isAdminEmail } from "@/lib/admin-auth";
import { signOut } from "@/app/(store)/login/actions";
import { rechargeEnabled } from "@/lib/recharge/server";
import { reviewsEnabled } from "@/lib/reviews/policy";
import { NavTabs, type NavTab } from "@/components/nav-tabs/NavTabs";

const menuLink = "flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-accent";

export async function SiteHeader() {
  // 导航栏只做展示，本机验签即可；后台页面自身仍用 getBuyer() 做真正的权限校验。
  const buyer = await getDisplayBuyer();
  const admin = isAdminEmail(buyer?.email);
  let promoter = false;
  if (buyer && referralsEnabled()) {
    try { promoter = Boolean(await getMyPromoter(buyer.id)); } catch { console.error("[referrals] Account menu unavailable"); }
  }
  // 页面链接合成一组，当前页由会滑动的小药丸标出；客服、账户、主题切换不是页面，放在组外。
  const tabs: NavTab[] = [
    { href: "/orders", label: "我的订单", wideOnly: true, also: ["/order/"] },
    ...(rechargeEnabled() ? [{ href: "/recharge", label: "充值", mark: "yellow" } satisfies NavTab] : []),
    { href: "/sms", label: "接码", mark: "sky" },
    ...(reviewsEnabled() ? [{ href: "/reviews", label: "评价墙" } satisfies NavTab] : []),
    { href: "/help", label: "帮助" },
  ];
  return (
    <header className="store-header sticky top-0 z-50 border-b border-border bg-background/95 backdrop-blur-md">
      <div className="store-shell flex flex-wrap min-h-16 items-center justify-between gap-2 py-3">
        <div className="flex items-center gap-3 sm:gap-5">
        <Link href="/" aria-label={`${site.name} 首页`} className="flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={site.logoUrl} alt="" width={36} height={36} className="size-8 object-contain sm:size-9" />
          <span className="text-[15px] font-semibold tracking-tight sm:text-base">{site.name}</span>
          <span className="ml-1 hidden border-l border-border pl-3 font-mono text-[10px] tracking-widest text-muted lg:block">AI STORE</span>
        </Link>
        <Link href="/account-check" className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-accent/20 bg-accent/10 px-3 text-xs font-semibold text-accent transition-colors hover:bg-accent/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"><ScanLine size={15} aria-hidden="true" />账号检测</Link>
        </div>
        <nav aria-label="主导航" className="ml-auto flex min-w-0 items-center gap-1 sm:gap-1.5">
          <NavTabs tabs={tabs} />
          <CustomerService />
          {buyer ? (
            <Popover>
              <Button variant="secondary" size="sm" className="min-h-10 gap-1.5 px-2.5 text-xs"><UserRound size={14} aria-hidden="true" /><span className="hidden sm:inline">账户</span><ChevronDown size={12} aria-hidden="true" /><span className="sr-only sm:hidden">账户菜单</span></Button>
              <Popover.Content placement="bottom end" className="w-60 max-w-[calc(100vw-2rem)] p-2">
                <Popover.Dialog aria-label="账户菜单">
                  <p className="break-all border-b border-separator px-3 py-3 text-xs text-muted">{buyer.email}</p>
                  <Link href="/orders" className={`${menuLink} mt-1`}><ReceiptText size={15} aria-hidden="true" />我的订单</Link>
                  {promoter && <Link href="/referrals" className={menuLink}><Users size={15} aria-hidden="true" />我的推广</Link>}
                  {admin && <Link href="/admin" className={menuLink}><Settings2 size={15} aria-hidden="true" />管理后台</Link>}
                  <form action={signOut} className="mt-1 border-t border-separator pt-1"><Button type="submit" variant="ghost" size="sm" fullWidth className="justify-start px-3 font-normal"><LogOut size={15} aria-hidden="true" />退出登录</Button></form>
                </Popover.Dialog>
              </Popover.Content>
            </Popover>
          ) : (
            <Link href="/login" className={`${buttonVariants({ variant: "secondary", size: "sm" })} min-h-10 px-3 text-xs`}>登录<span className="hidden sm:inline"> / 注册</span></Link>
          )}
          <span className="ml-1 flex items-center border-l border-border pl-1 sm:ml-2 sm:pl-2"><ThemeToggle /></span>
        </nav>
      </div>
    </header>
  );
}
