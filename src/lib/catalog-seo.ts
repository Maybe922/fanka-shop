import { cache } from "react";
import { createPublicClient } from "@/lib/supabase/public";
import type { PublicProduct } from "@/lib/types";

// Read only the public view; crawler requests must never run order expiry jobs.
export const getSeoProducts = cache(async (): Promise<PublicProduct[]> => {
  const { data, error } = await createPublicClient().from("public_products")
    .select("id, name, description, price_cents, sort_order, stock, image_url, contact_only, sold_count")
    .order("sort_order", { ascending: true });
  if (error) throw new Error("公开商品目录暂时不可用");
  return data ?? [];
});
export const getSeoProduct = cache(async (id: string): Promise<PublicProduct | null> => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const { data, error } = await createPublicClient().from("public_products")
    .select("id, name, description, price_cents, sort_order, stock, image_url, contact_only, sold_count")
    .eq("id", id).maybeSingle();
  if (error) throw new Error("公开商品信息暂时不可用");
  return data;
});
export function productDescription(product: PublicProduct): string {
  const detail = product.description?.trim() || (product.contact_only
    ? "联系客服确认套餐、充值方式与交付安排。"
    : "自助下单，付款确认后在订单中查看交付内容，并按商品指引使用。");
  return `${product.name}：${detail} 购买前请查看价格、交付流程与售后说明。`.replace(/\s+/g, " ").slice(0, 160);
}
