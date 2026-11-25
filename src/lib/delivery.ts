import "server-only";
import { isSmsProduct } from "@/lib/sms/policy";
import { rechargeProducts } from "@/lib/recharge/server";
import type { DeliveryMode } from "@/lib/types";

// 买家默认看不到卡密：
// - recharge：本站充值（HONGYUN_PRODUCT_MAP 里的 Plus 卡充 / Plus iOS），卡密由服务器直接提交通道；
// - sms：本站接码（Codex 短信接码），卡密只在服务器转给接码平台；
// - service：其余商品（如 Pro），付款后由客服代为充值，卡密只在后台可见。
// 只有下面这些「交付内容就是账号本身」的商品才把卡密展示给买家。新商品默认走 service，
// 需要展示时再显式加进来。
export const SHOW_SECRET_PRODUCTS: ReadonlySet<string> = new Set([
  "3765c68f-93ff-4e73-b14c-0d5fe1c8f866", // GPT（成品号）——账号密码即商品，已下架
  "0ab3a4e4-bfbe-462d-8719-34de46ed31e7", // 谷歌邮箱——账号密码即商品，已下架
  "c0e7d738-0051-4a1d-b9e5-8b1e84ede3c0", // 支付联调测试 · BEP20（非正式商品）
  "10cfb8c9-c0ac-499c-9528-5298cafe9ed8", // 支付联调测试 · BEP20（非正式商品）
]);

/** redeemed：该订单已有确认的本站充值记录（即使商品后来移出了充值映射，也继续走充值结果页）。 */
export function deliveryModeFor(productId: string, redeemed = false): DeliveryMode {
  if (isSmsProduct(productId)) return "sms";
  if (redeemed || rechargeProducts()[productId]) return "recharge";
  if (SHOW_SECRET_PRODUCTS.has(productId)) return "card";
  return "service";
}
