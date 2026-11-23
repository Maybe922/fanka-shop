import { getBuyer } from "@/lib/supabase/auth-server";
import { isAdminEmail } from "@/lib/admin-auth";
import { createServiceClient } from "@/lib/supabase/server";
import { couponSaveInput, couponToggleInput } from "@/lib/coupons/policy";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const reply = (body: object, status = 200) => Response.json(body, { status, headers });
export async function GET(req: Request) {
  const buyer = await getBuyer();
  if (!buyer || !isAdminEmail(buyer.email)) return reply({ error: "仅管理员可以查看" }, 403);
  const page = Number(new URL(req.url).searchParams.get("page") ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 100000) return reply({ error: "分页无效" }, 400);
  const { data, error } = await createServiceClient().rpc("coupon_admin_list", { p_page: page });
  if (error) return reply({ error: "优惠码暂不可用，请确认数据库迁移已完成后重试" }, 503);
  return reply(data);
}
async function save(req: Request, toggle: boolean) {
  const buyer = await getBuyer();
  if (!buyer || !isAdminEmail(buyer.email)) return reply({ error: "仅管理员可以操作" }, 403);
  const origins = new Set([new URL(req.url).origin, "https://cngptplus.shop", "https://www.cngptplus.shop"]);
  if (!origins.has(req.headers.get("origin") ?? "")) return reply({ error: "请求来源无效" }, 403);
  const parsed = (toggle ? couponToggleInput : couponSaveInput).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply({ error: "请检查优惠码、金额、比例和有效期；优惠码需为 4–32 位字母、数字、下划线或短横线" }, 400);
  const { id, ...values } = parsed.data;
  const db = createServiceClient();
  // A code is an enduring identifier. Editing rules never renames it or rewrites order snapshots.
  const patch = { ...values, updated_by: buyer.id, updated_at: new Date().toISOString() };
  let result;
  if (id) {
    let query = db.from("discount_codes").update(patch).eq("id", id);
    if ("code" in values) query = query.eq("code", values.code);
    result = await query.select("id").single();
  } else {
    result = await db.from("discount_codes").insert({ ...patch, created_by: buyer.id }).select("id").single();
  }
  if (result.error) return reply({ error: result.error.code === "23505" ? "这个优惠码已存在，请使用其他名称" : "保存失败，请检查商品或优惠码是否仍存在并重试" }, result.error.code === "23505" ? 409 : 503);
  return reply({ ok: true, id: result.data.id });
}
export const POST = (req: Request) => save(req, false);
export const PATCH = (req: Request) => save(req, true);
