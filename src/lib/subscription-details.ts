// 账号检测的「在线详情」：从 ChatGPT accounts/check 响应里只挑白名单字段，并提供中文展示。
// 服务端路由与浏览器共用。字段说明见 docs/subscription-query-research.md（主仓库）。

export type SubscriptionDetails = {
  planType: string | null;
  planName: string | null;
  structure: string | null;
  active: boolean | null;
  expiresAt: string | null;
  renewsAt: string | null;
  cancelsAt: string | null;
  billingPeriod: string | null;
  billingCurrency: string | null;
  willRenew: boolean | null;
  purchasePlatform: string | null;
  delinquent: boolean | null;
  createdAt: string | null;
};

const obj = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const str = (v: unknown, max = 64): string | null => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);
const bool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);
const isoDate = (v: unknown): string | null => {
  const s = str(v, 40);
  return s && /^\d{4}-\d{2}-\d{2}T/.test(s) && Number.isFinite(Date.parse(s)) ? new Date(Date.parse(s)).toISOString() : null;
};

/** 只认与 Session.account.id 完全一致的条目，不回退到其他工作区。 */
export function pickSubscriptionDetails(response: unknown, accountId: string): SubscriptionDetails | null {
  const root = obj(response);
  const entry = obj(obj(root?.accounts)?.[accountId]);
  if (!entry || accountId === "__proto__") return null;
  const account = obj(entry.account);
  const ent = obj(entry.entitlement);
  const last = obj(entry.last_active_subscription);
  return {
    planType: str(account?.plan_type)?.toLowerCase() ?? null,
    planName: str(account?.plan_display_name),
    structure: str(account?.structure)?.toLowerCase() ?? null,
    active: bool(ent?.has_active_subscription),
    expiresAt: isoDate(ent?.expires_at),
    renewsAt: isoDate(ent?.renews_at),
    cancelsAt: isoDate(ent?.cancels_at),
    billingPeriod: str(ent?.billing_period)?.toLowerCase() ?? null,
    billingCurrency: str(ent?.billing_currency, 8)?.toUpperCase() ?? null,
    willRenew: bool(last?.will_renew),
    purchasePlatform: str(last?.purchase_origin_platform)?.toLowerCase() ?? null,
    delinquent: bool(ent?.is_delinquent),
    createdAt: isoDate(account?.created_time) ?? isoDate(root?.user_created_at),
  };
}

// ── 展示 ─────────────────────────────────────────────────────────

const CURRENCIES: Record<string, string> = {
  USD: "美元", PHP: "菲律宾比索", TRY: "土耳其里拉", NGN: "尼日利亚奈拉", INR: "印度卢比", EUR: "欧元", GBP: "英镑",
  JPY: "日元", HKD: "港币", TWD: "新台币", SGD: "新加坡元", KRW: "韩元", BRL: "巴西雷亚尔", IDR: "印尼盾",
  MYR: "马来西亚林吉特", THB: "泰铢", VND: "越南盾", PKR: "巴基斯坦卢比", EGP: "埃及镑", ARS: "阿根廷比索",
  MXN: "墨西哥比索", CAD: "加元", AUD: "澳元", CNY: "人民币", KZT: "哈萨克斯坦坚戈", UAH: "乌克兰格里夫纳",
  COP: "哥伦比亚比索", CLP: "智利比索", PEN: "秘鲁索尔", ZAR: "南非兰特", AED: "阿联酋迪拉姆", SAR: "沙特里亚尔",
};

/** 结算币种，不推断账单地址所在国家。 */
export function currencyLabel(code: string | null): string | null {
  if (!code) return null;
  return CURRENCIES[code] ? `${CURRENCIES[code]} · ${code}` : code;
}

export function platformLabel(platform: string | null): string | null {
  if (!platform) return null;
  if (platform === "chatgpt_web" || platform === "web") return "网页订阅";
  if (platform.includes("ios") || platform.includes("apple") || platform.includes("app_store")) return "苹果 App Store";
  if (platform.includes("android") || platform.includes("google") || platform.includes("play")) return "Google Play";
  return "其他渠道";
}

export function periodLabel(period: string | null): string | null {
  if (!period) return null;
  if (period.startsWith("month")) return "月付";
  if (period.startsWith("year") || period.startsWith("annual")) return "年付";
  return null;
}

const dateFmt = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" });
/** 北京时间日期，如 2026/12/11。 */
export const beijingDate = (iso: string) => dateFmt.format(new Date(iso));

export function daysLeft(iso: string, now = Date.now()): number {
  return Math.floor((Date.parse(iso) - now) / 86_400_000);
}

export function ageLabel(iso: string, now = Date.now()): string {
  const days = Math.floor((now - Date.parse(iso)) / 86_400_000);
  if (days < 1) return "今天";
  if (days < 31) return `${days} 天前`;
  const months = Math.floor(days / 30.44);
  return months < 12 ? `${months} 个月前` : `${Math.floor(months / 12)} 年前`;
}
