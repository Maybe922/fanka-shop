"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import {
  createSpring,
  createMotionLoop,
  criticallyDamp,
  isSettled,
  prefersReducedMotion,
  stepSpring,
  type MotionLoop,
  type Spring,
} from "@/lib/spring";
import styles from "./nav-tabs.module.css";

/**
 * 导航栏的分段链接（designbookmark「Tab Pill」动效的 React 版）。
 *
 * 当前页面下面垫一块小药丸。点另一项时，药丸左右两条边各由一根弹簧拉动：
 * 朝前进方向的那条边又硬又快，后面那条边软、慢半拍，于是药丸先拉长、再把尾巴收回来。
 */
export type NavTab = {
  href: string;
  label: string;
  /** 荧光笔标记，用来突出新功能 */
  mark?: "yellow" | "sky";
  /** 只在中等以上屏幕显示 */
  wideOnly?: boolean;
  /** 也算在这一项里的路径前缀，例如 /order/ 归到「我的订单」 */
  also?: string[];
};

// 弹簧参数 [stiffness, damping]，与原版 tab-pill/tabs.js 完全一致。
const LEAD = [620, 40] as const; // 朝前进方向的边：硬、快
const TRAIL = [170, 19] as const; // 后面的边：软、慢，拉出拉伸感

const MARK = {
  yellow: "bg-yellow-300/60 dark:bg-yellow-400/25",
  sky: "bg-sky-200/80 dark:bg-sky-400/25",
} as const;

// 药丸的两条边放在模块里而不是组件里：前台页面之间切换时导航栏留在布局里不动，
// 但从后台等布局之外的页面回到前台时它会重新挂载；弹簧留在这里，新挂载的导航栏就能接着原来的位置继续滑。
const edge = { a: createSpring(0), b: createSpring(0), shown: false, booted: false };

function tune(s: Spring, [k, c]: readonly [number, number]) {
  s.k = k;
  s.c = c;
  if (prefersReducedMotion()) criticallyDamp(s);
}

function matches(tab: NavTab, path: string) {
  return [tab.href, ...(tab.also ?? [])].some((p) =>
    p.endsWith("/") ? path.startsWith(p) : path === p || path.startsWith(`${p}/`),
  );
}

function isPlainClick(e: MouseEvent) {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

export function NavTabs({ tabs }: { tabs: NavTab[] }) {
  const pathname = usePathname();
  // 点下去立刻把药丸滑过去，不等新页面加载完。
  const [pending, setPending] = useState<{ href: string; from: string } | null>(null);
  const current = tabs.findIndex((t) => matches(t, pathname));
  const picked =
    pending && pending.from === pathname ? tabs.findIndex((t) => t.href === pending.href) : current;

  const trackRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const itemEls = useRef<(HTMLAnchorElement | null)[]>([]);
  const pickedRef = useRef(picked);
  const ctl = useRef<{ loop: MotionLoop; move(i: number, snap: boolean): void } | null>(null);

  useLayoutEffect(() => {
    const { a, b } = edge;
    const render = () => {
      const pill = pillRef.current;
      if (!pill) return;
      pill.style.transform = `translateX(${a.x.toFixed(2)}px)`;
      pill.style.width = `${Math.max(0, b.x - a.x).toFixed(2)}px`;
      pill.style.opacity = edge.shown ? "1" : "0";
    };
    const loop = createMotionLoop({
      frame(dt) {
        stepSpring(a, dt);
        stepSpring(b, dt);
      },
      render,
      idle: () => isSettled(a) && isSettled(b),
    });
    const move = (i: number, snap: boolean) => {
      const el = i >= 0 ? itemEls.current[i] : null;
      if (!el || el.offsetWidth === 0) {
        edge.shown = false;
        render();
        return;
      }
      const left = el.offsetLeft;
      const right = left + el.offsetWidth;
      if (!edge.shown) {
        // 之前没有药丸（比如从首页点进来）：从这一项正中间长出来
        a.x = b.x = (left + right) / 2;
        a.v = b.v = 0;
        tune(a, LEAD);
        tune(b, LEAD);
      } else if (left !== a.t) {
        const forward = left > a.t;
        tune(forward ? b : a, LEAD);
        tune(forward ? a : b, TRAIL);
      }
      a.t = left;
      b.t = right;
      edge.shown = true;
      if (snap) {
        a.x = left;
        b.x = right;
        a.v = b.v = 0;
      }
      render();
      loop.wake();
    };
    ctl.current = { loop, move };
    trackRef.current?.setAttribute("data-ready", "");

    // 字体加载完、窗口变宽变窄时各项宽度会变，药丸直接对齐到新位置。
    let lastWidth = -1;
    const ro = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width;
      if (lastWidth >= 0 && w !== lastWidth) move(pickedRef.current, true);
      lastWidth = w;
    });
    if (trackRef.current) ro.observe(trackRef.current);

    return () => {
      ro.disconnect();
      loop.stop();
      ctl.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    pickedRef.current = picked;
    const c = ctl.current;
    if (!c) return;
    const firstLoad = !edge.booted; // 整页刷新时直接到位，不播动画
    edge.booted = true;
    c.move(picked, firstLoad);
  }, [picked]);

  return (
    <div ref={trackRef} className={styles.track}>
      <span ref={pillRef} className={styles.pill} aria-hidden="true" />
      {tabs.map((t, i) => (
        <Link
          key={t.href}
          href={t.href}
          ref={(el) => {
            itemEls.current[i] = el;
          }}
          className={styles.tab}
          data-wide-only={t.wideOnly || undefined}
          data-selected={i === picked || undefined}
          aria-current={i === current ? "page" : undefined}
          onClick={(e) => {
            if (!isPlainClick(e) || t.href === pathname) return;
            setPending({ href: t.href, from: pathname });
          }}
        >
          {t.mark ? (
            <span className="relative isolate px-0.5 font-bold text-foreground">
              <span
                aria-hidden="true"
                className={`absolute -inset-x-1 bottom-0 -z-10 h-3 -rotate-3 rounded-sm ${MARK[t.mark]}`}
              />
              {t.label}
            </span>
          ) : (
            t.label
          )}
        </Link>
      ))}
    </div>
  );
}
