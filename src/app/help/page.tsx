import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { ContactBuyButton } from "@/components/ContactBuyButton";
import { site } from "@/lib/site";
import { PurchaseDemo } from "@/components/purchase-demo/PurchaseDemo";
import { ArrowLeft, ArrowUpRight, BookOpen, Clock3, ScanLine } from "lucide-react";
import { HelpFaq } from "@/components/storefront/HelpFaq";
import { SiteFooter } from "@/components/storefront/SiteFooter";

export const metadata = pageMetadata(`购买、付款与充值使用指南 · ${site.name}`, "了解双吉AI的商品选购、邮箱登录、微信与USDT付款、订单查询、本站充值及售后处理流程。首次购买前请阅读商品适用条件与交付说明。", "/help");

export default function HelpPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-8 sm:py-12">
        <Link href="/" className="inline-flex items-center gap-2 text-xs text-muted hover:text-foreground"><ArrowLeft size={14} aria-hidden="true" />返回商品目录</Link>
        <p className="store-eyebrow mt-8"><BookOpen size={14} aria-hidden="true" />购买与使用指引</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">每一步，都有指引。</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">会员还没到期、付款后怎么充值、历史订单在哪里，都可以在这里找到答案。</p>

        <section id="membership-expiry" aria-labelledby="expiry-heading" className="mt-7 scroll-mt-32 rounded-3xl border border-accent/20 bg-accent/5 p-5 sm:p-7">
          <p className="flex items-center gap-2 text-xs font-semibold text-accent"><Clock3 size={16} aria-hidden="true" />近期常见问题</p>
          <h2 id="expiry-heading" className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">会员还没到期？先别急着充值。</h2>
          <p className="mt-4 text-sm leading-7 text-muted">本站自助充值暂不覆盖或叠加已有会员。即使只剩最后一天，也请等目标 ChatGPT 账号实际恢复为免费版，再提交充值；其他套餐或升级需求，以商品说明和客服确认为准。</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {[
              ["01", "先看账号状态", "在 ChatGPT 中查看当前套餐；也可使用本站「账号检测」做基础判断。它不查询准确到期时间，检测通过也不保证最终开通。"],
              ["02", "恢复免费版后再充", "不要只按预计到期日期或当天零点判断。确认实际恢复免费版后，重新打开 Session 页面，复制最新登录信息并核对邮箱。"],
              ["03", "已付款，回原订单", "用下单邮箱登录「我的订单」，打开对应的已付款、未兑换订单，点击「立即充值」。无需为同一笔未兑换订单重复购买。"],
            ].map(([step,title,text])=><div key={step} className="rounded-2xl border border-border bg-surface p-4"><p className="font-mono text-xs text-accent">{step}</p><h3 className="mt-2 text-sm font-semibold">{title}</h3><p className="mt-2 text-xs leading-6 text-muted">{text}</p></div>)}
          </div>
          <p className="mt-5 text-sm leading-7"><strong className="font-semibold">订单超过一周也能找到：</strong><span className="text-muted">充值页默认展示最近 7 天的订单。点击「超过一周？前往兑换」查看历史订单；7 天是列表筛选范围，不是订单或卡密有效期，具体有效期以商品说明为准。</span></p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/account-check" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-4 text-sm font-medium text-accent-foreground hover:opacity-90"><ScanLine size={16} aria-hidden="true" />先检测账号</Link>
            <Link href="/orders" className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border bg-surface px-4 text-sm font-medium">查看我的订单<ArrowUpRight size={15} aria-hidden="true" /></Link>
            <Link href="/recharge/history" className="inline-flex min-h-11 items-center px-2 text-sm text-accent hover:underline">超过一周？前往兑换</Link>
          </div>
          <p className="mt-4 text-xs leading-6 text-muted">仍提示已有会员，先不要反复提交；若已确认恢复免费版仍无法充值，请提供订单号和错误提示截图联系客服，不要发送完整 Session 或登录凭证。</p>
        </section>

        <div id="redemption-demo" className="mt-7 scroll-mt-24"><PurchaseDemo /></div>

        <section aria-labelledby="buying-heading" className="mt-9">
          <h2 id="buying-heading" className="text-xl font-semibold">购买流程</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-border bg-surface p-5">
              <h3 className="font-semibold">在线自助购买</h3>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-7 text-muted">
                <li>先确认商品适用条件；已有会员的自助充值账号，建议恢复免费版后再购买。</li>
                <li>选择有库存的商品，点击「立即购买」。</li>
                <li>使用邮箱验证码登录，确认商品和金额。</li>
                <li>选择微信或 USDT，按收银台提示完成付款。</li>
                <li>支持本站充值的订单，付款后点击「立即充值」，无需复制卡密。</li>
                <li>填写登录信息并核对目标邮箱，充值成功后显示「已兑换」，可随时查看结果。</li>
              </ol>
              <p className="mt-3 text-xs leading-6 text-muted">其他商品按订单交付说明使用。超过 7 天的未兑换订单，可从充值页点击「超过一周？前往兑换」。</p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <h3 className="font-semibold">联系客服购买</h3>
              <p className="mt-3 text-sm leading-7 text-muted">标有「客服定制」的商品，请点击「联系购买」，通过微信或 Telegram 联系客服，确认套餐、充值方式和交付安排后再购买。</p>
              <p className="mt-3 text-sm leading-7 text-muted">不同商品的适用条件与售后说明，请以对应商品详情及客服确认为准。</p>
            </div>
          </div>
        </section>

        <section aria-labelledby="orders-heading" className="mt-9 rounded-2xl border border-border p-5 sm:p-6">
          <h2 id="orders-heading" className="text-xl font-semibold">订单与充值</h2>
          <p className="mt-3 text-sm leading-7 text-muted">网站自助订单会绑定下单时使用的邮箱。使用同一邮箱登录后，在「我的订单」中继续支付、进入充值或查看充值结果。支持本站充值的订单已自动关联卡密，无需手动查看或复制。</p>
          <Link href="/orders" className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline">查看我的订单 <ArrowUpRight size={15} aria-hidden="true" /></Link>
        </section>

        <section aria-labelledby="faq-heading" className="mt-9">
          <h2 id="faq-heading" className="text-xl font-semibold">常见问题</h2>
          <div className="mt-4"><HelpFaq /></div>
        </section>

        <section className="mt-9 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-surface p-5 sm:p-6">
          <div>
            <h2 className="font-semibold">还需要帮助？</h2>
            <p className="mt-1 text-sm text-muted">告诉我们你遇到的问题，客服会协助处理。</p>
          </div>
          <ContactBuyButton label="联系客服" />
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
