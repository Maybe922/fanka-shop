import { Card, Skeleton } from "@heroui/react";
import { RouteLoading } from "@/components/storefront/RouteLoading";

// 「我的订单」的骨架：标题是固定的，先直接显示；订单行用和真实行同样大小的卡片占位，换上真内容时不跳动。
export default function Loading() {
  return (
    <RouteLoading className="mx-auto max-w-3xl px-5 py-12">
      <h1 className="text-2xl font-semibold tracking-tight">订单中心</h1>
      <Skeleton className="mt-2.5 h-4 w-80 max-w-full rounded-lg" />
      <ul className="mt-8 space-y-3">
        {[0, 1, 2].map((i) => (
          <li key={i}>
            <Card className="flex flex-row items-center justify-between gap-4 p-4">
              <div className="min-w-0 flex-1">
                <Skeleton className="h-5 w-44 max-w-full rounded-lg" />
                <Skeleton className="mt-2 h-3.5 w-36 rounded-md" />
                <Skeleton className="mt-1.5 h-3.5 w-56 max-w-full rounded-md" />
              </div>
              <Skeleton className="h-8 w-20 shrink-0 rounded-xl" />
            </Card>
          </li>
        ))}
      </ul>
    </RouteLoading>
  );
}
