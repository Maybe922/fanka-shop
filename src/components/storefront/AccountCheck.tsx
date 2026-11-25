"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Button, buttonVariants } from "@heroui/react";
import { ArrowRight, AtSign, BadgeCheck, CalendarClock, CalendarPlus, Check, CircleAlert, CircleHelp, ClipboardPaste, Coins, ExternalLink, LoaderCircle, LockKeyhole, MonitorSmartphone, RefreshCw, RotateCcw, ScanLine, ShieldCheck, UserRound } from "lucide-react";
import { inspectAccountSession, refineWithDetails, sessionQueryInput, type AccountCheckResult, type AccountCheckStatus } from "@/lib/account-check";
import { ageLabel, beijingDate, currencyLabel, daysLeft, periodLabel, platformLabel, type SubscriptionDetails } from "@/lib/subscription-details";
import { CustomerService } from "@/components/CustomerService";

import styles from "./AccountCheck.module.css";

const SESSION_URL = "https://chatgpt.com/api/auth/session";

type Detail = { kind: "idle" } | { kind: "loading" } | { kind: "ok"; details: SubscriptionDetails } | { kind: "error"; message: string };
type Outcome = { title: string; tone: "ready" | "caution"; description: string; advice: string };

const base: Record<AccountCheckStatus, Outcome> = {
  ready: { title: "可以开通", tone: "ready", description: "这是个人账号，当前没有有效的付费订阅。", advice: "可以用本站 Plus 卡充自助开通。实际能否开通仍以充值通道的最终校验为准。" },
  member: { title: "暂时开不了", tone: "caution", description: "这个账号已有付费会员，本站暂不自动续费或覆盖现有会员。", advice: "等 ChatGPT 实际恢复为免费版后，重新复制最新 Session 再检测。已经付款的客户可到原订单继续充值，无需重新下单。" },
  workspace: { title: "请先切换个人账号", tone: "caution", description: "这份登录信息带有团队、企业或组织标记，不适用于本站个人订阅充值。", advice: "请在 ChatGPT 中切换到要充值的个人账号，再打开 Session 页面，复制最新内容重新检测。" },
  expired: { title: "请更新登录信息", tone: "caution", description: "这份 Session 标注的登录有效期已过，无法用它判断账号状态。", advice: "重新登录目标 ChatGPT 账号，打开登录信息页面并复制最新内容。这里的登录有效期不代表会员到期时间。" },
  unknown: { title: "暂时无法判断", tone: "caution", description: "这份登录信息缺少明确的套餐或账号类型，或者字段信息不完整。", advice: "请重新复制最新 Session 再试。仍无法判断时，请在 ChatGPT 中查看套餐并联系客服确认后再购买。" },
};

function outcomeFor(view: AccountCheckResult, d: SubscriptionDetails | null, now: number): Outcome {
  const o = base[view.status];
  if (view.status !== "member" || !d?.expiresAt || d.active !== true) return o;
  const date = beijingDate(d.expiresAt);
  const n = daysLeft(d.expiresAt, now);
  if (d.willRenew === true) {
    return { ...o, description: `会员 ${date} 到期，但自动续费还开着，到期会自动扣款续上。`, advice: "如果想用本站充值，请先在 ChatGPT 设置里取消自动续费，等到期恢复免费版后再来检测。已付款的客户可到原订单继续充值，无需重新下单。" };
  }
  return {
    ...o,
    title: n >= 1 ? `${n} 天后可开通` : "即将到期",
    description: `会员 ${date} 到期，自动续费已关闭。本站暂不覆盖或叠加现有会员。`,
    advice: `${date} 到期、账号恢复免费版后，重新复制最新 Session 检测即可开通。已付款的客户可到原订单继续充值，无需重新下单；想升级 Pro 请联系客服。`,
  };
}

function methodFor(view: AccountCheckResult, d: SubscriptionDetails | null): { text: string; good: boolean } | null {
  if (view.status === "ready") return { text: "本站 Plus 卡充 · 自助开通", good: true };
  if (view.status === "workspace") return { text: "切换个人账号后再检测", good: false };
  if (view.status !== "member") return null;
  if (d?.willRenew === true) return { text: "先关闭自动续费，到期后开通", good: false };
  if (d?.expiresAt && d.active) return { text: `${beijingDate(d.expiresAt)} 到期后自助开通`, good: false };
  return { text: "会员到期后再开通", good: false };
}

export function AccountCheck() {
  const [raw, setRaw] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<AccountCheckResult | null>(null);
  const [detail, setDetail] = useState<Detail>({ kind: "idle" });
  const [reading, setReading] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const alive = useRef(true);
  const run = useRef(0);
  useEffect(() => {
    alive.current = true;
    const clear = () => { setRaw(""); setResult(null); setError(""); setDetail({ kind: "idle" }); };
    window.addEventListener("pagehide", clear);
    return () => { alive.current = false; window.removeEventListener("pagehide", clear); };
  }, []);
  const settled = result && detail.kind !== "loading";
  useEffect(() => {
    if (settled) {
      resultHeading.current?.focus({ preventScroll: true });
      resultHeading.current?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [settled]);

  // 只读在线查询：凭证只活在这次请求的闭包里，不进 state。
  async function lookup(query: { accessToken: string; accountId: string }) {
    const id = ++run.current;
    setDetail({ kind: "loading" });
    try {
      const res = await fetch("/api/account-check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(query), cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as { details?: SubscriptionDetails; error?: string };
      if (id !== run.current || !alive.current) return;
      setDetail(res.ok && data.details ? { kind: "ok", details: data.details } : { kind: "error", message: data.error ?? "订阅详情暂时查不到" });
    } catch {
      if (id === run.current && alive.current) setDetail({ kind: "error", message: "网络异常，订阅详情暂时查不到" });
    }
  }

  function check(value = raw) {
    let basic: AccountCheckResult;
    try { basic = inspectAccountSession(value); }
    catch (e) { setError(e instanceof Error ? e.message : "暂时无法读取，请重新复制登录信息。"); return; }
    const query = basic.status === "expired" ? null : sessionQueryInput(value);
    setResult(basic); setRaw(""); setError("");
    if (query) void lookup(query);
    else setDetail(basic.status === "expired" ? { kind: "idle" } : { kind: "error", message: "这份 Session 缺少账号 ID" });
  }
  async function paste() {
    setReading(true); setError("");
    try {
      const text = await navigator.clipboard.readText();
      if (alive.current) check(text);
    } catch {
      if (alive.current) { setError("暂时无法读取剪贴板，请在下方输入框长按粘贴，或按 Ctrl / ⌘ + V。"); input.current?.focus(); }
    } finally { if (alive.current) setReading(false); }
  }
  function reset() { run.current++; setResult(null); setRaw(""); setError(""); setDetail({ kind: "idle" }); }

  const now = result ? Date.parse(result.checkedAt) : 0;
  const d = detail.kind === "ok" ? detail.details : null;
  const view = result && d ? refineWithDetails(result, d) : result;
  const outcome = view ? outcomeFor(view, d, now) : null;
  const method = view ? methodFor(view, d) : null;

  type Row = { label: string; value: string; note?: string; icon: typeof Check; known?: boolean };
  const rows: Row[] = [];
  if (view) {
    rows.push({ label: "当前套餐", value: view.planLabel, icon: Check, known: view.planLabel !== "未能识别" });
    if (d?.active && platformLabel(d.purchasePlatform)) rows.push({ label: "订阅渠道", value: platformLabel(d.purchasePlatform)!, icon: MonitorSmartphone, known: true });
    if (d?.billingCurrency) rows.push({ label: "结算币种", value: currencyLabel(d.billingCurrency)!, icon: Coins, known: true });
    if (d?.expiresAt) {
      const n = daysLeft(d.expiresAt, now);
      rows.push({ label: d.active ? "到期" : "上次会员到期", value: beijingDate(d.expiresAt), note: !d.active ? "已结束" : n >= 1 ? `剩 ${n} 天` : "今天到期", icon: CalendarClock });
    }
    if (d?.active) rows.push({ label: "续费", value: d.willRenew === true ? "自动续费已开启" : d.willRenew === false ? "已关闭自动续费" : "未能确认", note: periodLabel(d.billingPeriod) ?? undefined, icon: RefreshCw });
    if (view.name) rows.push({ label: "用户名", value: view.name, icon: AtSign });
    if (view.createdAt) rows.push({ label: "账号创建时间", value: beijingDate(view.createdAt), note: ageLabel(view.createdAt, now), icon: CalendarPlus });
    rows.push({ label: "账号类型", value: view.accountLabel, icon: UserRound, known: view.accountLabel !== "未提供明确类型" });
  }

  return <section className="mx-auto w-full max-w-4xl px-5 pb-14 pt-10 sm:pb-20 sm:pt-16">
    {!result && <div className="mb-8 text-center sm:mb-10">
      <p className="mb-4 font-mono text-[10px] tracking-[0.22em] text-accent">ACCOUNT CHECK</p>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">这个账号，现在能开通吗<span className="text-accent">？</span></h1>
      <p className="mx-auto mt-5 max-w-xl text-sm leading-7 text-muted">贴上 ChatGPT 登录信息，几秒看清订阅、到期和续费情况。<br/>独立检测，无需登录商城或购买订单。</p>
    </div>}

    {!result ? <div className="overflow-hidden rounded-3xl border border-border bg-surface shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-7"><span className="inline-flex items-center gap-2 text-sm font-semibold"><ScanLine size={18} className="text-accent"/>账号检测</span><span className="rounded-full bg-surface-secondary px-3 py-1 text-[11px] text-muted">只读查询 · 不保存</span></div>
      <div className="p-5 sm:p-7">
        <ol className="space-y-4 text-sm leading-7">
          <li className="flex items-start gap-3"><span className="mt-1 grid size-6 shrink-0 place-items-center rounded-full bg-accent/10 font-mono text-xs text-accent">1</span><div>在同一浏览器登录要检测的 ChatGPT 账号。<br/><a href={SESSION_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline">打开 ChatGPT 登录信息页面<ExternalLink size={14}/></a></div></li>
          <li className="flex items-start gap-3"><span className="mt-1 grid size-6 shrink-0 place-items-center rounded-full bg-accent/10 font-mono text-xs text-accent">2</span><span>全选（Ctrl / ⌘ + A）复制整页内容，回到这里粘贴并检测。</span></li>
        </ol>
        <div className="mb-2 mt-6 flex flex-wrap items-center justify-between gap-2"><label htmlFor="account-check-session" className="text-sm font-medium">完整 Session JSON</label><button type="button" onClick={()=>{setRaw("");setError("");input.current?.focus();}} className="rounded px-2 py-1 text-xs text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent">清空内容</button></div>
        <textarea ref={input} id="account-check-session" value={raw} onChange={e=>{setRaw(e.target.value);setError("");}} rows={6} maxLength={49153} spellCheck={false} autoComplete="off" autoCorrect="off" autoCapitalize="off" aria-describedby={error?"account-check-error account-check-privacy":"account-check-privacy"} aria-invalid={Boolean(error)} placeholder="在这里粘贴完整的 Session 内容（包含 user、account、accessToken 等字段）" className="block w-full resize-y rounded-2xl border border-border bg-background p-4 font-mono text-xs leading-6 outline-none focus:border-accent focus:ring-2 focus:ring-accent/15"/>
        {error&&<p id="account-check-error" role="alert" className="mt-3 text-sm leading-6 text-danger">{error}</p>}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row"><Button onPress={()=>check()} isDisabled={!raw.trim()||reading} className="sm:flex-1">检测这个账号<ArrowRight size={16}/></Button><Button variant="secondary" onPress={paste} isDisabled={reading} className="sm:flex-1"><ClipboardPaste size={16}/>{reading?"正在读取…":"从剪贴板粘贴并检测"}</Button></div>
      </div>
    </div> : detail.kind === "loading" ? <div className="flex min-h-[320px] flex-col items-center justify-center gap-4 text-muted" role="status">
      <LoaderCircle size={34} className="animate-spin"/>
      <p className="text-sm">正在向 ChatGPT 查询订阅信息…</p>
    </div> : view && outcome && <div className={styles.result} aria-live="polite">
      <div className={`${styles.reveal} mb-9 text-center sm:mb-12`}>
        <p className="mb-4 text-xs tracking-widest text-muted">本站充值 · {d ? "账号检测结果" : "基础检测结果"}</p>
        <h1 ref={resultHeading} tabIndex={-1} className={`${styles.title} ${outcome.tone === "ready" ? styles.ready : styles.caution}`}>{outcome.title}</h1>
        <p className="mx-auto mt-6 max-w-2xl text-base leading-8 text-muted sm:text-lg">{outcome.description}</p>
      </div>
      <div className="mx-auto max-w-2xl">
        <div className={`${styles.reveal} flex flex-wrap items-center justify-between gap-3 border-b border-border pb-5`} style={{animationDelay:"100ms"}}>
          <div className="flex min-w-0 items-center gap-3"><span className={styles.avatar}>{view.name ? <span className="text-sm font-medium">{[...view.name][0]}</span> : <UserRound size={19} aria-hidden="true"/>}</span><p className="min-w-0 break-all font-mono text-sm sm:text-base">{view.email}</p></div>
          <span className="text-xs text-muted">北京时间 {new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(view.checkedAt))} 查</span>
        </div>
        <dl className="border-b border-border py-3">
          {rows.map(({label,value,note,icon:Icon,known=true},index)=><div key={label} className={`${styles.reveal} ${styles.row}`} style={{animationDelay:`${160+index*55}ms`} as CSSProperties}>
            <dt className="flex items-center gap-3 text-muted"><Icon size={18} className={known?"text-success":"text-muted"} aria-hidden="true"/>{label}</dt>
            <dd className={known?"font-semibold text-foreground":"text-sm text-muted"}>{value}{note&&<span className="ml-2 text-sm font-normal text-muted">{note}</span>}</dd>
          </div>)}
        </dl>
        {method && <div className={`${styles.reveal} ${styles.row} border-b border-border`} style={{animationDelay:`${160+rows.length*55}ms`} as CSSProperties}>
          <dt className="flex items-center gap-3 text-muted"><BadgeCheck size={18} className={method.good?"text-success":"text-warning"} aria-hidden="true"/>开通方式</dt>
          <dd className={`text-base font-semibold sm:text-lg ${method.good ? styles.ready : styles.caution}`}>{method.text}</dd>
        </div>}
        <p className={`${styles.reveal} mt-4 flex items-start gap-2 text-xs leading-6 text-muted`} style={{animationDelay:"580ms"}}>
          {detail.kind === "error" ? <><CircleAlert size={14} className="mt-1 shrink-0 text-warning" aria-hidden="true"/>订阅详情暂时查不到：{detail.message}。以上为根据 Session 的基础判断，不含到期日和续费信息。</>
            : <><CircleHelp size={14} className="mt-1 shrink-0" aria-hidden="true"/>{d ? "订阅信息由 ChatGPT 实时返回，日期按北京时间显示；结算币种不代表账单地址所在国家。" : "仅根据 Session 判断，实际开通以充值通道校验为准。"}</>}
        </p>
        <div className={`${styles.reveal} mt-8 text-center`} style={{animationDelay:"650ms"}}>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button variant="secondary" onPress={reset} className="min-h-12 rounded-full px-7 text-base"><RotateCcw size={16}/>检测另一个号</Button>
            {view.status==="ready"&&<Link href="/#products" className={`${buttonVariants({variant:"primary"})} min-h-12 rounded-full px-7 text-base`}>去选套餐<ArrowRight size={16}/></Link>}
          </div>
          <p className="mx-auto mt-5 max-w-xl text-sm leading-7 text-muted">{outcome.advice}</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">{view.status==="member"&&<Link href="/orders" className="text-sm text-accent underline underline-offset-4">已经购买？查看我的订单</Link>}<CustomerService/></div>
        </div>
      </div>
    </div>}
    <div id="account-check-privacy" className="mx-auto mt-6 max-w-2xl space-y-2 text-xs leading-6 text-muted">
      <p className="flex items-start justify-center gap-2"><LockKeyhole size={14} className="mt-1 shrink-0"/><span>Session 在你的浏览器里解析，只有登录令牌经加密连接发到本站服务器，用来向 ChatGPT 只读查询订阅信息；查完即丢弃，不保存、不记录，也不会改动你的账号。</span></p>
      <p className="flex items-start justify-center gap-2"><ShieldCheck size={14} className="mt-1 shrink-0"/><span>Session 含登录凭证，请勿分享给他人或截图公开。检测结果仅供本站个人订阅充值参考，实际开通以充值通道校验为准。</span></p>
    </div>
  </section>;
}
