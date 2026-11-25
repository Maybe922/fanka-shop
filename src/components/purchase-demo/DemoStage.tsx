import { ArrowRight, ArrowUpRight, Check, CircleCheck, ExternalLink, Flame, Headphones, LoaderCircle, ShieldCheck, TicketPercent, Zap } from "lucide-react";
import { PaymentIcon } from "@/components/PaymentIcon";
import { site } from "@/lib/site";
import type { Shot } from "./demo-timeline";

// 演示画面：本站页面的简化仿真（虚构数据、价格模糊处理）。每个镜头只是本地时间的纯函数。
// 与线上首页同一套商品封面（Supabase 图片服务按 640 宽输出）。换封面时同步改这里。
const COVER = (name: string) => `https://dtetbnnhdldloetfdakr.supabase.co/storage/v1/render/image/public/product-images/covers-20261026-final/${name}?width=640&quality=75&resize=contain`;
const PRODUCT = "ChatGPT Plus 卡充（1个月）";
const CARDS = [
  { name: PRODUCT, desc: "付款确认后自动发卡，使用指引随订单提供。", img: COVER("plus-card.webp"), stock: "库存充足", hot: true, target: "buy" },
  { name: "ChatGPT Pro 5x额度 卡充（1个月）", desc: "联系人工客服，确认套餐与交付方式。", img: COVER("pro-100-card.webp"), stock: "咨询套餐", contact: true },
  { name: "ChatGPT Pro 10x额度 卡充（1个月）", desc: "联系人工客服，确认套餐与交付方式。", img: COVER("pro-200-card.webp"), stock: "咨询套餐", contact: true },
];
export const DEMO_IMAGES = CARDS.map((card) => card.img);
const EMAIL = "buyer@example.com";
const TARGET_EMAIL = "chatgpt@example.com";
const OTP = "382917";
const SESSION = '{"user":{"email":"chatgpt@example.com"},"expires":"…","accessToken":"eyJhbGciOi…"}';

type Ctx = { local: number; at: (event: string) => boolean; pressed: (event: string) => boolean; progress: (from: string, to: string) => number };

function context(shot: Shot, local: number): Ctx {
  const time = (event: string) => shot.events[event] ?? Infinity;
  return {
    local,
    at: (event) => local >= time(event),
    pressed: (event) => local >= time(event) && local < time(event) + 0.22,
    progress: (from, to) => Math.min(1, Math.max(0, (local - time(from)) / (time(to) - time(from)))),
  };
}

function cx(...names: (string | false | undefined)[]) {
  return names.filter(Boolean).join(" ");
}

/** 仿真按钮：被「点击」的瞬间下压，之后可显示加载态。 */
function DemoButton({ target, pressed, loading, secondary, className, children }: { target?: string; pressed?: boolean; loading?: boolean; secondary?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span
      data-demo-target={target}
      className={cx(
        "relative inline-flex h-10 items-center justify-center gap-2 rounded-[10px] border px-4 text-sm font-medium transition-transform duration-150",
        secondary ? "border-[var(--field-border)] bg-[var(--overlay)] text-foreground shadow-[var(--field-shadow)]" : "border-accent bg-accent text-accent-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.16)]",
        pressed && "scale-[0.97] brightness-95",
        className,
      )}
    >
      <span className={cx("inline-flex items-center gap-2", loading && "invisible")}>{children}</span>
      {loading && <LoaderCircle size={16} className="absolute animate-spin" />}
    </span>
  );
}

function Field({ target, focused, children, className }: { target?: string; focused?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <div
      data-demo-target={target}
      className={cx(
        "flex h-10 items-center rounded-[10px] border bg-[var(--field-background)] px-3 text-sm shadow-[var(--field-shadow)]",
        focused ? "border-foreground/30 ring-[3px] ring-[color-mix(in_oklab,var(--focus)_24%,transparent)]" : "border-[var(--field-border)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

const Caret = () => <span className="ml-px inline-block h-4 w-px animate-pulse bg-foreground align-middle" />;
const HiddenPrice = ({ className }: { className?: string }) => (
  <span className={cx("inline-flex items-baseline gap-1 font-semibold", className)} title="演示中隐藏价格">
    <span className="text-[0.55em] text-muted">¥</span>
    <span className="select-none font-mono blur-[6px]">168</span>
  </span>
);

function StageHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-8">
      <div className="flex items-center gap-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={site.logoUrl} alt="" width={26} height={26} className="size-[26px] object-contain" />
        <span className="text-[15px] font-semibold tracking-tight">{site.name}</span>
      </div>
      <div className="flex items-center gap-6 text-xs text-muted">
        <span>我的订单</span><span>充值</span><span>帮助</span>
        <span className="rounded-[8px] border border-[var(--field-border)] px-3 py-1.5 text-foreground">{signedIn ? "账户" : "登录 / 注册"}</span>
      </div>
    </div>
  );
}

function Catalog({ c }: { c: Ctx }) {
  return (
    <div className="px-12 pt-6">
      <p className="text-[11px] font-medium tracking-[0.12em] text-muted">CURATED FOR YOU</p>
      <h2 className="mt-1.5 text-2xl font-semibold tracking-tight">AI 订阅，按需选择</h2>
      <div className="mt-4 inline-flex rounded-[10px] bg-default p-1 text-xs">
        <span className="rounded-md bg-[var(--overlay)] px-4 py-1.5 font-medium shadow-[var(--surface-shadow),0_0_0_1px_var(--border)]">全部商品</span>
        <span className="px-4 py-1.5 text-muted">自助购买</span>
        <span className="px-4 py-1.5 text-muted">客服定制</span>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-5">
        {CARDS.map((card, i) => (
          <div key={card.name} className={cx("overflow-hidden rounded-2xl border bg-surface shadow-[var(--surface-shadow)] transition-colors", i === 0 && c.local > 1.6 ? "border-foreground/20" : "border-border")}>
            <div className="aspect-[16/8] border-b border-separator bg-surface-secondary">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={card.img} alt="" className="h-full w-full object-cover" />
            </div>
            <div className="p-4">
              <div className="flex items-center justify-between text-[11px] text-muted">
                <span className="inline-flex items-center gap-1">{card.contact ? <Headphones size={12} /> : <Zap size={12} />}{card.contact ? "客服定制" : "自助购买"}</span>
                <span className="flex gap-1">
                  {card.hot && <span className="inline-flex items-center gap-0.5 rounded-md bg-[var(--warning-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--warning-soft-foreground)]"><Flame size={10} />热销</span>}
                  <span className={cx("rounded-md px-1.5 py-0.5 text-[10px] font-medium", card.contact ? "bg-default text-foreground" : "bg-[var(--success-soft)] text-[var(--success-soft-foreground)]")}>{card.stock}</span>
                </span>
              </div>
              <h3 className="mt-2.5 truncate text-[15px] font-semibold">{card.name}</h3>
              <p className="mt-1.5 line-clamp-1 text-xs text-muted">{card.desc}</p>
              <HiddenPrice className="mt-3 text-[24px]" />
              <DemoButton target={card.target} secondary={card.contact} pressed={card.target ? c.pressed("buy") : false} className="mt-3 w-full">
                {card.contact ? "咨询购买" : "立即购买"}<ArrowUpRight size={15} />
              </DemoButton>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Login({ c }: { c: Ctx }) {
  const typed = EMAIL.slice(0, Math.round(c.progress("typeStart", "typeEnd") * EMAIL.length));
  const digits = Math.round(c.progress("otpStart", "otpEnd") * OTP.length);
  const codeSent = c.at("codeSent");
  return (
    <div className="flex h-full items-center justify-center">
      <div className="w-[380px] rounded-2xl border border-border bg-surface p-7 shadow-[var(--surface-shadow)]">
        <h2 className="text-xl font-semibold">登录 / 注册</h2>
        <p className="mt-1.5 text-xs text-muted">{codeSent ? `验证码已发送至 ${EMAIL}` : "输入常用邮箱，我们会向你发送登录验证码。"}</p>
        {!codeSent ? (
          <>
            <p className="mb-2 mt-6 text-sm font-medium">邮箱</p>
            <Field target="email" focused={c.at("focus")}>
              {typed ? <span>{typed}</span> : <span className="text-muted">you@example.com</span>}
              {c.at("focus") && <Caret />}
            </Field>
            <DemoButton target="send" pressed={c.pressed("send")} loading={c.at("send") && !codeSent} className="mt-5 w-full">获取验证码</DemoButton>
          </>
        ) : (
          <>
            <p className="mb-2 mt-6 text-sm font-medium">6 位验证码</p>
            <div className="flex justify-between gap-2">
              {OTP.split("").map((digit, i) => (
                <div key={i} className={cx("flex size-12 items-center justify-center rounded-[10px] border bg-[var(--field-background)] font-mono text-lg shadow-[var(--field-shadow)]", i === digits ? "border-foreground/30 ring-[3px] ring-[color-mix(in_oklab,var(--focus)_24%,transparent)]" : "border-[var(--field-border)]")}>
                  {i < digits ? digit : ""}
                </div>
              ))}
            </div>
            <DemoButton target="login" pressed={c.pressed("login")} loading={c.at("login")} className="mt-5 w-full">登录</DemoButton>
          </>
        )}
        <p className="mt-5 border-t border-separator pt-4 text-center text-[11px] text-muted">首次验证后自动创建账号</p>
      </div>
    </div>
  );
}

function Checkout({ c }: { c: Ctx }) {
  const methods = [
    { id: "wechat" as const, label: "微信" },
    { id: "usdt_bep20" as const, label: "USDT · BEP20" },
    { id: "usdt_trc20" as const, label: "USDT · TRC20" },
  ];
  return (
    <div className="grid grid-cols-[1fr_340px] gap-8 px-12 pt-8">
      <div>
        <p className="text-xs text-muted">← 返回首页</p>
        <h2 className="mt-3 text-[26px] font-semibold tracking-tight">{PRODUCT}</h2>
        <p className="mt-2 text-sm text-muted">付款确认后自动发卡，使用指引随订单提供。</p>
        <div className="mt-5 flex gap-5 border-y border-border py-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5 font-medium text-accent"><ShieldCheck size={14} />30 天订阅质保</span>
          <span>付款后按交付说明使用</span><span>不支持开具发票</span>
        </div>
        <div className="mt-5 rounded-2xl border border-border bg-surface p-5 text-[13px] leading-6 shadow-[var(--surface-shadow)]">
          <p className="text-xs text-muted">购买须知</p>
          <p className="mt-2">支持微信扫码与 USDT 付款。付款确认后，在订单详情页查看交付内容与使用说明。</p>
          <p className="mt-2 font-semibold">卡密一经发出不支持退款，请在下单前确认商品与充值方式。</p>
        </div>
      </div>
      <div className="rounded-2xl border border-border bg-surface p-5 shadow-[var(--surface-shadow)]">
        <p className="text-sm font-medium">订单信息</p>
        <HiddenPrice className="mt-2 text-[34px]" />
        <p className="mt-4 flex items-center gap-1.5 text-xs font-medium"><TicketPercent size={14} />优惠码（选填）</p>
        <Field className="mt-2"><span className="text-muted">输入优惠码</span></Field>
        <p className="mb-2 mt-4 text-xs font-medium">支付方式</p>
        <div className="grid grid-cols-3 gap-2">
          {methods.map((m, i) => (
            <div key={m.id} data-demo-target={i === 0 ? "wechat" : undefined} className={cx("flex h-16 flex-col items-center justify-center gap-1 rounded-[10px] border text-[11px] font-medium", i === 0 ? "border-foreground/30 bg-[var(--overlay)] shadow-[var(--field-shadow)]" : "border-[var(--field-border)] text-muted", i === 0 && c.pressed("method") && "scale-[0.97]")}>
              <PaymentIcon method={m.id} />{m.label}
            </div>
          ))}
        </div>
        <DemoButton target="order" pressed={c.pressed("order")} loading={c.at("order")} className="mt-5 w-full">立即下单<ArrowRight size={15} /></DemoButton>
        <p className="mt-2.5 text-center text-[11px] text-muted">下单后进入收银台，请在 20 分钟内完成支付</p>
      </div>
    </div>
  );
}

// 固定的伪二维码图案（不可扫描）。
const QR_CELLS = Array.from({ length: 25 * 25 }, (_, i) => {
  const x = i % 25, y = Math.floor(i / 25);
  const finder = (fx: number, fy: number) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7;
  if (finder(0, 0) || finder(18, 0) || finder(0, 18)) {
    const lx = x >= 18 ? x - 18 : x, ly = y >= 18 ? y - 18 : y;
    return lx === 0 || lx === 6 || ly === 0 || ly === 6 || (lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4);
  }
  return ((x * 7 + y * 13 + x * y) % 5) < 2;
});

function Pay({ c }: { c: Ctx }) {
  const paid = c.at("paid");
  const remaining = 20 * 60 - 1 - Math.floor(Math.min(c.local, 3.8));
  return (
    <div className="flex h-full items-center justify-center">
      <div className="flex w-[640px] gap-8 rounded-2xl border border-border bg-surface p-7 shadow-[var(--surface-shadow)]">
        <div className="relative size-[200px] shrink-0 rounded-xl border border-border bg-white p-3">
          <div className={cx("grid h-full w-full grid-cols-[repeat(25,1fr)] transition-opacity duration-300", paid && "opacity-15")}>
            {QR_CELLS.map((on, i) => <span key={i} className={on ? "bg-neutral-900" : ""} />)}
          </div>
          {paid && (
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="flex size-14 items-center justify-center rounded-full bg-[var(--success)] text-white shadow-lg animate-in zoom-in-50 duration-300"><Check size={30} strokeWidth={3} /></span>
            </div>
          )}
        </div>
        <div className="flex flex-1 flex-col">
          <p className="flex items-center gap-2 text-sm font-medium"><PaymentIcon method="wechat" />微信扫码支付</p>
          <p className="mt-1 text-xs text-muted">{PRODUCT} · 订单 FK-DEMO</p>
          <p className="mt-5 text-xs text-muted">应付金额</p>
          <HiddenPrice className="text-[34px]" />
          <div className="mt-auto">
            {paid ? (
              <p className="flex items-center gap-2 text-sm font-medium text-[var(--success-soft-foreground)]"><CircleCheck size={17} />支付成功，正在跳转订单…</p>
            ) : (
              <>
                <p className="font-mono text-sm">剩余 {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</p>
                <p className="mt-1.5 text-xs text-muted">付款后页面会自动更新，请勿关闭</p>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Order({ c }: { c: Ctx }) {
  return (
    <div className="grid grid-cols-[1fr_300px] gap-8 px-12 pt-9">
      <div>
        <p className="font-mono text-xs text-muted">订单详情 · FK-DEMO</p>
        <h2 className="mt-2 text-[26px] font-semibold tracking-tight">{PRODUCT}</h2>
        <div className="mt-6 rounded-2xl border border-border bg-surface p-6 shadow-[var(--surface-shadow)]">
          <p className="flex items-center gap-2 font-medium text-[var(--success-soft-foreground)]"><CircleCheck size={18} />支付成功</p>
          <p className="mt-2 text-sm leading-6 text-muted">卡密已与订单关联。点下方按钮，确认要充值的 ChatGPT 账号后即可提交。</p>
          <DemoButton target="recharge" pressed={c.pressed("recharge")} loading={c.at("recharge")} className="mt-5 w-56">立即充值</DemoButton>
          <p className="mt-3 text-xs text-muted">已经充值的订单可进入查看结果，请勿重复兑换。</p>
        </div>
      </div>
      <dl className="mt-[72px] space-y-3 rounded-2xl border border-border bg-surface p-5 text-[13px] shadow-[var(--surface-shadow)]">
        {[["状态", "已付款"], ["支付方式", "微信"], ["下单邮箱", EMAIL], ["下单时间", "11/25 14:43"]].map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="truncate">{v}</dd></div>
        ))}
      </dl>
    </div>
  );
}

function RechargeFrame({ step, children }: { step: 2 | 3; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[230px_1fr] gap-6 px-12 pt-7">
      <aside className="rounded-2xl border border-border bg-surface p-4 shadow-[var(--surface-shadow)]">
        <p className="text-xs font-medium">选择订单</p>
        <div className="mt-3 rounded-[10px] border border-foreground/25 p-3">
          <p className="flex items-center justify-between gap-2 text-[13px] font-medium"><span className="truncate">{PRODUCT}</span><Check size={14} className="shrink-0" /></p>
          <p className="mt-1 font-mono text-[11px] text-muted">FK-DEMO</p>
          <p className="mt-1 text-[11px] text-[var(--success-soft-foreground)]">已付款 · 可提交充值</p>
        </div>
        <p className="mt-3 text-[11px] leading-5 text-muted">仅显示本人已付款的适用订单。</p>
      </aside>
      <div className="rounded-2xl border border-border bg-surface shadow-[var(--surface-shadow)]">
        <div className="flex gap-6 border-b border-border px-6 py-3 text-xs">
          {["选择订单", "填写账号", "确认充值"].map((label, i) => (
            <span key={label} className={cx("inline-flex items-center gap-1.5", i + 1 === step ? "font-medium text-foreground" : "text-muted")}>
              <span className={cx("flex size-5 items-center justify-center rounded-full border font-mono text-[10px]", i + 1 < step ? "border-transparent bg-[var(--success-soft)] text-[var(--success-soft-foreground)]" : i + 1 === step ? "border-foreground" : "border-border")}>
                {i + 1 < step ? <Check size={11} /> : i + 1}
              </span>
              {label}
            </span>
          ))}
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

function SessionStep({ c }: { c: Ctx }) {
  const popup = c.at("popup") && !c.at("paste");
  const pasted = c.at("paste");
  return (
    <div className="relative h-full">
      <RechargeFrame step={2}>
        <h2 className="text-lg font-semibold">为你的 ChatGPT 账号充值</h2>
        <p className="mt-1 text-[13px] text-muted">卡密已从订单自动关联。先在同一浏览器登录要充值的 ChatGPT 账号，再复制完整登录信息。</p>
        <DemoButton target="open" secondary pressed={c.pressed("open")} className="mt-4">打开 ChatGPT 登录信息页面<ExternalLink size={14} /></DemoButton>
        <p className="mb-2 mt-4 text-xs font-medium">完整 Session JSON</p>
        <div data-demo-target="session" className={cx("h-[86px] overflow-hidden break-all rounded-[10px] border p-3 font-mono text-[11px] leading-5 shadow-[var(--field-shadow)] transition-colors duration-500", pasted ? "border-foreground/30 bg-[color-mix(in_oklab,var(--accent)_6%,var(--field-background))]" : "border-[var(--field-border)] bg-[var(--field-background)] text-muted")}>
          {pasted ? SESSION : "粘贴 Session 页面的全部内容（包括 user、accessToken 等字段）"}
        </div>
        <div className="mt-4 flex items-center justify-between">
          <p className="flex items-center gap-1.5 text-[11px] text-muted"><ShieldCheck size={13} />Session 包含账号登录凭证，请勿发给他人或截图公开</p>
          <DemoButton target="next" pressed={c.pressed("next")}>下一步，核对邮箱<ArrowRight size={15} /></DemoButton>
        </div>
      </RechargeFrame>
      {popup && (
        <div className="absolute right-10 top-10 w-[420px] overflow-hidden rounded-xl border border-border bg-[var(--overlay)] shadow-[var(--overlay-shadow)] animate-in fade-in slide-in-from-bottom-2 duration-300">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <span className="flex gap-1">{[0, 1, 2].map((i) => <span key={i} className="size-2 rounded-full bg-default" />)}</span>
            <span className="mx-auto rounded-md bg-default px-3 py-0.5 font-mono text-[11px] text-muted">chatgpt.com/api/auth/session</span>
          </div>
          <p className={cx("m-3 break-all rounded-md p-2 font-mono text-[11px] leading-5", c.at("select") ? "bg-[color-mix(in_oklab,#3b82f6_22%,transparent)]" : "")}>{SESSION}{SESSION}</p>
          {c.at("select") && <p className="px-3 pb-3 text-[11px] text-muted">全选（⌘A / Ctrl+A）→ 复制</p>}
        </div>
      )}
    </div>
  );
}

function Confirm({ c }: { c: Ctx }) {
  const checked = c.at("consent");
  return (
    <RechargeFrame step={3}>
      <h2 className="text-lg font-semibold">确认你的充值账号</h2>
      <p className="mt-1 text-[13px] text-muted">请仔细核对以下邮箱，提交后不能改成其他账号。</p>
      <div className="mt-4 rounded-[10px] border border-border bg-surface-secondary p-4">
        <p className="text-[11px] text-muted">将充值到这个 ChatGPT 账号</p>
        <p className="mt-1 font-mono text-base font-medium">{TARGET_EMAIL}</p>
        <p className="mt-1 text-[11px] text-muted">此邮箱可以与商城登录邮箱不同，请确认是你自己的目标账号。</p>
      </div>
      <div className="mt-4 flex items-start gap-2.5">
        <span data-demo-target="consent" className={cx("mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border transition-colors", checked ? "border-accent bg-accent text-accent-foreground" : "border-[var(--field-border)] bg-[var(--field-background)]")}>
          {checked && <Check size={12} strokeWidth={3} />}
        </span>
        <p className="text-xs leading-5 text-muted">我确认目标邮箱正确、卡密未在其他渠道使用、账号没有需要续费或覆盖的现有会员，并同意提交本次充值。</p>
      </div>
      <div className="mt-5 flex gap-3">
        <DemoButton target="confirm" pressed={c.pressed("confirm")} loading={c.at("confirm")}>确认账号，开始充值</DemoButton>
        <DemoButton secondary>返回修改</DemoButton>
      </div>
    </RechargeFrame>
  );
}

function Result({ c }: { c: Ctx }) {
  const done = c.at("done");
  return (
    <div className="flex h-full items-center justify-center">
      <div className="w-[460px] rounded-2xl border border-border bg-surface p-8 text-center shadow-[var(--surface-shadow)]">
        {done ? (
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-[var(--success-soft)] text-[var(--success-soft-foreground)] animate-in zoom-in-50 duration-300"><CircleCheck size={30} /></span>
        ) : (
          <LoaderCircle size={40} className="mx-auto animate-spin text-muted" />
        )}
        <h2 className="mt-4 text-xl font-semibold">{done ? "已兑换" : "充值中"}</h2>
        <p className="mt-1.5 text-sm text-muted">{done ? "充值成功，回到 ChatGPT 刷新即可看到会员。" : "正在处理，请留在本页等待结果。"}</p>
        {!done && <div className="mx-auto mt-5 h-1 w-48 overflow-hidden rounded-full bg-default"><span className="block h-full rounded-full bg-foreground/60 transition-[width] duration-200" style={{ width: `${Math.min(95, (c.local / 2.6) * 95)}%` }} /></div>}
        <dl className="mt-6 space-y-2 border-t border-separator pt-4 text-left text-[13px]">
          <div className="flex justify-between"><dt className="text-muted">充值账号</dt><dd className="font-mono">{TARGET_EMAIL}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">订单</dt><dd>{PRODUCT} · {done ? <span className="text-[var(--success-soft-foreground)]">已兑换</span> : "处理中"}</dd></div>
        </dl>
      </div>
    </div>
  );
}

export function DemoStage({ shot, local }: { shot: Shot; local: number }) {
  const c = context(shot, local);
  const signedIn = !["catalog", "login"].includes(shot.id);
  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      <StageHeader signedIn={signedIn} />
      <div key={shot.id} className="min-h-0 flex-1 animate-in fade-in duration-300">
        {shot.id === "catalog" && <Catalog c={c} />}
        {shot.id === "login" && <Login c={c} />}
        {shot.id === "checkout" && <Checkout c={c} />}
        {shot.id === "pay" && <Pay c={c} />}
        {shot.id === "order" && <Order c={c} />}
        {shot.id === "session" && <SessionStep c={c} />}
        {shot.id === "confirm" && <Confirm c={c} />}
        {shot.id === "result" && <Result c={c} />}
      </div>
    </div>
  );
}
