// Basic precheck parses the pasted snapshot in the browser. The optional online details
// (src/app/api/account-check) are merged in afterwards via refineWithDetails().
import type { SubscriptionDetails } from "@/lib/subscription-details";

export type AccountCheckStatus = "ready" | "member" | "workspace" | "expired" | "unknown";
export type AccountCheckResult = {
  status: AccountCheckStatus;
  email: string;
  planLabel: string;
  accountLabel: string;
  /** ChatGPT 用户名（Session.user.name），仅展示。 */
  name: string | null;
  /** 账号创建时间（Session.account.createdTime），ISO。 */
  createdAt: string | null;
  checkedAt: string;
};
const object = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const normalized = (value: unknown) => typeof value === "string" ? value.trim().toLowerCase() : "";
const plans: Record<string, string> = {
  free: "免费版", plus: "ChatGPT Plus", pro: "ChatGPT Pro", prolite: "ChatGPT Pro（prolite）", go: "ChatGPT Go",
  team: "ChatGPT Team", business: "ChatGPT Business", enterprise: "ChatGPT Enterprise", edu: "ChatGPT Edu",
};
const workspaceTypes = ["team", "business", "enterprise", "edu", "organization", "workspace"];
const paidPlans = ["plus", "pro", "prolite", "go"];

export function classifySessionAccount(value: unknown) {
  const account = object(value);
  const primaryPlan = normalized(account?.planType);
  const alternatePlan = normalized(account?.plan_type);
  const plan = primaryPlan || alternatePlan;
  const structure = normalized(account?.structure);
  const planFields = [primaryPlan, alternatePlan].filter(Boolean);
  const active = account?.isPaidSubscriptionActive;
  const hasPaidPlan = planFields.some(p => paidPlans.includes(p));
  const inactivePersonal = structure === "personal" && active === false && hasPaidPlan &&
    planFields.every(p => p === "free" || paidPlans.includes(p));

  let status: Exclude<AccountCheckStatus, "expired"> = "unknown";
  if (workspaceTypes.includes(structure) || planFields.some(p => workspaceTypes.includes(p))) status = "workspace";
  else if (inactivePersonal) status = "ready";
  else if (active === true || hasPaidPlan) status = "member";
  else if (plan === "free" && structure === "personal" && planFields.every(p => p === "free") &&
    (active === undefined || active === false)) status = "ready";

  return { status, plan, structure, inactivePersonal: status === "ready" && inactivePersonal };
}

export function inspectAccountSession(raw: string, now = Date.now()): AccountCheckResult {
  if (!raw.trim()) throw Error("请先粘贴完整的 ChatGPT Session JSON。");
  if (new TextEncoder().encode(raw).length > 48 * 1024) throw Error("登录信息超过 48 KB，请确认复制的是 Session 页面内容。");
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw Error("内容不是完整的 JSON，请重新复制 Session 页面的全部内容。"); }
  const session = object(value);
  if (!session) throw Error("请粘贴完整的 Session 对象，不能只填写 Token。");
  const user = object(session.user);
  const email = typeof user?.email === "string" ? user.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
      typeof session.accessToken !== "string" || !session.accessToken.trim()) {
    throw Error("没有读到完整的邮箱和登录凭证。请先登录目标 ChatGPT 账号，再重新复制 Session。");
  }
  const classification = classifySessionAccount(session.account);
  const { plan, structure, inactivePersonal } = classification;
  let status: AccountCheckStatus = classification.status;

  // Session.expires describes login validity, NEVER subscription expiry.
  if (session.expires !== undefined) {
    const expiry = typeof session.expires === "string" && /^\d{4}-\d{2}-\d{2}T/.test(session.expires) ? Date.parse(session.expires) : NaN;
    if (Number.isFinite(expiry) && expiry <= now) status = "expired";
    else if (!Number.isFinite(expiry)) status = "unknown";
  }
  const name = typeof user?.name === "string" && user.name.trim() && user.name.length <= 64 ? user.name.trim() : null;
  const created = object(session.account)?.createdTime;
  const createdAt = typeof created === "number" && Number.isFinite(created) && created > 1e9 && created < 1e11
    ? new Date(created * 1000).toISOString() : null;
  // Return a minimal display model. Never retain tokens, the full Session or account IDs.
  return {
    status, email, planLabel: inactivePersonal ? "付费订阅未启用" : Object.hasOwn(plans, plan) ? plans[plan] : "未能识别",
    accountLabel: classification.status === "workspace" ? "团队 / 组织账号" : structure === "personal" ? "个人账号" : "未提供明确类型",
    name, createdAt,
    checkedAt: new Date(now).toISOString(),
  };
}

/** 在线详情查询所需的最小凭证；拿不到就不查。调用方用完即丢，不放进 state。 */
export function sessionQueryInput(raw: string): { accessToken: string; accountId: string } | null {
  try {
    const session = object(JSON.parse(raw));
    const accessToken = typeof session?.accessToken === "string" ? session.accessToken.trim() : "";
    const id = object(session?.account)?.id;
    const accountId = typeof id === "string" ? id.trim() : "";
    return accessToken && /^[A-Za-z0-9-]{8,64}$/.test(accountId) ? { accessToken, accountId } : null;
  } catch {
    return null;
  }
}

/** 用在线详情修正基础判断：登录已过期 / 团队账号保持不变；其余以 ChatGPT 返回的订阅状态为准。 */
export function refineWithDetails(result: AccountCheckResult, details: SubscriptionDetails): AccountCheckResult {
  if (result.status === "expired" || result.status === "workspace") return result;
  const plan = details.planType ?? "";
  const workspace = workspaceTypes.includes(details.structure ?? "") || workspaceTypes.includes(plan);
  let status: AccountCheckStatus = result.status;
  if (workspace) status = "workspace";
  else if (details.active === true) status = "member";
  else if (details.active === false && details.structure === "personal") status = "ready";
  const known = Object.hasOwn(plans, plan) ? plans[plan] : details.planName ? `ChatGPT ${details.planName}` : null;
  const planLabel = details.active === false && plan !== "free" && known ? "免费版（付费订阅已结束）" : known ?? result.planLabel;
  return {
    ...result, status, planLabel,
    accountLabel: workspace ? "团队 / 组织账号" : details.structure === "personal" ? "个人账号" : result.accountLabel,
    createdAt: details.createdAt ?? result.createdAt,
  };
}
