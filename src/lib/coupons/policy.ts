import { z } from "zod";

export const couponCode = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{3,31}$/);
export const couponQuoteInput = z.object({ productId: z.uuid(), code: couponCode }).strict();
const date = z.iso.datetime({ offset: true }).nullable();
export const couponSaveInput = z.object({
  id: z.uuid().optional(), code: couponCode,
  kind: z.enum(["fixed", "percent"]), value: z.number().int().min(1).max(100000000),
  min_amount_cents: z.number().int().min(0).max(100000000),
  product_id: z.uuid().nullable(), starts_at: date, ends_at: date, enabled: z.boolean(),
}).strict().refine(v => v.kind !== "percent" || v.value < 100, { message: "减免比例必须是 1–99 的整数" })
  .refine(v => !v.starts_at || !v.ends_at || Date.parse(v.ends_at) > Date.parse(v.starts_at), { message: "结束时间必须晚于开始时间" });
export const couponToggleInput = z.object({ id: z.uuid(), enabled: z.boolean() }).strict();
export const COUPON_ERRORS: Record<string, string> = {
  COUPON_INVALID: "优惠码不存在或已停用", COUPON_NOT_STARTED: "优惠码尚未开始生效",
  COUPON_EXPIRED: "优惠码已过期", COUPON_PRODUCT: "优惠码不适用于该商品",
  COUPON_MINIMUM: "商品金额未达到优惠码的最低消费要求",
  COUPON_NO_DISCOUNT: "该商品金额太低，无法使用优惠码",
  COUPON_CHANGED: "商品价格或优惠已变化，请重新应用优惠码后再下单",
  PRODUCT_CHANGED: "商品信息已变化，请刷新页面后重试",
};
export type CouponQuote = { code: string; originalAmountCents: number; discountCents: number; amountCents: number };
export type CouponRecord = z.infer<typeof couponSaveInput> & { id: string; created_at: string; paid_uses: number; total_discount_cents: number };
