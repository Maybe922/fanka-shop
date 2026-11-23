// Shared validation only. Never import server credentials into the client bundle.
import { classifySessionAccount } from "@/lib/account-check";

export type RechargeProduct = "chatgpt_card" | "chatgpt_ios";
export type RechargeScope = "recent" | "history";
export const RECHARGE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export type RechargeState = "submitting" | "pending" | "processing" | "unknown" | "retryable" | "blocked" | "succeeded" | "failed";
export type RechargeView = {
  providerOrderId: string; state: RechargeState; confirmed: boolean; email: string;
  message: string; nextPollSeconds: number; stopped: boolean; requestId: string | null;
  httpStatus: number | null; errorCode: string | null;
};
export type RechargeChoice = {
  id: string; orderNo: string; productName: string; product: RechargeProduct;
  paidAt: string | null; recharge: RechargeView | null;
};
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_SESSION_BYTES = 48 * 1024;
export function parseSession(raw: string): { credential: Record<string, unknown>; email: string } {
  if (!raw.trim() || new TextEncoder().encode(raw).length > MAX_SESSION_BYTES) throw new Error("请粘贴完整的 Session JSON，内容不能超过 48 KB");
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error("登录信息不是有效的 JSON，请完整复制 Session 页面内容"); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("请提供完整的 Session 对象，不能只填写 token");
  const credential = value as Record<string, unknown>;
  const user = credential.user as Record<string, unknown> | undefined;
  const email = typeof user?.email === "string" ? user.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || typeof credential.accessToken !== "string" || !credential.accessToken.trim()) {
    throw new Error("Session 中需要包含账号邮箱和完整的 accessToken，请确认已登录目标 ChatGPT 账号");
  }
  const { status } = classifySessionAccount(credential.account);
  if (status === "workspace") throw new Error("本站检测到团队或企业账号，请切换到个人工作区后重新复制登录信息");
  if (status === "member") throw new Error("本站从这份登录信息读到付费会员标记。如果 ChatGPT 已显示免费版，请重新登录目标账号，再复制最新登录信息；仍无法通过时请联系客服");
  return { credential, email };
}

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(value);
}
