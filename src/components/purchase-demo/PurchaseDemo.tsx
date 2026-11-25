"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button, Modal } from "@heroui/react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { DEMO_IMAGES, DemoStage } from "./DemoStage";
import {
  CHAPTER_RANGES,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  TOTAL_SECONDS,
  captionAt,
  formatClock,
  shotAt,
  type CursorPoint,
} from "./demo-timeline";

const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/** 「看看怎么买」：打开后自动播放的购买流程演示（网页动画，不是视频文件）。 */
export function PurchaseDemo({ label = "看看怎么买" }: { label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Modal isOpen={open} onOpenChange={setOpen}>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`${label}（购买流程演示，${formatClock(TOTAL_SECONDS)}）`}
        className="h-8 gap-2 rounded-full border border-accent/25 bg-accent/[0.07] pl-1 pr-3 text-[13px] text-accent hover:bg-accent/[0.12]"
      >
        <span className="flex size-6 items-center justify-center rounded-full bg-accent text-accent-foreground"><Play size={11} fill="currentColor" /></span>
        <span className="font-medium">{label}</span>
        <span className="font-mono text-xs opacity-70">{formatClock(TOTAL_SECONDS)}</span>
      </Button>
      <Modal.Backdrop className="bg-black/75 backdrop-blur-sm">
        <Modal.Container size="full" placement="center" className="!h-auto !w-full !max-w-none !bg-transparent !p-3 sm:!p-6">
          <Modal.Dialog className="!rounded-none !bg-transparent !shadow-none">
            <Modal.Heading className="sr-only">购买流程演示</Modal.Heading>
            <Modal.CloseTrigger aria-label="关闭演示" className="fixed right-4 top-4 z-10 !bg-white/15 !text-white hover:!bg-white/25" />
            {open && <Player />}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

function Player() {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [scale, setScale] = useState(1);
  const timeRef = useRef(0);
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const rippleRef = useRef<HTMLSpanElement>(null);
  const lastCursor = useRef({ x: STAGE_WIDTH * 0.7, y: STAGE_HEIGHT * 0.75 });
  const reducedMotion = useRef(false);

  const { shot, local } = shotAt(time);
  const ended = time >= TOTAL_SECONDS;
  const chapter = shot.chapter;

  const seek = useCallback((t: number) => {
    const next = Math.min(Math.max(t, 0), TOTAL_SECONDS);
    timeRef.current = next;
    setTime(next);
  }, []);

  // 播放循环：只推进时间，画面由时间决定。
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let raf = requestAnimationFrame(function tick(now) {
      const next = Math.min(TOTAL_SECONDS, timeRef.current + Math.min(0.1, (now - last) / 1000));
      last = now;
      timeRef.current = next;
      setTime(next);
      if (next >= TOTAL_SECONDS) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  // 预加载商品图；演示期间隐藏右下角客服浮标，避免挡住播放条。
  useEffect(() => {
    DEMO_IMAGES.forEach((src) => { const img = new Image(); img.src = src; });
    document.documentElement.dataset.demoOpen = "";
    return () => { delete document.documentElement.dataset.demoOpen; };
  }, []);

  // 切到别的标签页时暂停；减少动态效果时鼠标直接跳到落点。
  useEffect(() => {
    reducedMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const onHidden = () => { if (document.hidden) setPlaying(false); };
    document.addEventListener("visibilitychange", onHidden);
    return () => document.removeEventListener("visibilitychange", onHidden);
  }, []);

  // 舞台按设计尺寸渲染，再整体缩放到可用宽度（同时不超过视口高度）。
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const fit = () => {
      const maxH = window.innerHeight - 190;
      setScale(Math.min(1.15, el.clientWidth / STAGE_WIDTH, maxH / STAGE_HEIGHT));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    window.addEventListener("resize", fit);
    return () => { ro.disconnect(); window.removeEventListener("resize", fit); };
  }, []);

  // 鼠标：在本帧 DOM 上量出目标位置，按关键帧缓动插值。
  useLayoutEffect(() => {
    const cursor = cursorRef.current, stage = stageRef.current, ripple = rippleRef.current;
    if (!cursor || !stage || !ripple) return;
    const keys = shot.cursor;
    if (keys.length === 0) { cursor.style.opacity = "0"; ripple.style.opacity = "0"; return; }
    const stageBox = stage.getBoundingClientRect();
    const resolve = (p: CursorPoint) => {
      if ("x" in p) return p;
      const el = stage.querySelector(`[data-demo-target="${p.target}"]`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: (r.left + r.width / 2 - stageBox.left) / scale, y: (r.top + r.height * 0.6 - stageBox.top) / scale };
    };
    let i = 0;
    while (i < keys.length - 1 && local >= keys[i + 1].t) i++;
    const from = resolve(keys[i].at) ?? lastCursor.current;
    const nextKey = keys[i + 1];
    let pos = from;
    if (nextKey && local > keys[i].t) {
      const to = resolve(nextKey.at) ?? from;
      const k = reducedMotion.current ? 0 : easeInOut((local - keys[i].t) / (nextKey.t - keys[i].t));
      pos = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
    }
    lastCursor.current = pos;
    const click = keys.find((key) => key.click && local >= key.t && local < key.t + 0.45);
    const pressDepth = click && local < click.t + 0.15 ? 0.88 : 1;
    cursor.style.opacity = "1";
    cursor.style.transform = `translate(${pos.x}px, ${pos.y}px) scale(${pressDepth})`;
    if (click) {
      const p = (local - click.t) / 0.45;
      ripple.style.opacity = String(0.5 * (1 - p));
      ripple.style.transform = `translate(${pos.x}px, ${pos.y}px) translate(-50%, -50%) scale(${0.4 + p * 1.2})`;
    } else ripple.style.opacity = "0";
  }, [shot, local, scale]);

  const toggle = () => {
    if (ended) { seek(0); setPlaying(true); return; }
    setPlaying((p) => !p);
  };
  const jumpChapter = (index: number) => { seek(CHAPTER_RANGES[index].start); setPlaying(true); };

  // 键盘：空格 / K 暂停，← → 切章节（焦点在按钮上时空格交给按钮本身）。
  const keyState = useRef({ toggle, jumpChapter, chapter, local });
  keyState.current = { toggle, jumpChapter, chapter, local };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = keyState.current;
      const onButton = (e.target as HTMLElement | null)?.closest("button");
      if ((e.key === " " && !onButton) || e.key === "k") { e.preventDefault(); s.toggle(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); if (s.chapter < CHAPTER_RANGES.length - 1) s.jumpChapter(s.chapter + 1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); s.jumpChapter(s.local < 1 && s.chapter > 0 ? s.chapter - 1 : s.chapter); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col items-center">
      <div ref={frameRef} className="w-full" style={{ height: STAGE_HEIGHT * scale }}>
        <div className="relative mx-auto overflow-hidden rounded-2xl shadow-2xl ring-1 ring-white/10" style={{ width: STAGE_WIDTH * scale, height: STAGE_HEIGHT * scale }}>
          <div ref={stageRef} aria-hidden="true" inert className="pointer-events-none absolute left-0 top-0 origin-top-left select-none" style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT, transform: `scale(${scale})` }}>
            <DemoStage shot={shot} local={local} />
            <span ref={rippleRef} className="absolute left-0 top-0 size-10 rounded-full bg-accent opacity-0" />
            <div ref={cursorRef} className="absolute left-0 top-0 opacity-0 will-change-transform">
              <svg width="22" height="26" viewBox="0 0 22 26" className="-translate-x-[3px] -translate-y-[2px] drop-shadow-[0_2px_3px_rgb(0_0_0/0.35)]">
                <path d="M3 2l15.5 13.2-6.6.6 3.8 7.9-3 1.4-3.8-8L3 21.6z" fill="#111" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
              </svg>
            </div>
          </div>
          {ended && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/35 backdrop-blur-[2px]">
              <button type="button" onClick={toggle} className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-medium text-neutral-900 shadow-lg hover:bg-neutral-100">
                <RotateCcw size={16} />重新播放
              </button>
            </div>
          )}
        </div>
      </div>

      <p aria-live="polite" className="mt-5 min-h-6 px-4 text-center text-[15px] font-medium text-white sm:text-base">{captionAt(shot, local)}</p>

      <div className="mt-3 flex w-full max-w-[720px] items-center gap-3 rounded-full border border-white/10 bg-neutral-900/90 py-2 pl-2 pr-4 text-white shadow-xl sm:gap-4">
        <button type="button" onClick={toggle} aria-label={ended ? "重新播放" : playing ? "暂停" : "播放"} className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/12 hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white">
          {ended ? <RotateCcw size={16} /> : playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
        </button>
        <ol className="flex min-w-0 flex-1 gap-1.5">
          {CHAPTER_RANGES.map((range, i) => {
            const fill = Math.min(1, Math.max(0, (time - range.start) / (range.end - range.start)));
            return (
              <li key={range.label} className="min-w-0 flex-1">
                <button type="button" onClick={() => jumpChapter(i)} aria-current={i === chapter ? "step" : undefined} className="group block w-full rounded text-left focus-visible:outline-2 focus-visible:outline-white">
                  <span className="block h-1 overflow-hidden rounded-full bg-white/15">
                    <span className="block h-full rounded-full bg-accent" style={{ width: `${fill * 100}%` }} />
                  </span>
                  <span className={`mt-1.5 block truncate text-[11px] ${i === chapter ? "text-white" : "text-white/50 group-hover:text-white/80"}`}>
                    <span className="hidden sm:inline">{i + 1} </span>{range.label}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <span className="shrink-0 font-mono text-xs tabular-nums text-white/70">{formatClock(time)}<span className="hidden sm:inline"> / {formatClock(TOTAL_SECONDS)}</span></span>
      </div>
      <p className="mt-3 px-4 text-center text-[11px] text-white/45">演示画面 · 虚构数据，价格已隐藏 · 观看不会下单或付款<span className="hidden sm:inline">　空格暂停，← → 切换章节</span></p>
    </div>
  );
}
