"use client";

import { useId, useLayoutEffect, useRef, type CSSProperties } from "react";
import {
  clamp,
  createMotionLoop,
  createSpring,
  criticallyDamp,
  isSettled,
  prefersReducedMotion,
  stepSpring,
  type MotionLoop,
  type Spring,
} from "@/lib/spring";
import styles from "./otp-code.module.css";

/**
 * 验证码输入框（designbookmark「OTP Code」动效的 React 版）。
 *
 * 一个透明的 <input> 接收键盘、粘贴和系统自动填充；下面 N 个格子负责显示：
 * 新数字带一点弹跳落进格子，高亮跟着移到下一格。父组件把 status 设成 "verifying" 时，
 * 格子间距收拢、拼成一整条；变成 "success" 时整条变绿并显示「验证成功」；
 * "error" 时散开回格子、边框变红，买家可以直接改。
 *
 * 典型用法（由父组件管理状态）：
 *   <OtpCode value={code} onChange={setCode} onComplete={verify} status={status} email={email} />
 */
export type OtpCodeStatus = "idle" | "verifying" | "success" | "error";

export type OtpCodeProps = {
  value: string;
  onChange: (value: string) => void;
  /** 输满 length 位时调用一次，适合在这里自动提交校验。 */
  onComplete?: (code: string) => void;
  status?: OtpCodeStatus;
  /** 填了就在格子上方提示「输入发送至 xx 的 6 位验证码」。 */
  email?: string;
  length?: number;
  autoFocus?: boolean;
  isDisabled?: boolean;
  successLabel?: string;
  className?: string;
};

// 弹簧参数 [stiffness, damping]，与原版 otp.js / tokens.css 完全一致。
const DROP = [520, 16] as const; // 数字落入的弹跳（= --spring-pop）
const FADE = [400, 28] as const; // 数字淡入
const ACTIVE = [300, 26] as const; // 当前格高亮
const MERGE = [260, 24] as const; // 格子收拢成一条（= --spring-soft）
const GREEN = [220, 28] as const; // 变绿、「验证成功」浮现
const DROP_FROM = -14; // px：新数字从上方 14px 处落下
const MERGE_DELAY = 0.25; // 秒：最后一位落定后再收拢
const GREEN_AFTER_MERGE = 0.3; // 秒：收拢开始后至少过这么久才变绿（原版 0.55 − 0.25）

type Box = { y: Spring; o: Spring; a: Spring };

type Engine = {
  boxes: Box[];
  merge: Spring;
  green: Spring;
  loop: MotionLoop;
  clock: number;
  value: string;
  focused: boolean;
  joined: boolean;
  joinAt: number;
  render(): void;
};

export function OtpCode({
  value,
  onChange,
  onComplete,
  status = "idle",
  email,
  length = 6,
  autoFocus,
  isDisabled,
  successLabel = "验证成功",
  className,
}: OtpCodeProps) {
  const hintId = useId();
  const rowRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const okRef = useRef<HTMLDivElement>(null);
  const boxEls = useRef<(HTMLDivElement | null)[]>([]);
  const engineRef = useRef<Engine | null>(null);

  // 建引擎：弹簧、帧循环、把弹簧值写成 CSS 变量的 render()。
  useLayoutEffect(() => {
    const reduce = prefersReducedMotion();
    const make = ([k, c]: readonly [number, number], x: number) => {
      const s = createSpring(x, k, c);
      if (reduce) criticallyDamp(s);
      return s;
    };
    const boxes: Box[] = Array.from({ length }, () => ({
      y: make(DROP, 0),
      o: make(FADE, 1),
      a: make(ACTIVE, 0),
    }));
    const merge = make(MERGE, 0);
    const green = make(GREEN, 0);
    const springs = [...boxes.flatMap((b) => [b.y, b.o, b.a]), merge, green];

    const e: Engine = {
      boxes,
      merge,
      green,
      clock: 0,
      value: "",
      focused: document.activeElement === inputRef.current,
      joined: false,
      joinAt: 0,
      render() {
        const row = rowRef.current;
        if (!row) return;
        const g = clamp(green.x, 0, 1);
        row.style.setProperty("--m", clamp(merge.x, 0, 1).toFixed(4));
        row.style.setProperty("--g", g.toFixed(4));
        boxes.forEach((b, i) => {
          const el = boxEls.current[i];
          if (!el) return;
          const a = clamp(b.a.x, 0, 1);
          el.style.setProperty("--y", b.y.x.toFixed(2));
          el.style.setProperty("--o", clamp(b.o.x, 0, 1).toFixed(3));
          el.style.setProperty("--a", a.toFixed(3));
          const caretOn = a > 0.5 && !e.value[i] && (e.clock * 1.8) % 2 < 1.2;
          el.style.setProperty("--c", caretOn ? "1" : "0");
        });
        const ok = okRef.current;
        if (ok) {
          ok.style.opacity = clamp(green.x * 1.6 - 0.5, 0, 1).toFixed(3);
          ok.style.transform = `translateY(${((1 - g) * 8).toFixed(2)}px)`;
        }
      },
      loop: createMotionLoop({
        frame(dt) {
          e.clock += dt;
          const active = Math.min(e.value.length, length - 1);
          boxes.forEach((b, i) => {
            b.a.t = e.focused && !e.joined && i === active ? 1 : 0;
            stepSpring(b.y, dt);
            stepSpring(b.o, dt);
            stepSpring(b.a, dt);
          });
          stepSpring(merge, dt);
          stepSpring(green, dt);
        },
        render: () => e.render(),
        idle() {
          // 光标在闪就不能停
          if (e.focused && !e.joined && e.value.length < length) return false;
          if (!springs.every((s) => isSettled(s))) return false;
          for (const s of springs) {
            s.x = s.t;
            s.v = 0;
          }
          return true;
        },
      }),
    };
    engineRef.current = e;
    e.loop.wake();
    return () => {
      e.loop.stop();
      engineRef.current = null;
    };
  }, [length]);

  // 数字变化：新数字从上方弹跳落下并淡入；删掉的格子清空。
  useLayoutEffect(() => {
    const e = engineRef.current;
    if (!e) return;
    e.boxes.forEach((b, i) => {
      const c = value[i] ?? "";
      if (c && c !== e.value[i]) {
        b.y.x = DROP_FROM;
        b.y.v = 0;
        b.o.x = 0;
        b.o.t = 1;
      }
      if (!c) b.o.t = 0;
    });
    e.value = value;
    e.render(); // 绘制前就把新数字藏好，避免闪一下
    e.loop.wake();
  }, [value, length]);

  // 校验状态：verifying 收拢、success 变绿、其它散开。
  useLayoutEffect(() => {
    const e = engineRef.current;
    if (!e) return;
    const join = status === "verifying" || status === "success";
    if (join && !e.joined) {
      e.joined = true;
      e.joinAt = e.clock + MERGE_DELAY;
      e.loop.after(MERGE_DELAY, () => {
        e.merge.t = 1;
      });
    }
    if (status === "success") {
      e.loop.after(Math.max(0, e.joinAt + GREEN_AFTER_MERGE - e.clock), () => {
        e.green.t = 1;
      });
    }
    if (!join) {
      e.joined = false;
      e.loop.clearTimers();
      e.merge.t = 0;
      e.green.t = 0;
    }
    e.loop.wake();
  }, [status, length]);

  function setFocused(focused: boolean) {
    const e = engineRef.current;
    if (!e) return;
    e.focused = focused;
    e.loop.wake();
  }

  const locked = status === "verifying" || status === "success";

  return (
    <div
      className={[styles.root, className].filter(Boolean).join(" ")}
      data-status={status}
      data-disabled={isDisabled || undefined}
    >
      <p id={hintId} className={styles.hint}>
        {email ? (
          <>
            输入发送至 <b>{email}</b> 的 {length} 位验证码
          </>
        ) : (
          `输入邮件里的 ${length} 位验证码`
        )}
      </p>
      <div ref={rowRef} className={styles.row} style={{ "--n": length } as CSSProperties}>
        {Array.from({ length }, (_, i) => (
          <div
            key={i}
            ref={(el) => {
              boxEls.current[i] = el;
            }}
            className={styles.box}
            data-edge={i === 0 ? "first" : i === length - 1 ? "last" : undefined}
            style={{ "--i": i, "--join": i < length - 1 ? 1 : 0 } as CSSProperties}
            aria-hidden="true"
          >
            <i className={styles.digit}>{value[i] ?? ""}</i>
            <span className={styles.caret} />
          </div>
        ))}
        <input
          ref={inputRef}
          className={styles.input}
          value={value}
          onChange={(ev) => {
            const v = ev.target.value.replace(/\D/g, "").slice(0, length);
            if (v === value) return;
            onChange(v);
            if (v.length === length) onComplete?.(v);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={length}
          autoFocus={autoFocus}
          readOnly={locked}
          disabled={isDisabled}
          aria-label={`${length} 位验证码`}
          aria-describedby={hintId}
          aria-invalid={status === "error" || undefined}
        />
        <div ref={okRef} className={styles.ok} aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
          <span>{successLabel}</span>
        </div>
      </div>
      <span className="sr-only" role="status">
        {status === "success" ? successLabel : ""}
      </span>
    </div>
  );
}
