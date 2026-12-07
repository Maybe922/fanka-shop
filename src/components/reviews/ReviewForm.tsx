"use client";
import { useActionState } from "react";
import { submitReview } from "@/app/(store)/reviews/actions";
export function ReviewForm() {
  const [state, action, pending] = useActionState(submitReview, {});
  if (state.success) return <p role="status" className="rounded-xl bg-accent/10 p-5 leading-7 text-accent">{state.eligible ? "评价已发布，本期抽奖资格已记录。开奖后请关注本站公告。" : "评价已发布，感谢分享！本期活动已截止，本次评价不参与抽奖。"}</p>;
  const field = "mt-2 w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent";
  return <form action={action} className="space-y-5">
    <label className="block text-sm font-medium">公开昵称<input name="nickname" required maxLength={20} placeholder="起一个昵称，不要填写邮箱" className={field} /></label>
    <label className="block text-sm font-medium">你的体验或建议<textarea name="body" required minLength={5} maxLength={500} rows={5} placeholder="想法、建议、购买或使用体验，都欢迎分享（5–500 字）" className={field} /></label>
    <p className="text-xs leading-6 text-muted">请勿填写邮箱、手机号、订单号、卡密或账号凭证。提交后暂不支持自行修改，请确认内容。</p>
    <label className="flex items-start gap-3 text-xs leading-6 text-muted"><input name="consent" type="checkbox" required className="mt-1.5" />我同意公开以上昵称与评价，并已阅读本页活动规则。评价的正负面不影响抽奖资格。</label>
    {state.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
    <button disabled={pending} className="w-full rounded-full bg-foreground px-5 py-3 text-sm font-semibold text-background disabled:opacity-50">{pending ? "正在提交…" : "发布我的评价"}</button>
  </form>;
}
