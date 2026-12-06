export const REVIEW_CUTOFF = "2026-11-28T00:00:00+08:00";

// 评价墙 2026-12-06 起关闭（站长：没什么人用）。页面、导航、页脚、站点地图和提交接口都跟随这个开关；
// 已有评价数据和后台「评价管理」保留。重新开放：服务器 .env.local 设 REVIEWS_ENABLED=true 后重启并重新构建。
export function reviewsEnabled() {
  return process.env.REVIEWS_ENABLED === "true";
}
export function reviewInput(nickname: unknown, body: unknown) {
  if (typeof nickname !== "string" || typeof body !== "string") throw new Error("请填写昵称和评价");
  const name = nickname.trim(); const text = body.trim();
  if ([...name].length < 1 || [...name].length > 20) throw new Error("昵称请填写 1–20 个字");
  if ([...text].length < 5 || [...text].length > 500) throw new Error("评价请填写 5–500 个字");
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(name + text)) throw new Error("内容包含不支持的字符");
  return { nickname: name, body: text };
}
export function reviewPage(value: unknown) {
  const n = Number(value ?? 1);
  return Number.isSafeInteger(n) && n >= 1 && n <= 100000 ? n : 1;
}
