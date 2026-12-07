import {isSmsProduct} from "@/lib/sms/policy";
import {receivedSmsIds} from "@/lib/sms/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, Chip, buttonVariants } from "@heroui/react";
import { getBuyer } from "@/lib/supabase/auth-server";
import { getMyOrders, expireStaleOrders } from "@/lib/data";
import { Price } from "@/components/Price";
import type { AdminOrder, DeliveryMode } from "@/lib/types";
import { deliveryModeFor } from "@/lib/delivery";
import { rechargeProducts, redeemedOrderIds } from "@/lib/recharge/server";

export const dynamic = "force-dynamic";

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("zh-CN", { hour12: false });
}

export default async function OrdersPage() {
  // 每次查询都要往返一趟数据库，互不依赖的就一起发：
  // 校验登录与回收超时订单同时进行；回收完再读订单（保证状态最新）；接码/充值两项标记再一起查。
  const [buyer] = await Promise.all([getBuyer(), expireStaleOrders()]);
  if (!buyer) redirect("/login?next=/orders");

  const orders = await getMyOrders(buyer.id);
  const rechargeMapping = rechargeProducts();
  const [smsReceived, redeemed] = await Promise.all([
    receivedSmsIds(buyer.id, orders.filter((o) => isSmsProduct(o.product_id)).map((o) => o.id)),
    redeemedOrderIds(buyer.id, orders.filter((o) => o.status === "paid").map((o) => o.id)),
  ]);

  return (
    <main className="flex-1">
      <div className="mx-auto max-w-3xl px-5 py-12">
        <h1 className="text-2xl font-semibold tracking-tight">订单中心</h1>
        <p className="mt-1.5 text-sm text-muted">
          {buyer.email} 的全部订单，可继续支付、充值或查看交付结果。
        </p>

        {orders.length === 0 ? (
          <Card
            variant="secondary"
            className="mt-8 border border-dashed border-border px-6 py-16 text-center shadow-none"
          >
            <p className="text-sm font-medium">还没有订单</p>
            <Link href="/" className="mt-3 inline-block text-sm text-accent">
              去首页挑选商品 →
            </Link>
          </Card>
        ) : (
          <ul className="mt-8 space-y-3">
            {orders.map((o) => (
              <OrderRow key={o.id} order={o} smsReceived={smsReceived.has(o.id)} onsiteRecharge={Boolean(rechargeMapping[o.product_id])} mode={deliveryModeFor(o.product_id, redeemed.has(o.id))} redeemed={redeemed.has(o.id)} />
            ))}
          </ul>
        )}

        <Link
          href="/"
          className="mt-8 inline-block text-sm text-muted transition-colors hover:text-foreground"
        >
          ← 返回首页
        </Link>
      </div>
    </main>
  );
}

function StatusChip({ order, redeemed, smsReceived }: { order: AdminOrder; redeemed:boolean; smsReceived:boolean }) {
  if(smsReceived) return <Chip size="sm" variant="soft" color="success">已收码</Chip>;
  if (order.status === "paid" && redeemed) return <Chip size="sm" variant="soft" color="success">已兑换</Chip>;
  if (order.status === "pending") {
    return (
      <Chip size="sm" variant="soft" color="warning">
        待支付
      </Chip>
    );
  }
  if (order.status === "expired") {
    return (
      <Chip size="sm" variant="soft" color="default">
        {order.cancelled_at ? "已取消" : "已过期"}
      </Chip>
    );
  }
  if (!order.card_id) {
    return (
      <Chip size="sm" variant="soft" color="danger">
        已付·缺货
      </Chip>
    );
  }
  return (
    <Chip size="sm" variant="soft" color="success">
      已支付
    </Chip>
  );
}

function OrderAction({ order, onsiteRecharge, redeemed, smsReceived, mode }: { order: AdminOrder; onsiteRecharge:boolean; redeemed:boolean; smsReceived:boolean; mode: DeliveryMode }) {
  if (order.status === "paid" && redeemed) return <Link href={`/recharge?order=${order.id}`} className={`${buttonVariants({variant:"secondary",size:"sm"})} shrink-0`}>查看充值结果</Link>;
  if (order.status === "pending") {
    return (
      <Link
        href={`/order/${order.id}/pay`}
        className={`${buttonVariants({ variant: "primary", size: "sm" })} shrink-0`}
      >
        去支付
      </Link>
    );
  }
  if (order.status === "expired") {
    return (
      <Link
        href={`/checkout/${order.product_id}`}
        className={`${buttonVariants({ variant: "outline", size: "sm" })} shrink-0`}
      >
        重新下单
      </Link>
    );
  }
  if (isSmsProduct(order.product_id) && order.card_id) return <Link href={`/sms?order=${order.id}`} className={`${buttonVariants({variant:"primary",size:"sm"})} shrink-0`}>{smsReceived?"查看验证码":"立即接码"}</Link>;
  if (onsiteRecharge && order.card_id) return <Link href={`/recharge?order=${order.id}`} className={`${buttonVariants({variant:"primary",size:"sm"})} shrink-0`}>立即充值</Link>;
  return (
    <Link
      href={`/order/${order.id}`}
      className={`${buttonVariants({ variant: "secondary", size: "sm" })} shrink-0`}
    >
      {!order.card_id ? "查看订单" : mode === "card" ? "查看卡密" : mode === "service" ? "联系客服充值" : "查看订单"}
    </Link>
  );
}

function OrderRow({ order, onsiteRecharge, redeemed, smsReceived, mode }: { order: AdminOrder; onsiteRecharge:boolean; redeemed:boolean; smsReceived:boolean; mode: DeliveryMode }) {
  return (
    <li>
      <Card className="flex flex-row items-center justify-between gap-4 p-4">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <span className="truncate text-sm font-semibold">
              {order.product_name ?? "—"}
            </span>
            <StatusChip smsReceived={smsReceived} order={order} redeemed={redeemed} />
          </div>
          <p className="mt-1.5 text-xs text-muted">
            <Price cents={order.amount_cents} />
            {" · "}
            {formatTime(order.created_at)}
          </p>
          <p className="mt-0.5 truncate font-mono text-xs text-muted">
            订单号 {order.trade_order_id}
          </p>
        </div>
        <OrderAction smsReceived={smsReceived} order={order} onsiteRecharge={onsiteRecharge} redeemed={redeemed} mode={mode} />
      </Card>
    </li>
  );
}
