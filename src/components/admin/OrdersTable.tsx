import { OrderAccessAction } from "./OrderAccessAction";
import Link from "next/link";
import { Chip, Table, buttonVariants } from "@heroui/react";
import { Price } from "@/components/Price";
import type { AdminOrder } from "@/lib/types";

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("zh-CN", { hour12: false, timeZone: "Asia/Shanghai" });
}

type Props = {
  orders: AdminOrder[];
  page: number;
  pageSize: number;
  total: number;
  query?: string;
};

export function OrdersTable({ orders, page, pageSize, total, query = "" }: Props) {
  if (total === 0) {
    return <p className="text-sm text-muted">没有找到匹配的订单。</p>;
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-3">
      <Table.Root>
        <Table.ScrollContainer>
          <Table.Content aria-label="最近订单">
            <Table.Header>
              <Table.Column isRowHeader>订单号</Table.Column>
              <Table.Column>商品</Table.Column>
              <Table.Column>联系方式</Table.Column>
              <Table.Column className="whitespace-nowrap">数量</Table.Column>
              <Table.Column>金额</Table.Column>
              <Table.Column>状态</Table.Column>
              <Table.Column>时间</Table.Column>
              <Table.Column>客户访问</Table.Column>
            </Table.Header>
            <Table.Body>
              {orders.map((o) => (
                <Table.Row key={o.id} id={o.id}>
                  <Table.Cell>
                    <span
                      className="whitespace-nowrap font-mono text-xs text-muted"
                      title={o.trade_order_id}
                    >
                      {o.trade_order_id}
                    </span>
                  </Table.Cell>
                  <Table.Cell><span className="inline-block min-w-32">{o.product_name ?? "—"}</span></Table.Cell>
                  <Table.Cell>
                    <span className="whitespace-nowrap text-muted">
                      {o.contact ?? "—"}
                    </span>
                  </Table.Cell>
                  <Table.Cell>
                    <span className="font-mono">1</span>
                  </Table.Cell>
                  <Table.Cell>
                    <Price cents={o.amount_cents} />
                  </Table.Cell>
                  <Table.Cell>
                    <OrderChip order={o} />
                  </Table.Cell>
                  <Table.Cell>
                    <span className="whitespace-nowrap text-muted">
                      {formatTime(o.created_at)}
                    </span>
                  </Table.Cell>
                  <Table.Cell>
                    {o.customer_disabled_at ? <div className="min-w-56 max-w-80 space-y-1 text-xs text-muted">
                      <p>停用时间：{formatTime(o.customer_disabled_at)}</p>
                      <p className="whitespace-normal break-words">原因：{o.customer_disabled_reason || "未填写"}</p>
                    </div> : o.status === "paid" ? <OrderAccessAction tradeOrderId={o.trade_order_id} /> : <span className="text-xs text-muted">未支付，无需停用</span>}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
      </Table.Root>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted">
          <span>
            第 {page} / {totalPages} 页 · 共 {total} 单
          </span>
          <div className="flex items-center gap-2">
            <PageLink query={query} page={page - 1} disabled={page <= 1}>
              ← 上一页
            </PageLink>
            <PageLink query={query} page={page + 1} disabled={page >= totalPages}>
              下一页 →
            </PageLink>
          </div>
        </div>
      )}
    </div>
  );
}

function PageLink({
  page,
  query,
  disabled,
  children,
}: {
  page: number;
  query: string;
  disabled: boolean;
  children: React.ReactNode;
}) {
  const cls = buttonVariants({ variant: "outline", size: "sm" });
  if (disabled) {
    return (
      <span className={`${cls} pointer-events-none opacity-50`}>
        {children}
      </span>
    );
  }
  return (
    <Link href={`/admin?tab=orders&page=${page}&q=${encodeURIComponent(query)}#orders`} className={cls}>
      {children}
    </Link>
  );
}

// 状态标签：绿=已发货，黄=待支付，红=缺货，灰=已过期。
function OrderChip({ order }: { order: AdminOrder }) {
  if (order.customer_disabled_at) return <Chip className="whitespace-nowrap" size="sm" variant="soft" color="warning">客户侧已停用</Chip>;
  if (order.status === "pending") {
    return (
      <Chip className="whitespace-nowrap" size="sm" variant="soft" color="warning">
        待支付
      </Chip>
    );
  }
  if (order.status === "expired") {
    return (
      <Chip className="whitespace-nowrap" size="sm" variant="soft" color="default">
        {order.cancelled_at ? "已取消" : "已过期"}
      </Chip>
    );
  }
  if (!order.card_id) {
    return (
      <Chip className="whitespace-nowrap" size="sm" variant="soft" color="danger">
        已付·缺货
      </Chip>
    );
  }
  return (
    <Chip className="whitespace-nowrap" size="sm" variant="soft" color="success">
      已发货
    </Chip>
  );
}
