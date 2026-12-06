// 极小的弹簧引擎，照搬 designbookmark Motion Studies 的 shared/motion.js：
// 弹簧 = stiffness（k）+ damping（c），半隐式欧拉积分，每帧拆 4 个子步、单帧 dt 上限 1/30 秒，
// 计时器走“模拟时间”。参数相同，动起来就和原版一模一样。
// 与原版的区别只有一处：所有弹簧都静止且没有待办计时器时，循环会停下来省电，有变化再唤醒。

export type Spring = { x: number; v: number; t: number; k: number; c: number };

const MAX_DT = 1 / 30;
const SUBSTEPS = 4;

export function createSpring(x: number, stiffness = 400, damping = 30): Spring {
  return { x, v: 0, t: x, k: stiffness, c: damping };
}

/** 系统开了「减弱动态效果」时改成临界阻尼：照样到位，但不回弹（同原版 Motion.tune）。 */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function criticallyDamp(s: Spring): void {
  s.c = 2 * Math.sqrt(s.k);
}

export function stepSpring(s: Spring, dt: number): void {
  const a = -s.k * (s.x - s.t) - s.c * s.v;
  s.v += a * dt;
  s.x += s.v * dt;
}

export function isSettled(s: Spring, eps = 1e-3): boolean {
  return Math.abs(s.x - s.t) < eps && Math.abs(s.v) < eps;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

type Timer = { t: number; fn: () => void };

export type MotionLoop = {
  /** 循环在休眠时重新开始跑帧。 */
  wake(): void;
  /** sec 秒（模拟时间）后执行 fn。 */
  after(sec: number, fn: () => void): void;
  clearTimers(): void;
  stop(): void;
};

/**
 * frame(dt)：推进弹簧（每帧调用 4 次）；render()：把弹簧值写进 DOM（每帧 1 次）；
 * idle()：返回 true 表示一切静止，可以停帧。
 */
export function createMotionLoop(c: {
  frame(dt: number): void;
  render(): void;
  idle(): boolean;
}): MotionLoop {
  const timers: Timer[] = [];
  let raf = 0;
  let last = 0;

  function tick(now: number) {
    const dt = Math.min((now - last) / 1000, MAX_DT);
    last = now;
    for (let i = timers.length - 1; i >= 0; i--) {
      if ((timers[i].t -= dt) <= 0) timers.splice(i, 1)[0].fn();
    }
    for (let k = 0; k < SUBSTEPS; k++) c.frame(dt / SUBSTEPS);
    const sleep = timers.length === 0 && c.idle();
    c.render();
    raf = sleep ? 0 : requestAnimationFrame(tick);
  }

  function wake() {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  return {
    wake,
    after(sec, fn) {
      timers.push({ t: sec, fn });
      wake();
    },
    clearTimers() {
      timers.length = 0;
    },
    stop() {
      cancelAnimationFrame(raf);
      raf = 0;
      timers.length = 0;
    },
  };
}
