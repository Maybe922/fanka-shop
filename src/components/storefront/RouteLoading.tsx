import { Skeleton } from "@heroui/react";

/**
 * 换页时立即显示的占位骨架（各路由 loading.tsx 共用）。
 * 点下导航的同一刻就替换掉旧页面，等服务器把新页面内容送到再换成真内容。
 * route-loading 让它用很短的淡入出现（见 globals.css）。
 *
 * 只给要等数据库的页面（我的订单、接码、充值）加 loading.tsx，不放在 (store) 顶层：
 * 有 loading 的页面会先发出 200 再流式渲染，页面里的 redirect()/notFound() 就只能在浏览器里跳转，
 * 拿不到真正的 307/404（评价墙关闭后的 307、商品下架的 404 都要保留）；帮助等不查库的页面本来就快，
 * 加骨架反而会被 React 至少停留 300ms。
 */
export function RouteLoading({ children, className = "store-shell py-10 sm:py-14" }: { children?: React.ReactNode; className?: string }) {
  return (
    <main className="route-loading flex-1" aria-busy="true">
      <p role="status" className="sr-only">页面加载中…</p>
      <div className={className}>
        {children ?? (
          <>
            <Skeleton className="h-3 w-28 rounded-full" />
            <Skeleton className="mt-5 h-9 w-full max-w-md rounded-xl" />
            <Skeleton className="mt-4 h-4 w-full max-w-lg rounded-lg" />
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-44 rounded-2xl" />)}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
