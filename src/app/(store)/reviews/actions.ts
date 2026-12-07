"use server";
import { getBuyer } from "@/lib/supabase/auth-server";
import { createServiceClient } from "@/lib/supabase/server";
import { reviewInput, reviewsEnabled } from "@/lib/reviews/policy";
import { revalidatePath } from "next/cache";
export type ReviewState = { error?: string; success?: boolean; eligible?: boolean };
export async function submitReview(_previous: ReviewState, form: FormData): Promise<ReviewState> {
  if (!reviewsEnabled()) return { error: "评价墙已关闭，暂不接收新评价" };
  const buyer = await getBuyer();
  if (!buyer) return { error: "请先登录，再提交评价" };
  if (form.get("consent") !== "on") return { error: "请确认公开评价及活动规则" };
  let input;
  try { input = reviewInput(form.get("nickname"), form.get("body")); }
  catch (e) { return { error: e instanceof Error ? e.message : "请检查填写内容" }; }
  try {
    const { data, error } = await createServiceClient().from("shop_reviews")
      .insert({ user_id: buyer.id, ...input }).select("eligible").single();
    if (error?.code === "23505") return { error: "此账号已经提交过评价，每个账号只有一次活动机会。请刷新查看。" };
    if (error || !data) throw new Error("save failed");
    revalidatePath("/reviews"); revalidatePath("/admin/reviews");
    return { success: true, eligible: data.eligible };
  } catch { return { error: "暂时无法保存评价，请稍后重试" }; }
}
