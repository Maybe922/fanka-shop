import { SiteHeader } from "@/components/SiteHeader";

// 前台各页共用的外壳。导航栏放在这里只渲染一次：在前台页面之间切换时它原地不动，
// 服务器只重新渲染下面的页面内容，不再每次换页都重查登录态和推广员身份。
// 登录后 LoginForm 会 router.refresh()，退出登录的 server action 会删 cookie，
// Next 都会连同布局一起重渲染，所以导航栏里的账户状态不会过期。
export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      {children}
    </>
  );
}
