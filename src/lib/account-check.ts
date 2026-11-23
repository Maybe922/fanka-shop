// Browser-only precheck: inspect the supplied snapshot, never verify credentials over a network.
export type AccountCheckStatus = "ready" | "member" | "workspace" | "expired" | "unknown";
export type AccountCheckResult = {
  status: AccountCheckStatus;
  email: string;
  planLabel: string;
  accountLabel: string;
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
  // Return a minimal display model. Never retain tokens, full Session, account IDs or name.
  return {
    status, email, planLabel: inactivePersonal ? "付费订阅未启用" : Object.hasOwn(plans, plan) ? plans[plan] : "未能识别",
    accountLabel: classification.status === "workspace" ? "团队 / 组织账号" : structure === "personal" ? "个人账号" : "未提供明确类型",
    checkedAt: new Date(now).toISOString(),
  };
}
