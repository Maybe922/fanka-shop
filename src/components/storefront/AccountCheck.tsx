"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Button, buttonVariants } from "@heroui/react";
import { ArrowRight, Check, CircleHelp, ClipboardPaste, ExternalLink, LockKeyhole, RotateCcw, ScanLine, ShieldCheck, UserRound } from "lucide-react";
import { inspectAccountSession, type AccountCheckResult, type AccountCheckStatus } from "@/lib/account-check";
import { CustomerService } from "@/components/CustomerService";

import styles from "./AccountCheck.module.css";

const SESSION_URL = "https://chatgpt.com/api/auth/session";
const outcomes: Record<AccountCheckStatus, { title: string; description: string; advice: string }> = {
  ready: { title: "基础检测通过", description: "这份登录信息显示为个人账号，未发现仍然有效的付费订阅。", advice: "可以继续了解本站充值商品。检测仅基于你粘贴的信息，登录凭证是否有效、实际能否开通，仍以充值通道的最终校验为准。" },
  member: { title: "暂时开不了", description: "这份登录信息显示已有付费会员，本站暂不自动续费或覆盖现有会员。", advice: "等 ChatGPT 实际恢复为免费版后，重新复制最新 Session 再检测。已经付款的客户可到原订单继续充值，无需重新下单；订阅状态有疑问时请联系客服。" },
  workspace: { title: "请先切换个人账号", description: "这份登录信息带有团队、企业或组织标记，不适用于本站个人订阅充值。", advice: "请在 ChatGPT 中切换到要充值的个人账号或个人工作区，再打开 Session 页面，复制最新内容重新检测。" },
  expired: { title: "请更新登录信息", description: "这份 Session 标注的登录有效期已过，无法用它判断当前账号是否适合充值。", advice: "重新登录目标 ChatGPT 账号，打开登录信息页面并复制最新内容。这里的登录有效期不代表会员到期时间。" },
  unknown: { title: "暂时无法判断", description: "这份登录信息缺少明确的套餐或账号类型，或者字段信息不完整。", advice: "请重新复制最新 Session 再试。仍无法判断时，请在 ChatGPT 中查看套餐并联系客服确认后再购买。" },
};

export function AccountCheck() {
  const [raw, setRaw] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<AccountCheckResult | null>(null);
  const [reading, setReading] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const clear = () => { setRaw(""); setResult(null); setError(""); };
    window.addEventListener("pagehide", clear);
    return () => { alive.current = false; window.removeEventListener("pagehide", clear); };
  }, []);
  useEffect(() => {
    if (result) {
      resultHeading.current?.focus({ preventScroll: true });
      resultHeading.current?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [result]);

  function check(value = raw) {
    try { setResult(inspectAccountSession(value)); setRaw(""); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "暂时无法读取，请重新复制登录信息。"); }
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
  function reset() { setResult(null); setRaw(""); setError(""); }
  const outcome = result ? outcomes[result.status] : null;
  const ready = result?.status === "ready";

  return <section className="mx-auto w-full max-w-4xl px-5 pb-14 pt-10 sm:pb-20 sm:pt-16">
    {!result && <div className="mb-8 text-center sm:mb-10">
      <p className="mb-4 font-mono text-[10px] tracking-[0.22em] text-accent">ACCOUNT CHECK</p>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">这个账号，现在适合充值吗<span className="text-accent">？</span></h1>
      <p className="mx-auto mt-5 max-w-xl text-sm leading-7 text-muted">粘贴 ChatGPT 登录信息，先了解套餐与账号类型。<br/>独立检测，无需登录商城或购买订单。</p>
    </div>}

    {!result ? <div className="overflow-hidden rounded-3xl border border-border bg-surface shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-7"><span className="inline-flex items-center gap-2 text-sm font-semibold"><ScanLine size={18} className="text-accent"/>账号基础检测</span><span className="rounded-full bg-surface-secondary px-3 py-1 text-[11px] text-muted">仅在本机读取</span></div>
      <div className="p-5 sm:p-7">
        <ol className="space-y-4 text-sm leading-7">
          <li className="flex items-start gap-3"><span className="mt-1 grid size-6 shrink-0 place-items-center rounded-full bg-accent/10 font-mono text-xs text-accent">1</span><div>在同一浏览器登录要检测的 ChatGPT 账号。<br/><a href={SESSION_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline">打开 ChatGPT 登录信息页面<ExternalLink size={14}/></a></div></li>
          <li className="flex items-start gap-3"><span className="mt-1 grid size-6 shrink-0 place-items-center rounded-full bg-accent/10 font-mono text-xs text-accent">2</span><span>复制页面的全部内容，回到这里粘贴并检测。</span></li>
        </ol>
        <div className="mb-2 mt-6 flex flex-wrap items-center justify-between gap-2"><label htmlFor="account-check-session" className="text-sm font-medium">完整 Session JSON</label><button type="button" onClick={()=>{setRaw("");setError("");input.current?.focus();}} className="rounded px-2 py-1 text-xs text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent">清空内容</button></div>
        <textarea ref={input} id="account-check-session" value={raw} onChange={e=>{setRaw(e.target.value);setError("");}} rows={6} maxLength={49153} spellCheck={false} autoComplete="off" autoCorrect="off" autoCapitalize="off" aria-describedby={error?"account-check-error account-check-privacy":"account-check-privacy"} aria-invalid={Boolean(error)} placeholder="在这里粘贴完整的 Session 内容（包含 user、account、accessToken 等字段）" className="block w-full resize-y rounded-2xl border border-border bg-background p-4 font-mono text-xs leading-6 outline-none focus:border-accent focus:ring-2 focus:ring-accent/15"/>
        {error&&<p id="account-check-error" role="alert" className="mt-3 text-sm leading-6 text-danger">{error}</p>}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row"><Button onPress={()=>check()} isDisabled={!raw.trim()||reading} className="sm:flex-1">检测这个账号<ArrowRight size={16}/></Button><Button variant="secondary" onPress={paste} isDisabled={reading} className="sm:flex-1"><ClipboardPaste size={16}/>{reading?"正在读取…":"从剪贴板粘贴并检测"}</Button></div>
      </div>
    </div> : <div className={styles.result} aria-live="polite">
      <div className={`${styles.reveal} mb-9 text-center sm:mb-12`}>
        <p className="mb-4 text-xs tracking-widest text-muted">本站充值 · 基础检测结果</p>
        <h1 ref={resultHeading} tabIndex={-1} className={`${styles.title} ${ready ? styles.ready : styles.caution}`}>{outcome?.title}</h1>
        <p className="mx-auto mt-6 max-w-2xl text-base leading-8 text-muted sm:text-lg">{outcome?.description}</p>
        <p className="mx-auto mt-1 max-w-2xl text-sm leading-7 text-muted">{result.status === "member" ? "等账号恢复免费版后再检测，或换一个免费个人账号。" : "仅根据当前 Session 判断，实际开通以充值通道校验为准。"}</p>
      </div>
      <div className="mx-auto max-w-2xl">
        <div className={`${styles.reveal} flex flex-wrap items-center justify-between gap-3 border-b border-border pb-5`} style={{animationDelay:"100ms"}}>
          <div className="flex min-w-0 items-center gap-3"><span className={styles.avatar}><UserRound size={19} aria-hidden="true"/></span><p className="min-w-0 break-all font-mono text-sm sm:text-base">{result.email}</p></div>
          <span className="text-xs text-muted">北京时间 {new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(result.checkedAt))} 查</span>
        </div>
        <dl className="border-b border-border py-3">
          {[
            {label:"当前套餐",value:result.planLabel,icon:Check,known:result.planLabel!=="未能识别"},
            {label:"账号类型",value:result.accountLabel,icon:UserRound,known:result.accountLabel!=="未提供明确类型"},
          ].map(({label,value,icon:Icon,known},index)=><div key={label} className={`${styles.reveal} ${styles.row}`} style={{animationDelay:`${180+index*65}ms`} as CSSProperties}>
            <dt className="flex items-center gap-3 text-muted"><Icon size={18} className={known?"text-success":"text-muted"} aria-hidden="true"/>{label}</dt>
            <dd className={known?"font-semibold text-foreground":"text-sm text-muted"}>{value}</dd>
          </div>)}
        </dl>
        <p className={`${styles.reveal} mt-4 flex items-start gap-2 text-xs leading-6 text-muted`} style={{animationDelay:"580ms"}}><CircleHelp size={14} className="mt-1 shrink-0" aria-hidden="true"/>基础检测仅识别套餐和账号类型，不含会员到期日。</p>
        <div className={`${styles.reveal} mt-8 text-center`} style={{animationDelay:"650ms"}}>
          <Button variant="secondary" onPress={reset} className="min-h-12 rounded-full border border-border bg-transparent px-7 text-base"><RotateCcw size={16}/>检测另一个号</Button>
          <p className="mx-auto mt-5 max-w-xl text-sm leading-7 text-muted">{outcome?.advice}</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">{ready&&<Link href="/#products" className={`${buttonVariants({variant:"primary"})} rounded-full text-sm`}>查看充值商品<ArrowRight size={15}/></Link>}{result.status==="member"&&<Link href="/orders" className="text-sm text-accent underline underline-offset-4">已经购买？查看我的订单</Link>}<CustomerService/></div>
        </div>
      </div>
    </div>}
    <div id="account-check-privacy" className="mx-auto mt-6 max-w-2xl space-y-2 text-xs leading-6 text-muted">
      <p className="flex items-start justify-center gap-2"><LockKeyhole size={14} className="mt-1 shrink-0"/><span>Session 只在当前浏览器内解析，不上传、不保存。检测完成后清空原文。</span></p>
      <p className="flex items-start justify-center gap-2"><ShieldCheck size={14} className="mt-1 shrink-0"/><span>仅适用于本站 ChatGPT 个人订阅充值的基础判断；不查询实时到期日、账单地区或升级资格。Session 含登录凭证，请勿分享给他人。</span></p>
    </div>
  </section>;
}
