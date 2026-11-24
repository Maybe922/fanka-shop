import { revalidateTag } from "next/cache";

// 首页商品列表（public_products）的数据缓存标签。
export const PUBLIC_PRODUCTS_TAG = "public-products";
// 买家下单、超时回收等库存变化靠短 TTL 自然刷新；首页展示允许这几秒延迟，
// 真正的库存判断始终在下单接口里原子完成。
export const PUBLIC_PRODUCTS_TTL_SECONDS = 10;

// 后台改价、补货、上下架后立即让首页缓存过期，下一次访问读最新数据。
export function invalidatePublicProducts(): void {
  revalidateTag(PUBLIC_PRODUCTS_TAG, { expire: 0 });
}
