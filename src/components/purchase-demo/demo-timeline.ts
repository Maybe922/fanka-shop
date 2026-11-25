// 「看看怎么买」演示的时间线：镜头顺序、时长、字幕和鼠标路径。
// 画面本身在 DemoStage.tsx，按镜头内的本地时间（秒）渲染；这里的事件时间两边共用。

export type SceneId = "catalog" | "login" | "checkout" | "pay" | "order" | "session" | "confirm" | "result";

/** 鼠标落点：舞台坐标（1040×600 设计尺寸），或画面里 data-demo-target 元素的中心。 */
export type CursorPoint = { x: number; y: number } | { target: string };
export type CursorKey = { t: number; at: CursorPoint; click?: boolean };

export type Shot = {
  id: SceneId;
  chapter: number;
  duration: number;
  /** 画面内各动作发生的时间点（秒，镜头内本地时间）。 */
  events: Record<string, number>;
  captions: { t: number; text: string }[];
  cursor: CursorKey[];
};

export const STAGE_WIDTH = 1040;
export const STAGE_HEIGHT = 600;

export const CHAPTERS = ["选商品", "登录", "付款", "充值", "完成"];

export const SHOTS: Shot[] = [
  {
    id: "catalog",
    chapter: 0,
    duration: 4.5,
    events: { buy: 2.8 },
    captions: [{ t: 0, text: "在商品目录挑一个套餐，点「立即购买」" }],
    cursor: [
      { t: 0, at: { x: 760, y: 470 } },
      { t: 2.2, at: { target: "buy" } },
      { t: 2.8, at: { target: "buy" }, click: true },
    ],
  },
  {
    id: "login",
    chapter: 1,
    duration: 8,
    events: { focus: 0.8, typeStart: 1.0, typeEnd: 2.6, send: 3.2, codeSent: 4.0, otpStart: 4.4, otpEnd: 5.6, login: 6.4 },
    captions: [
      { t: 0, text: "用常用邮箱获取验证码，第一次登录会自动注册" },
      { t: 4.0, text: "填入邮件里的 6 位验证码，点「登录」" },
    ],
    cursor: [
      { t: 0, at: { x: 700, y: 430 } },
      { t: 0.7, at: { target: "email" } },
      { t: 0.8, at: { target: "email" }, click: true },
      { t: 2.8, at: { target: "send" } },
      { t: 3.2, at: { target: "send" }, click: true },
      { t: 5.8, at: { target: "login" } },
      { t: 6.4, at: { target: "login" }, click: true },
    ],
  },
  {
    id: "checkout",
    chapter: 2,
    duration: 5,
    events: { method: 1.5, order: 3.6 },
    captions: [
      { t: 0, text: "确认商品和付款方式，有优惠码可以先填上" },
      { t: 3.0, text: "点「立即下单」，进入收银台" },
    ],
    cursor: [
      { t: 0, at: { x: 560, y: 320 } },
      { t: 1.2, at: { target: "wechat" } },
      { t: 1.5, at: { target: "wechat" }, click: true },
      { t: 3.1, at: { target: "order" } },
      { t: 3.6, at: { target: "order" }, click: true },
    ],
  },
  {
    id: "pay",
    chapter: 2,
    duration: 6.5,
    events: { paid: 3.8 },
    captions: [
      { t: 0, text: "用微信扫码付款，金额以收银台为准，请在倒计时内完成" },
      { t: 3.8, text: "付款成功后页面会自动跳转，不用重复下单" },
    ],
    cursor: [],
  },
  {
    id: "order",
    chapter: 3,
    duration: 3.6,
    events: { recharge: 2.4 },
    captions: [{ t: 0, text: "付款成功，点「立即充值」。卡密已自动关联，不用复制" }],
    cursor: [
      { t: 0, at: { x: 820, y: 470 } },
      { t: 1.8, at: { target: "recharge" } },
      { t: 2.4, at: { target: "recharge" }, click: true },
    ],
  },
  {
    id: "session",
    chapter: 3,
    duration: 7.5,
    events: { open: 1.3, popup: 1.5, select: 2.3, paste: 3.6, next: 6.2 },
    captions: [
      { t: 0, text: "先在同一浏览器登录要充值的 ChatGPT，再打开登录信息页面" },
      { t: 2.3, text: "复制那个页面的全部内容，粘贴回这里" },
      { t: 5.2, text: "Session 是登录凭证，只粘贴在本站，别发给任何人" },
    ],
    cursor: [
      { t: 0, at: { x: 900, y: 300 } },
      { t: 1.0, at: { target: "open" } },
      { t: 1.3, at: { target: "open" }, click: true },
      { t: 3.0, at: { target: "session" } },
      { t: 3.3, at: { target: "session" }, click: true },
      { t: 5.6, at: { target: "next" } },
      { t: 6.2, at: { target: "next" }, click: true },
    ],
  },
  {
    id: "confirm",
    chapter: 3,
    duration: 5,
    events: { consent: 1.6, confirm: 3.9 },
    captions: [{ t: 0, text: "核对充值邮箱并勾选确认。提交后不能改成其他账号" }],
    cursor: [
      { t: 0, at: { x: 700, y: 520 } },
      { t: 1.2, at: { target: "consent" } },
      { t: 1.6, at: { target: "consent" }, click: true },
      { t: 3.4, at: { target: "confirm" } },
      { t: 3.9, at: { target: "confirm" }, click: true },
    ],
  },
  {
    id: "result",
    chapter: 4,
    duration: 7,
    events: { done: 2.6 },
    captions: [
      { t: 0, text: "提交后留在页面等结果，不要重复提交" },
      { t: 2.6, text: "显示「已兑换」就完成了，回 ChatGPT 刷新就能看到会员" },
    ],
    cursor: [],
  },
];

export type TimedShot = Shot & { start: number };

export const TIMELINE: TimedShot[] = SHOTS.reduce<TimedShot[]>((list, shot) => {
  const prev = list[list.length - 1];
  list.push({ ...shot, start: prev ? prev.start + prev.duration : 0 });
  return list;
}, []);

export const TOTAL_SECONDS = TIMELINE.reduce((sum, shot) => sum + shot.duration, 0);

export const CHAPTER_RANGES = CHAPTERS.map((label, chapter) => {
  const shots = TIMELINE.filter((shot) => shot.chapter === chapter);
  const start = shots[0].start;
  const end = shots[shots.length - 1].start + shots[shots.length - 1].duration;
  return { label, start, end };
});

export function shotAt(t: number): { shot: TimedShot; local: number } {
  const clamped = Math.min(Math.max(t, 0), TOTAL_SECONDS);
  const shot = TIMELINE.find((s) => clamped < s.start + s.duration) ?? TIMELINE[TIMELINE.length - 1];
  return { shot, local: clamped - shot.start };
}

export function captionAt(shot: Shot, local: number): string {
  let text = shot.captions[0]?.text ?? "";
  for (const caption of shot.captions) if (local >= caption.t) text = caption.text;
  return text;
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
