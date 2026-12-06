import Link from "next/link";
import { redirect } from "next/navigation";
import { MessageCircle, Gift, ArrowUpRight } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/storefront/SiteFooter";
import { ReviewForm } from "@/components/reviews/ReviewForm";
import { getBuyer } from "@/lib/supabase/auth-server";
import { createServiceClient } from "@/lib/supabase/server";
import { pageMetadata } from "@/lib/seo";
import { REVIEW_CUTOFF, reviewPage, reviewsEnabled } from "@/lib/reviews/policy";
export const dynamic = "force-dynamic";
export const metadata = pageMetadata("用户评价墙 · 双吉AI", "分享真实体验与建议。注册用户评价可参与黑五活动，抽取两位用户各获 ChatGPT Plus 一个月。", "/reviews");
const date = (s: string) => new Date(s).toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai" });
export default async function Reviews({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  if (!reviewsEnabled()) redirect("/"); // 评价墙已关闭：旧链接回到首页
  const page = reviewPage((await searchParams).page);
  const buyer = await getBuyer();
  const db = createServiceClient();
  const [reviews, own] = await Promise.all([
    db.from("shop_reviews").select("id,nickname,body,created_at,eligible", { count: "exact" }).eq("hidden", false).order("created_at", { ascending: false }).order("id", { ascending: false }).range((page-1)*20,page*20-1),
    buyer ? db.from("shop_reviews").select("eligible,hidden").eq("user_id", buyer.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  // Request-time server rendering; database time alone determines eligibility.
  // eslint-disable-next-line react-hooks/purity
  const ended = Date.now() >= Date.parse(REVIEW_CUTOFF);
  return <><SiteHeader /><main className="store-shell flex-1 py-10 sm:py-16">
    <div className="mb-10 max-w-2xl"><p className="mb-4 text-xs font-semibold tracking-[0.2em] text-muted">COMMUNITY / 用户心声</p><h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">你的体验，值得被听见。</h1><p className="mt-5 text-sm leading-7 text-muted">欢迎每一位注册用户分享体验、提出建议。无需购买，也不必只说好话。</p></div>
    <section aria-label="黑五评价活动" className="mb-10 flex flex-col justify-between gap-6 rounded-3xl border border-accent/20 bg-accent/5 p-6 sm:flex-row sm:items-center sm:p-8">
      <div><p className="mb-3 flex items-center gap-2 text-xs font-semibold text-accent"><Gift size={16} />BLACK FRIDAY 2026 · {ended ? "参与已截止" : "评价有礼"}</p><h2 className="text-2xl font-semibold">2 位幸运用户，各获 Plus 一个月</h2><p className="mt-3 text-sm leading-7 text-muted">奖品为 ChatGPT Plus 一个月。北京时间 2026 年 11 月 27 日 23:59:59 前（含该秒）提交评价即可参与。</p></div>
      <a href="#write-review" className="inline-flex shrink-0 items-center gap-2 self-start rounded-full bg-foreground px-5 py-3 text-sm font-semibold text-background">{ended ? "分享我的想法" : "写评价，参与活动"}<ArrowUpRight size={16} /></a>
    </section>
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section aria-label="用户评价"><div className="mb-6 flex items-center justify-between"><h2 className="text-xl font-semibold">真实声音</h2><span className="text-xs text-muted">{reviews.error ? "暂时无法加载" : `${reviews.count ?? 0} 条公开评价 · 最新优先`}</span></div>
        {reviews.error ? <p role="alert" className="rounded-2xl border border-border p-8">评价暂时无法加载，请稍后刷新。</p> : !reviews.data?.length ? <div className="rounded-2xl border border-dashed border-border p-10 text-center"><MessageCircle className="mx-auto mb-4 text-muted" /><p>{page === 1 ? "这里还没有评价，来留下第一条吧。" : "这一页还没有评价。"}</p><p className="mt-2 text-sm text-muted">每一条真实建议，都是我们改进的方向。</p></div> : <div className="grid gap-4 sm:grid-cols-2">{reviews.data.map(r => <article key={r.id} className="min-w-0 rounded-2xl border border-border bg-surface p-6"><div className="flex items-center gap-3"><span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent/10 font-semibold text-accent">{[...r.nickname][0]}</span><div className="min-w-0"><h3 className="break-words text-sm font-semibold">{r.nickname}</h3><time dateTime={r.created_at} className="text-xs text-muted">{date(r.created_at)}</time></div></div><p className="mt-5 whitespace-pre-wrap break-words text-sm leading-7">{r.body}</p><p className="mt-5 border-t border-border pt-3 text-[11px] text-muted">注册用户{r.eligible ? " · 参与评价奖励活动" : ""}</p></article>)}</div>}
        <nav aria-label="评价分页" className="mt-6 flex justify-between text-sm">{page > 1 ? <Link href={`/reviews?page=${page-1}`}>← 上一页</Link> : <span />}{page*20 < (reviews.count ?? 0) && <Link href={`/reviews?page=${page+1}`}>下一页 →</Link>}</nav>
      </section>
      <aside className="space-y-6"><section id="write-review" className="scroll-mt-28 rounded-2xl border border-border bg-surface p-6"><h2 className="mb-5 text-lg font-semibold">留下一点真实感受</h2>{!buyer ? <><p className="mb-5 text-sm leading-7 text-muted">登录即可评价，无需购买。你的邮箱不会显示在评价墙上。</p><Link href="/login?next=/reviews" className="block rounded-full bg-foreground px-5 py-3 text-center text-sm font-semibold text-background">登录 / 注册后评价</Link></> : own.error ? <p role="alert">暂时无法确认提交记录，请刷新重试。</p> : own.data ? <p className="text-sm leading-7">{own.data.eligible ? "你的评价已收到，本期抽奖资格已记录。" : "你的评价已收到，提交时本期活动已截止，未计入本期抽奖。"}{own.data.hidden && " 评价目前未公开展示。"} 每个账号只有一次机会，感谢参与。</p> : <ReviewForm />}</section>
      <section className="rounded-2xl border border-border p-6"><h2 className="mb-4 text-sm font-semibold">活动规则</h2><ul className="space-y-3 text-xs leading-6 text-muted"><li>所有注册并登录的用户均可评价，无需购买。每个账号限提交一条评价、获得本期一次机会。</li><li>按服务器收到并保存评价的时间计算资格。截止后仍可评价，但不参与本期抽奖。</li><li>截止后统计名单，随机抽取 2 位不同用户。具体开奖时间及结果后续在本站公布，不是提交后即时开奖。</li><li>奖品：每人 ChatGPT Plus 一个月。领奖和交付安排随开奖结果公布。</li><li>真实建议及负面评价同样可以参与。不因评分或观点取消资格。</li><li>广告、辱骂或泄露隐私的内容可能被隐藏；展示状态与抽奖资格分开记录。</li></ul></section></aside>
    </div>
  </main><SiteFooter /></>;
}
