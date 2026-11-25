"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Plus, Search, X } from "lucide-react";
import { helpSections, popularQuestions } from "@/components/storefront/help-content";

const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, "");

// 搜索、问题展开、目录高亮都在这里；内容本身在 help-content.ts。
export function HelpCenter({ flow }: { flow?: React.ReactNode }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [active, setActive] = useState(helpSections[0].id);
  const searchRef = useRef<HTMLInputElement>(null);

  const sections = useMemo(() => {
    const q = normalize(query);
    if (!q) return helpSections;
    return helpSections
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => normalize(item.question + item.answer.join("")).includes(q)),
      }))
      .filter((section) => section.items.length > 0);
  }, [query]);

  const reveal = useCallback((id: string) => {
    setQuery("");
    setOpen((prev) => new Set(prev).add(id));
    // 等清空搜索后的列表渲染出来再滚动。
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, []);

  // /help#问题id：打开对应问题（兼容站外已分享的链接）。
  useEffect(() => {
    const fromHash = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (helpSections.some((s) => s.items.some((item) => item.id === id))) reveal(id);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, [reveal]);

  // 按「/」聚焦搜索框（正在输入时不拦截）。
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 目录高亮：最后一个顶部已滚过导航栏下方阅读线的分组；滚到底时选最后一组。
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const els = sections.map((s) => document.getElementById(s.id)).filter((el): el is HTMLElement => Boolean(el));
      if (els.length === 0) return;
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const readingLine = Math.max(220, window.innerHeight * 0.35);
      let current = els[0].id;
      for (const el of els) if (el.getBoundingClientRect().top <= readingLine) current = el.id;
      setActive(atBottom ? els[els.length - 1].id : current);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [sections]);

  const toggle = (id: string, isOpen: boolean) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (isOpen) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <>
      <div className="mt-8">
        <label className="group relative flex h-12 items-center rounded-full border border-[var(--field-border)] bg-[var(--field-background)] shadow-[var(--field-shadow)] transition-[border-color,box-shadow] focus-within:border-foreground/30 focus-within:shadow-[0_0_0_3px_color-mix(in_oklab,var(--focus)_24%,transparent)]">
          <Search size={17} className="pointer-events-none absolute left-4 text-muted" aria-hidden="true" />
          <span className="sr-only">搜索帮助内容</span>
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索：充值、订单、验证码"
            className="h-full w-full rounded-full bg-transparent pl-11 pr-12 text-base outline-none placeholder:text-muted sm:text-sm [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button type="button" onClick={() => setQuery("")} aria-label="清空搜索" className="absolute right-3 flex size-7 items-center justify-center rounded-full text-muted hover:bg-default hover:text-foreground">
              <X size={15} aria-hidden="true" />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute right-3 hidden h-6 min-w-6 items-center justify-center rounded-md border border-border bg-default px-1.5 font-mono text-xs text-muted sm:flex">/</kbd>
          )}
        </label>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span className="text-muted">大家常问</span>
          {popularQuestions.map((q) => (
            <a key={q.id} href={`#${q.id}`} onClick={(e) => { e.preventDefault(); history.replaceState(null, "", `#${q.id}`); reveal(q.id); }} className="text-foreground underline-offset-4 hover:underline">
              {q.label}
            </a>
          ))}
        </div>
      </div>

      {flow && <div className="mt-10">{flow}</div>}

      <div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,1fr)_9rem]">
        <div>
          {sections.length === 0 && (
            <div className="border-y border-border py-12 text-center">
              <p className="text-sm font-medium">没有找到「{query}」相关的问题</p>
              <p className="mt-2 text-sm text-muted">换个关键词试试，或者直接联系客服。</p>
            </div>
          )}
          {sections.map((section) => {
            const number = String(helpSections.findIndex((s) => s.id === section.id) + 1).padStart(2, "0");
            return (
              <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="relative mb-14 scroll-mt-28 last:mb-0">
                <div className="mb-2 flex items-baseline gap-4">
                  <span className="font-mono text-sm text-muted lg:absolute lg:-left-16 lg:top-1 lg:text-lg" aria-hidden="true">{number}</span>
                  <h2 id={`${section.id}-title`} className="text-xl font-semibold tracking-tight">{section.title}</h2>
                </div>
                <div className="border-t border-border">
                  {section.items.map((item) => (
                    <details
                      key={item.id}
                      id={item.id}
                      open={open.has(item.id)}
                      onToggle={(e) => toggle(item.id, e.currentTarget.open)}
                      className="group scroll-mt-28 border-b border-border"
                    >
                      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[15px] font-medium outline-none transition-colors hover:text-foreground/80 focus-visible:text-accent [&::-webkit-details-marker]:hidden">
                        {item.question}
                        <Plus size={17} strokeWidth={1.6} className="shrink-0 text-muted transition-transform duration-200 group-open:rotate-45 motion-reduce:transition-none" aria-hidden="true" />
                      </summary>
                      <div className="max-w-2xl space-y-3 pb-6 pr-8 text-sm leading-7 text-muted">
                        {item.answer.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                        {item.links && (
                          <p className="flex flex-wrap gap-4 pt-1">
                            {item.links.map((link) => (
                              <Link key={link.href} href={link.href} className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
                                {link.label}<ArrowUpRight size={14} aria-hidden="true" />
                              </Link>
                            ))}
                          </p>
                        )}
                      </div>
                    </details>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        <nav aria-label="帮助目录" className="hidden lg:block">
          <div className="sticky top-28">
            <p className="mb-3 text-xs text-muted">目录</p>
            <ul className="border-l border-border text-sm">
              {helpSections.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    aria-current={active === section.id ? "true" : undefined}
                    className={`-ml-px block border-l py-1.5 pl-4 transition-colors ${active === section.id ? "border-foreground font-medium text-foreground" : "border-transparent text-muted hover:text-foreground"}`}
                  >
                    {section.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>
      </div>
    </>
  );
}
