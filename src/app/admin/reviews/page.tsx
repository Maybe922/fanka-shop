import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isAdmin } from "@/lib/admin-auth";
import { getBuyer } from "@/lib/supabase/auth-server";
import { createServiceClient } from "@/lib/supabase/server";
import { reviewPage } from "@/lib/reviews/policy";
export const dynamic = "force-dynamic";
async function moderate(form: FormData) {
  "use server";
  if (!await isAdmin()) throw new Error("无权操作");
  const buyer = await getBuyer();
  const id = String(form.get("id") ?? "");
  const hidden = form.get("hidden") === "true";
  const reason = String(form.get("reason") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(id) || (hidden && (!reason || reason.length > 200))) throw new Error("请填写 1–200 字处理原因");
  const { error } = await createServiceClient().from("shop_reviews").update({ hidden, moderation_reason: hidden ? reason : null, moderated_at: new Date().toISOString(), moderated_by: buyer!.id }).eq("id", id);
  if (error) throw new Error("保存失败，请重试");
  revalidatePath("/reviews"); revalidatePath("/admin/reviews");
}
export default async function AdminReviews({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  if (!await isAdmin()) redirect("/login?next=/admin/reviews");
  const page = reviewPage((await searchParams).page);
  const db = createServiceClient();
  const [result, eligible] = await Promise.all([
    db.from("shop_reviews").select("*", { count: "exact" }).order("created_at", { ascending: false }).order("id", { ascending: false }).range((page-1)*30,page*30-1),
    db.from("shop_reviews").select("id", { count: "exact", head: true }).eq("eligible", true),
  ]);
  return <main className="store-shell flex-1 py-10"><Link href="/admin" className="text-sm text-muted">← 管理后台</Link><h1 className="mt-6 text-3xl font-semibold">评价与活动名单</h1><p className="my-5 text-sm text-muted">{result.error || eligible.error ? "数据加载失败，请刷新重试" : `共 ${result.count ?? 0} 条评价，本期 ${eligible.count ?? 0} 个参抽账号。`} 截止：北京时间 2026-11-27 23:59:59。隐藏评价不会取消资格；此处不执行抽奖。</p>
    <div className="space-y-4">{result.data?.map(r => <article key={r.id} className="rounded-2xl border border-border p-5"><h2 className="font-semibold">{r.nickname} · {r.hidden ? "已隐藏" : "公开中"} · {r.eligible ? "本期有资格" : "截止后评价"}</h2><p className="my-2 break-all text-xs text-muted">账号 ID：{r.user_id} · {new Date(r.created_at).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}（北京时间）</p><p className="my-4 whitespace-pre-wrap break-words text-sm">{r.body}</p>{r.moderation_reason && <p className="mb-3 text-xs text-muted">隐藏原因：{r.moderation_reason}</p>}<form action={moderate} className="flex flex-wrap gap-3"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="hidden" value={String(!r.hidden)} />{!r.hidden && <input name="reason" required maxLength={200} placeholder="隐藏原因（不可因负面评价隐藏）" className="min-w-0 flex-1 rounded-lg border border-border bg-background p-2 text-sm" />}<button className="rounded-lg border border-border px-4 py-2 text-sm">{r.hidden ? "恢复展示" : "隐藏内容"}</button></form></article>)}</div><nav className="mt-6 flex justify-between">{page>1 ? <Link href={`/admin/reviews?page=${page-1}`}>上一页</Link> : <span />}{page*30<(result.count??0) && <Link href={`/admin/reviews?page=${page+1}`}>下一页</Link>}</nav></main>;
}
