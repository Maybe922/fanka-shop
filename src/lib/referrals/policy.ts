export type ReferralSource = { code: string; expires: number };
export const REFERRAL_DAYS = 30;
export const validInviteCode = (code: string) => /^[a-f0-9]{24}$/.test(code);
export function referralRange(start: string, end: string) {
  const valid = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
  if (!valid(start) || !valid(end)) return null;
  const from = Date.parse(`${start}T00:00:00+08:00`);
  const until = Date.parse(`${end}T00:00:00+08:00`) + 86400000;
  if (until <= from || until-from > 366*86400000) return null;
  return { from: new Date(from).toISOString(), until: new Date(until).toISOString() };
}
export function formatReferralMoney(cents: string) {
  const n = BigInt(cents); const sign = n<BigInt(0) ? '-' : ''; const a=n<BigInt(0) ? -n : n;
  return `${sign}¥${(a/BigInt(100)).toLocaleString('zh-CN')}.${String(a%BigInt(100)).padStart(2,'0')}`;
}
export type ReferralSummary = { customers:number; newCustomers:number; orderingCustomers:number; orders:number; payingCustomers:number; paidOrders:number; amountCents:string; firstOrders:number; repeatOrders:number };
export type Promoter = { id:string; userId?:string; email?:string; code:string; status:'active'|'paused'; summary?:ReferralSummary };
export type ReferralRow = { customer?:string; product?:string; email?:string; createdAt?:string; verifiedAt?:string; paidAt?:string; amountCents?:string; status?:string; purchase?:string; paidInRange?:boolean; actor?:string; action?:string };
export type ReferralReport = { promoter:Promoter; summary:ReferralSummary; rows:ReferralRow[]; total:number; page:number; pageSize:number; kind:string };
