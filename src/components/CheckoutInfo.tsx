import { PurchaseDemo } from "@/components/purchase-demo/PurchaseDemo";

export function CheckoutInfo({ onsiteSms = false, contactOnly = false, onsiteRecharge = false, serviceRecharge = false, usdtAvailable = false, trc20Available = false }: { onsiteSms?: boolean; contactOnly?: boolean; onsiteRecharge?: boolean; serviceRecharge?: boolean; usdtAvailable?: boolean; trc20Available?: boolean }) {
  if(onsiteSms) return <div className="space-y-5 text-sm leading-7">
    <div className="flex flex-wrap gap-5 border-y border-border py-4"><strong className="text-accent">付款后本站接码</strong><span>美国 +1 · 仅支持 SMS</span></div>
    <section className="rounded-2xl border border-border bg-surface p-5"><h2 className="font-semibold">购买须知</h2><p className="mt-3">每份一张接码卡密，付款后自动与订单绑定。点击「立即接码」获取号码，前往目标平台发送短信，再回本站查看验证码。</p><p className="mt-3">收到新验证码扣 1 次；具体可用次数以卡密额度为准。未收码时，可按通道提示换号或停止等待。换号有冷却时间和号码供应限制。</p><p className="mt-3 font-medium">不支持 WhatsApp。请在购买前确认目标平台可选择短信 / SMS。</p></section>
    <section className="rounded-2xl border border-border bg-surface p-5"><h2 className="font-semibold">使用与售后</h2><p className="mt-3">号码为共享接码资源，不是长期独占手机号。请勿作为重要账号的长期找回号码。收到短信不保证目标平台一定验证通过。</p><p className="mt-3">未收到短信可按规则换号；遇到卡密无效、额度或交付异常，请保留订单号联系客服核对。此商品不适用订阅商品的 30 天质保。</p><p className="mt-3 text-muted">订单绑定下单邮箱。稍后可从导航栏「接码」或「我的订单」继续。暂不支持开具发票。</p></section>
    <ol className="grid grid-cols-3 gap-3 rounded-2xl bg-surface-secondary/60 p-5">{['完成付款','取号发送短信','回本站查看验证码'].map((s,i)=><li key={s}><span className="mr-2 text-accent">0{i+1}</span>{s}</li>)}</ol>
  </div>;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-y border-border py-4 text-sm">
        <span className="inline-flex items-center gap-2 font-medium text-accent">
          <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
            <path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            <path d="m8 12 3 3 5-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          30 天订阅质保
        </span>
        <span className="text-muted">{contactOnly ? "人工客服交付" : onsiteRecharge ? "付款后本站充值" : serviceRecharge ? "付款后客服代充" : "付款后按交付说明使用"}</span>
        <span className="text-muted">不支持开具发票</span>
      </div>

      <div className="space-y-4 py-5">
        <section aria-labelledby="purchase-notes" className="grid gap-3 rounded-2xl border border-border bg-surface p-5 sm:grid-cols-[4rem_1fr] sm:gap-5">
          <h2 id="purchase-notes" className="text-sm font-medium text-muted">购买须知</h2>
          <div className="space-y-3 text-sm leading-7">
            {contactOnly ? (
              <p>请先联系客服确认套餐、充值方式和交付安排，再完成购买。</p>
            ) : (
              <>
                <p>{(usdtAvailable || trc20Available) ? "支持微信扫码与 USDT 支付。" : "支持微信扫码支付。"}{onsiteRecharge ? "付款确认后，点击订单详情页的「立即充值」，核对 ChatGPT 账号后在本站完成充值。" : serviceRecharge ? "付款确认后，请联系客服，提供订单号和要充值的 ChatGPT 账号，由客服为你完成充值。" : "付款确认后，请在订单详情页查看交付内容与使用说明。"}</p>
                <p><strong className="font-semibold">卡密一经发出不支持退款。</strong>请在下单前确认商品与充值方式。</p>
                <p className="text-muted">{onsiteRecharge ? "付款后，卡密由系统与订单关联，无需查看或复制。使用下单时的邮箱登录，即可从「我的订单」进入充值。" : serviceRecharge ? "付款后，卡密由系统与订单关联，只用于客服为你充值，不向买家展示。订单绑定下单时的登录邮箱，可随时在「我的订单」查看进度。" : "订单绑定下单时的登录邮箱，请确认邮箱正确。后续可使用同一邮箱登录，在「我的订单」中查看交付内容。"}</p>
                {onsiteRecharge && <p className="text-muted">超过 7 天未兑换的订单，也可从历史订单充值。充值成功后显示「已兑换」，点击「查看充值结果」可查看账号和处理结果。</p>}
              </>
            )}
            <p className="text-muted">下单前请确认商品和充值方式；有疑问可通过右上角「客服」咨询。</p>
          </div>
        </section>

        <section aria-labelledby="after-sales" className="grid gap-3 rounded-2xl border border-border bg-surface p-5 sm:grid-cols-[4rem_1fr] sm:gap-5">
          <h2 id="after-sales" className="text-sm font-medium text-muted">售后保障</h2>
          <div className="space-y-3 text-sm leading-7">
            <p>
              <mark className="relative isolate whitespace-nowrap bg-transparent font-semibold text-inherit">
                <span
                  aria-hidden="true"
                  className="absolute -inset-x-1 bottom-0 -z-10 h-[80%] -rotate-1 bg-amber-200/75 dark:bg-amber-400/30"
                  style={{ clipPath: "polygon(0 16%, 98% 0, 100% 84%, 2% 100%)" }}
                />
                仅保障订阅 · 30 天
              </mark>
              。质保期内如遇订阅异常，请保留订单号并联系客服处理。
            </p>
            <p><strong className="font-semibold">账号封禁不在质保范围内，不提供售后。</strong>包括网络 IP 异常、多人共享等情况下的账号封禁，请自行妥善管理账号及使用环境。</p>
            <p className="text-muted">不支持开具发票，请在下单前确认可以接受。</p>
          </div>
        </section>
      </div>

      <div className="rounded-2xl bg-surface-secondary/60 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-medium text-muted">{contactOnly ? "购买流程" : onsiteRecharge || serviceRecharge ? "购买与充值流程" : "三步完成购买"}</h2>
          {!contactOnly && <PurchaseDemo label="看完整教程" />}
        </div>
        <ol className="grid grid-cols-3 gap-3">
          {(contactOnly
            ? ["联系客服", "确认套餐", "安排交付"]
            : onsiteRecharge ? ["完成付款", "点击立即充值", "确认账号充值"] : serviceRecharge ? ["完成付款", "联系客服", "客服为你充值"] : [(usdtAvailable || trc20Available) ? "选择方式付款" : "微信扫码付款", "查看交付内容", "按说明使用"]
          ).map((step, index) => (
            <li key={step} className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-border bg-background font-mono text-xs text-accent">{index + 1}</span>
              <span className="text-xs font-medium leading-5 sm:text-[13px]">{step}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
