"use client";

import { useId, useState } from "react";
import type { AnalyticsStats } from "@/lib/analytics-policy";

export function DailyChart({ daily, field, label }: {
  daily: AnalyticsStats["daily"];
  field: "visitors" | "registrations";
  label: string;
}) {
  const tooltipId = useId();
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const activeIndex = daily.findIndex(d => d.day === (hovered ?? focused));
  const active = daily[activeIndex];
  const peak = Math.max(0, ...daily.map(d => d[field]));
  const max = Math.max(2, Math.ceil(peak / 2) * 2);
  const color = field === "visitors" ? "var(--foreground)" : "var(--accent)";
  const slot = 440 / Math.max(1, daily.length);
  // Seven days show every date; longer ranges keep evenly spaced labels and both endpoints.
  const ticks = new Set(Array.from({ length: Math.min(7, daily.length) }, (_, i) =>
    Math.round(i * (daily.length - 1) / Math.max(1, Math.min(7, daily.length) - 1))));

  return <section aria-label={label} className="min-w-0 rounded-2xl border border-border bg-surface p-5">
    <div className="mb-3 flex items-center justify-between gap-3">
      <h3 className="text-sm font-semibold">{label}</h3>
      <span className="text-xs text-muted">每日人数 · 最高 {peak.toLocaleString("zh-CN")}</span>
    </div>
    <div className="relative" onMouseLeave={() => setHovered(null)}>
      {active && <div id={tooltipId} role="tooltip" className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded-xl border border-border bg-surface px-3 py-2 text-xs shadow-lg"
        style={{ left: `${Math.max(25, Math.min(75, (34 + (activeIndex + 0.5) * slot) / 480 * 100))}%` }}>
        <p className="font-semibold">{active.day} <span className="font-normal text-muted">北京时间</span></p>
        <p className="mt-1" style={{ color }}>{field === "visitors" ? "访客" : "新增注册"}：<strong>{active[field].toLocaleString("zh-CN")}</strong> 人</p>
      </div>}
      <svg viewBox="0 0 480 190" className="block w-full" role="group" aria-label={`${label}趋势，悬停、点击或键盘聚焦查看每日数据`}>
        {[0, 0.5, 1].map(v => <g key={v} aria-hidden="true">
          <line x1="30" x2="478" y1={145-v*110} y2={145-v*110} stroke="var(--border)" strokeDasharray="3 5"/>
          <text x="23" y={149-v*110} textAnchor="end" fontSize="11" fill="var(--muted)">{Math.round(max*v)}</text>
        </g>)}
        {daily.map((d, i) => {
          const height = d[field] / max * 110;
          const x = 34 + i * slot;
          const selected = i === activeIndex;
          return <g key={d.day} role="button" tabIndex={0}
            aria-label={`${d.day}，${label} ${d[field]} 人`}
            aria-describedby={selected ? tooltipId : undefined}
            className="cursor-pointer outline-none"
            onMouseEnter={() => setHovered(d.day)}
            onFocus={() => { setHovered(null); setFocused(d.day); }} onBlur={() => setFocused(null)}
            onClick={() => setFocused(d.day)}
            onKeyDown={e => {
              if (e.key === "Escape") { setFocused(null); setHovered(null); }
              if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFocused(d.day); }
              if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
                e.preventDefault();
                const buttons = e.currentTarget.parentElement?.querySelectorAll<SVGGElement>('[role="button"]');
                const next = e.key === "Home" ? 0 : e.key === "End" ? daily.length - 1 : Math.max(0, Math.min(daily.length - 1, i + (e.key === "ArrowRight" ? 1 : -1)));
                buttons?.[next]?.focus();
              }
            }}>
            {/* Full-height hit area also makes zero-count days discoverable. */}
            <rect x={x} y="30" width={slot} height="120" rx="3" fill={selected ? color : "transparent"} opacity={selected ? 0.07 : 1}/>
            <rect x={x+slot*0.18} y={145-height} width={Math.max(1,slot*0.64)} height={height || 2} rx={Math.min(4,slot*0.2)} fill={color} opacity={selected ? 1 : height ? 0.8 : 0.2} pointerEvents="none"/>
            {selected && <line x1={x+slot/2} x2={x+slot/2} y1="30" y2="148" stroke={color} opacity="0.35" strokeDasharray="3 3" pointerEvents="none"/>}
          </g>;
        })}
        {[...ticks].map(i => <text key={daily[i].day} x={Math.max(50, Math.min(458, 34+(i+0.5)*slot))} y="173" textAnchor="middle" fontSize="11" fill="var(--muted)" aria-hidden="true">{daily[i].day.slice(5).replace("-", "/")}</text>)}
      </svg>
    </div>
    <p className="text-center text-xs text-muted">{daily.every(d => d[field] === 0) ? "该区间数据均为 0 · " : ""}悬停或点击查看日期与人数</p>
  </section>;
}
