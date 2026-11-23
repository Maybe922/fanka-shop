import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@heroui/react";
import { ArrowLeft, KeyRound, Mail, ReceiptText } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/storefront/SiteFooter";
import { getBuyer } from "@/lib/supabase/auth-server";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const buyer = await getBuyer();
  if (buyer) {
    const dest = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
    redirect(dest);
  }
  return (
    <>
      <SiteHeader />
      <main className="store-shell flex flex-1 items-center py-10 sm:py-20">
        <div className="mx-auto grid w-full max-w-4xl gap-10 lg:grid-cols-2 lg:items-center lg:gap-20">
          <div>
            <Link href="/" className="inline-flex items-center gap-2 text-xs text-muted hover:text-foreground"><ArrowLeft size={14} aria-hidden="true" />返回商品目录</Link>
            <p className="store-eyebrow mb-4 mt-8">WELCOME BACK</p>
            <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">欢迎来到双吉AI。</h1>
            <p className="mt-4 max-w-sm text-sm leading-7 text-muted">用一个常用邮箱，连接你的订阅与订单。<br />无需记住另一组密码。</p>
            <div className="mt-8 hidden space-y-5 lg:block">
              {[{ icon: Mail, title: "邮箱验证码登录", detail: "首次验证后自动创建账号" }, { icon: ReceiptText, title: "订单随时可查", detail: "使用同一邮箱找回订单和卡密" }].map(({ icon: Icon, title, detail }) => (
                <div key={title} className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-xl border border-border bg-surface"><Icon size={17} strokeWidth={1.6} aria-hidden="true" /></span><div><p className="text-sm font-medium">{title}</p><p className="mt-1 text-xs text-muted">{detail}</p></div></div>
              ))}
            </div>
          </div>
          <Card className="gap-0 rounded-2xl border border-border bg-surface p-6 shadow-none sm:p-8">
            <span className="mb-5 flex size-10 items-center justify-center rounded-xl bg-surface-secondary"><KeyRound size={20} strokeWidth={1.6} aria-hidden="true" /></span>
            <h2 className="text-xl font-semibold tracking-tight">登录 / 注册</h2>
            <p className="mt-2 text-xs leading-6 text-muted">输入常用邮箱，我们会向你发送登录验证码。</p>
            <LoginForm />
            <p className="mt-6 border-t border-separator pt-5 text-center text-[11px] leading-6 text-muted">收不到验证码？检查垃圾邮件，或<Link href="/help" className="text-foreground underline underline-offset-4">前往帮助中心</Link>。</p>
          </Card>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
