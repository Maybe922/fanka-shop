// Shared with the browser: only coarse page categories ever leave the page.
export const ANALYTICS_PAGES = {
  home: "商品首页", help: "帮助中心", checkout: "商品结算", payment: "支付页面", order: "订单详情", orders: "我的订单",
} as const;
export type AnalyticsPage = keyof typeof ANALYTICS_PAGES;
export function analyticsPage(path: string): AnalyticsPage | null {
  if (path === "/") return "home";
  if (path === "/help") return "help";
  if (path === "/orders") return "orders";
  if (/^\/checkout\/[^/]+$/.test(path)) return "checkout";
  if (/^\/order\/[^/]+\/pay$/.test(path)) return "payment";
  if (/^\/order\/[^/]+$/.test(path)) return "order";
  return null;
}
export function isAnalyticsBot(ua: string): boolean {
  return !ua || /bot|crawler|spider|headless|playwright|puppeteer|selenium|curl|wget|python|monitor|lighthouse|preview/i.test(ua);
}
export function analyticsDay(now = new Date()): string {
  return new Date(now.getTime() + 8 * 3600_000).toISOString().slice(0, 10);
}
export function shiftAnalyticsDay(day: string, amount: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + amount * 86400_000).toISOString().slice(0, 10);
}
export function validAnalyticsRange(start: string, end: string, now = new Date()): boolean {
  const validDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
  if (!validDay(start) || !validDay(end)) return false;
  const days = (Date.parse(end) - Date.parse(start)) / 86400_000;
  return days >= 0 && days < 90 && end <= analyticsDay(now) && start >= shiftAnalyticsDay(analyticsDay(now), -89);
}
export type AnalyticsStats = {
  start: string; end: string; startedAt: string; generatedAt: string;
  visitors: number; views: number; todayVisitors: number; todayViews: number; orderCount: number;
  registrations: number; todayRegistrations: number; totalRegistered: number;
  daily: { day: string; visitors: number; views: number; registrations: number }[];
  pages: { page: AnalyticsPage; views: number; visitors: number }[];
};
