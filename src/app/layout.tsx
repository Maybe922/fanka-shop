import type { Metadata } from "next";
import { ChatLauncher } from "@/components/ChatLauncher";
import { SITE_URL, HOME_TITLE, HOME_DESCRIPTION } from "@/lib/seo";
import { Suspense } from "react";
import { VisitTracker } from "@/components/analytics/VisitTracker";
import { Geist_Mono, Inter } from "next/font/google";
import "./globals.css";

// 拉丁字母与数字用 Inter（中文回落系统字体）；价格 / 编号用 Geist Mono。与 coss ui 一致。
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

// 正式站在 VPS（无 VERCEL 变量），可被搜索引擎收录。
// Vercel 部署仅作测试环境（VERCEL=1）→ noindex，避免与正式站抢 SEO、防被收录。
const isTestEnv = process.env.VERCEL === "1";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: HOME_TITLE,
  description: HOME_DESCRIPTION,
  ...(isTestEnv ? { robots: { index: false, follow: false } } : {}),
};

// 首屏无闪烁恢复深色偏好：在正文渲染前同步执行，只读 localStorage 常量键。
// 默认浅色（品牌主形态）；用户手动切过深色才记忆为深色。
const THEME_INIT = `(function(){try{if(localStorage.getItem("theme")==="dark"){var e=document.documentElement;e.classList.remove("light");e.classList.add("dark");e.dataset.theme="dark"}}catch(t){}})()`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="zh-CN"
      data-theme="light"
      className={`${inter.variable} ${geistMono.variable} light h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col">
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
        <Suspense fallback={null}><VisitTracker /></Suspense>
        {children}
        <ChatLauncher />
      </body>
    </html>
  );
}
