"use client";

import { useEffect, useState } from "react";
import { DailyChart } from "./DailyChart";
import { ANALYTICS_PAGES, analyticsDay, shiftAnalyticsDay, validAnalyticsRange, type AnalyticsStats } from "@/lib/analytics-policy";

const presets = [{ label: "今天", days: 1 }, { label: "昨天", days: 0 }, { label: "近 7 天", days: 7 }, { label: "近 30 天", days: 30 }, { label: "近 90 天", days: 90 }];
const number = (n: number) => n.toLocaleString("zh-CN");
const formatTime = (date: string) => new Date(date).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

function MetricIcon({ kind }: { kind: "visitors" | "orders" | "users" }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    {kind === "orders" ? <><path d="M6 7h12l1 13H5L6 7Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></> : <><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m3 9v-2a6 6 0 0 0-2-4"/>{kind === "users" && <path d="M20 4v4m-2-2h4"/>}</>}
  </svg>;
}
export function TrafficOverview() {
  const today = analyticsDay();
  const [range, setRange] = useState(() => ({ start: today, end: today }));
  const [preset, setPreset] = useState("今天");
  const [custom, setCustom] = useState(false);
  const [draft, setDraft] = useState(range);
  const [data, setData] = useState<AnalyticsStats | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/admin/analytics?${new URLSearchParams(range)}`, { signal: controller.signal, cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "统计加载失败");
        if (!controller.signal.aborted) { setData(result); setError(""); }
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "统计加载失败，请重试");
      } finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [range, revision]);
  function selectRange(start: string, end: string, label: string) {
    setLoading(true); setError(""); setRange({ start, end }); setPreset(label);
  }
  const metrics = data ? [
    { kind: "visitors" as const, label: "访客数", value: data.visitors, note: "所选时间内 · 按浏览器去重" },
    { kind: "orders" as const, label: "下单数", value: data.orderCount, note: "所选时间内创建 · 含未付款、已取消" },
    { kind: "users" as const, label: "注册数", value: data.registrations, note: "所选时间内首次验证邮箱 · 不含管理员" },
  ] : [];
  return <section aria-labelledby="traffic-title" className="space-y-5" id="traffic">
    <div className="flex flex-wrap items-start justify-between gap-5">
      <div><div className="mb-2 flex items-center gap-2.5"><span className="h-2 w-2 rounded-full bg-accent"/><h2 id="traffic-title" className="text-xl font-semibold tracking-tight">访问与注册统计</h2></div><p className="text-sm leading-6 text-muted">看看有多少人来访，又有多少人成为新用户。</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface p-1">
          {presets.map(p => <button key={p.label} type="button" aria-pressed={preset === p.label} onClick={() => { setCustom(false); selectRange(shiftAnalyticsDay(today, p.days === 0 ? -1 : 1-p.days), p.days === 0 ? shiftAnalyticsDay(today, -1) : today, p.label); }} className={`rounded-lg px-3 py-2 text-xs transition-colors ${preset === p.label ? "bg-foreground text-background" : "text-muted hover:bg-default"}`}>{p.label}</button>)}
          <button type="button" aria-expanded={custom} onClick={() => { setDraft(range); setCustom(!custom); }} className={`rounded-lg px-3 py-2 text-xs ${preset === "自定义" ? "bg-foreground text-background" : "text-muted hover:bg-default"}`}>自定义</button>
        </div>
        <button type="button" disabled={loading} onClick={() => { setLoading(true); setError(""); setRevision(v => v+1); }} className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2.5 text-xs font-medium disabled:opacity-50"><span aria-hidden="true" className={loading ? "animate-spin" : ""}>↻</span>{loading ? "加载中" : "刷新"}</button>
      </div>
    </div>
    {custom && <form className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-4 text-sm" onSubmit={e => { e.preventDefault(); if (!validAnalyticsRange(draft.start, draft.end)) { setError("请选择最近 90 天内的有效日期区间"); return; } selectRange(draft.start,draft.end,"自定义"); }}>
      <label className="space-y-1"><span className="block text-xs text-muted">开始日期</span><input aria-label="统计开始日期" type="date" required min={shiftAnalyticsDay(today,-89)} max={today} value={draft.start} onChange={e => setDraft({ ...draft, start: e.target.value })} className="rounded-lg border border-border bg-background p-2"/></label>
      <label className="space-y-1"><span className="block text-xs text-muted">结束日期</span><input aria-label="统计结束日期" type="date" required min={draft.start} max={today} value={draft.end} onChange={e => setDraft({ ...draft, end: e.target.value })} className="rounded-lg border border-border bg-background p-2"/></label>
      <button type="submit" className="rounded-lg bg-foreground px-4 py-2.5 text-background">应用日期</button><span className="pb-2 text-xs text-muted">北京时间 · 最多近 90 天</span>
    </form>}
    {error && <p role="alert" className="rounded-xl border border-warning/30 bg-warning/5 p-4 text-sm text-warning">{error}。{data ? "下方保留上一次成功加载的结果。" : "未将加载失败显示为零。"}</p>}
    {!data ? loading ? <div role="status" className="grid grid-cols-1 gap-3 sm:grid-cols-3">{[0,1,2].map(i => <div key={i} className="h-36 animate-pulse rounded-2xl border border-border bg-default/50"/>)}<span className="sr-only">正在加载统计</span></div> : null : <div aria-busy={loading} className={`space-y-4 ${loading ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap justify-between gap-2 text-xs text-muted"><span>{data.start} — {data.end} · 北京时间</span><span>更新于 {formatTime(data.generatedAt)}</span></div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{metrics.map(m => <div key={m.kind} className={`rounded-2xl border p-5 ${m.kind === "users" ? "border-accent/30 bg-accent/5" : "border-border bg-surface"}`}><div className={`flex items-center gap-2 text-sm ${m.kind === "users" ? "text-accent" : "text-muted"}`}><MetricIcon kind={m.kind}/>{m.label}</div><p className="my-3 font-mono text-3xl font-semibold tracking-tight">{number(m.value)}</p><p className="text-xs leading-5 text-muted">{m.note}</p></div>)}</div>
      <div className="grid gap-4 md:grid-cols-2"><DailyChart daily={data.daily} field="visitors" label="每日访客"/><DailyChart daily={data.daily} field="registrations" label="每日注册"/></div>
      <div className="rounded-2xl border border-border bg-surface p-5"><div className="mb-5 flex items-center justify-between"><h3 className="text-sm font-semibold">大家在看什么</h3><span className="text-xs text-muted">浏览量 / 访客数</span></div>
        {data.pages.length === 0 ? <p className="py-4 text-center text-sm text-muted">暂无访问记录，首位访客到来后会显示在这里。</p> : <div className="space-y-3">{data.pages.map(p => <div key={p.page} className="grid grid-cols-[5rem_1fr_5rem] items-center gap-3 text-xs"><span className="text-muted">{ANALYTICS_PAGES[p.page]}</span><div className="h-5 overflow-hidden rounded bg-default"><div className="h-full rounded bg-foreground/75" style={{ width: `${p.views/Math.max(...data.pages.map(x => x.views))*100}%` }}/></div><span className="text-right font-mono">{number(p.views)} / {number(p.visitors)}</span></div>)}</div>}
      </div>
      <details className="rounded-2xl border border-border bg-surface p-5"><summary className="cursor-pointer text-sm font-medium">每日数据明细</summary><div className="mt-4 max-h-80 overflow-auto"><table className="w-full text-left text-sm"><caption className="sr-only">每日访客、浏览量与首次验证邮箱的账号数量</caption><thead className="sticky top-0 bg-surface text-xs text-muted"><tr>{["日期","访客","浏览量","新增注册"].map(h => <th key={h} className="pb-3 pr-2 font-medium">{h}</th>)}</tr></thead><tbody>{data.daily.map(d => <tr key={d.day} className="border-t border-border"><td className="py-2 font-mono text-xs">{d.day}</td><td>{number(d.visitors)}</td><td>{number(d.views)}</td><td>{number(d.registrations)}</td></tr>)}</tbody></table></div></details>
      <p className="text-xs leading-6 text-muted">访客自 {formatTime(data.startedAt)} 开始采集，之前的访问无法补算。使用 90 天匿名浏览器标识；更换浏览器或清除 Cookie 会计为新访客。已过滤常见爬虫与浏览器自动化，登录管理员的访问不计入。不保存 IP、邮箱和完整网址。注册按首次完成邮箱验证统计，不含管理员；访客数、下单数和注册数均按所选日期区间统计，日期以北京时间为准。下单数按订单创建时间计数，包含未付款、已付款、已过期和已取消订单。</p>
    </div>}
  </section>;
}
