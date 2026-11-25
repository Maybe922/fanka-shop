// 帮助中心内容：按购买顺序分组的问答。页面、搜索和 FAQ 结构化数据都从这里读取。
// 每条 id 都是可分享的锚点（/help#id 会自动展开对应问题），改名前先确认没有外部链接在用。

export type HelpLink = { href: string; label: string };
export type HelpItem = { id: string; question: string; answer: string[]; links?: HelpLink[] };
export type HelpSection = { id: string; title: string; items: HelpItem[] };

export const helpSections: HelpSection[] = [
  {
    id: "before",
    title: "购买前",
    items: [
      {
        id: "how-to-buy",
        question: "「自助购买」和「客服定制」有什么区别？",
        answer: [
          "标有「自助购买」的商品可以直接点「立即购买」：邮箱登录、确认金额、付款，全程自助完成。",
          "标有「客服定制」的商品，请点「咨询购买」，通过微信或 Telegram 联系客服，确认套餐、充值方式和交付安排后再购买。",
          "不同商品的适用条件与售后说明，以对应商品详情及客服确认为准。",
        ],
      },
      {
        id: "account-login",
        question: "需要先注册账号吗？",
        answer: [
          "不需要单独注册。用常用邮箱获取验证码登录，首次验证后会自动创建账号。",
          "网站订单会绑定下单时使用的邮箱，之后用同一邮箱登录就能找回订单。",
        ],
      },
      {
        id: "otp-missing",
        question: "收不到登录验证码怎么办？",
        answer: ["先确认邮箱填写正确，再检查垃圾邮件。稍后重试仍未收到时，可通过右上角「客服」联系我们。"],
      },
      {
        id: "out-of-stock",
        question: "商品显示缺货，还能购买吗？",
        answer: ["缺货商品暂时无法自助下单。可以稍后查看库存，或联系客服咨询补货情况。"],
      },
    ],
  },
  {
    id: "payment",
    title: "付款",
    items: [
      {
        id: "payment-methods",
        question: "支持哪些付款方式？",
        answer: [
          "支持微信和 USDT（BEP20 / TRC20），以下单页和收银台实际提供的方式为准。有优惠码可以在下单页先填写。",
          "请在收银台倒计时结束前完成付款。付款后保留页面等待到账确认，不需要重复下单。",
        ],
      },
      {
        id: "no-card-key",
        question: "付款后没有看到卡密，正常吗？",
        answer: [
          "正常。本站商品付款后卡密自动与订单关联，不向买家展示：Plus 在订单页点击「立即充值」即可，充值成功后显示「已兑换」；Codex 接码在订单页点击「立即接码」；Pro 等客服代充商品请联系客服，提供订单号和要充值的账号邮箱，由客服为你充值。",
          "其他商品按订单交付说明使用。",
        ],
      },
    ],
  },
  {
    id: "recharge",
    title: "充值",
    items: [
      {
        id: "membership-expiry",
        question: "会员还没到期，能提前充值吗？",
        answer: [
          "不能。本站自助充值暂不覆盖或叠加已有会员，提前充值不能保证顺延。即使只剩最后一天，也请等目标 ChatGPT 账号实际恢复为免费版，再复制最新 Session 提交。",
          "可以先在 ChatGPT 中查看当前套餐，或用本站「账号检测」做基础判断。其他套餐或升级需求，请按商品说明联系客服确认。",
        ],
        links: [{ href: "/account-check", label: "检测账号" }],
      },
      {
        id: "paid-before-expiry",
        question: "已经付款了，但会员还没到期，怎么办？",
        answer: [
          "先等待账号恢复免费版，无需重复购买。届时用下单邮箱登录「我的订单」，打开原来的已付款、未兑换订单，点击「立即充值」，重新复制最新 Session 并核对目标邮箱。",
          "若订单有有效期限制，请以商品说明为准；接近限制时联系客服。",
        ],
        links: [{ href: "/orders", label: "我的订单" }],
      },
      {
        id: "still-member",
        question: "已经到了预计到期那天，为什么还提示已有会员？",
        answer: [
          "到期日期不代表当天零点就恢复免费版，请以 ChatGPT 实际显示的套餐状态为准。仍有会员时先不要反复提交。",
          "恢复免费版后重新复制最新 Session；仍被拦截时，带上订单号和错误提示截图联系客服。不要发送完整 Session 或登录凭证。",
        ],
      },
      {
        id: "how-to-recharge",
        question: "付款后怎么充值？",
        answer: [
          "在订单详情点击「立即充值」，页面会自动选中这笔订单。卡密已与订单关联，无需复制或填写。",
          "先在同一浏览器登录目标 ChatGPT 账号，打开登录信息页面，复制完整 Session 粘贴回本站，再核对目标邮箱。充值邮箱可以与商城邮箱不同，提交后不能修改。",
          "提交后留在页面等待结果，显示「已兑换」即充值成功。超时或报错时先查询原单并联系客服，不要重复提交；也不要把登录信息发给他人或公开截图。",
        ],
      },
      {
        id: "account-check",
        question: "账号检测通过，就一定能充值成功吗？",
        answer: [
          "不是。基础检测只根据你粘贴的 Session 判断套餐和账号类型，不查询准确到期日，也不能保证登录凭证有效或通道一定受理。",
          "最终以充值通道的校验结果为准；「暂时无法判断」也不等于账号一定不能充值。",
        ],
        links: [{ href: "/account-check", label: "检测账号" }],
      },
    ],
  },
  {
    id: "orders",
    title: "订单与售后",
    items: [
      {
        id: "find-orders",
        question: "怎么找回之前购买的订单？",
        answer: [
          "使用下单时的同一邮箱登录「我的订单」，可以继续支付、进入充值或查看充值结果。",
          "支持本站充值的未兑换订单可继续充值，已兑换订单可查看充值结果；其他商品可在订单详情查看交付内容和使用说明。",
        ],
        links: [{ href: "/orders", label: "我的订单" }],
      },
      {
        id: "older-than-7-days",
        question: "订单超过 7 天了，还能充值吗？",
        answer: [
          "可以。充值页默认只展示最近 7 天的订单，点击「超过一周？前往兑换」进入历史订单充值页，或从「我的订单」打开原订单。",
          "7 天只是列表筛选范围，不是订单或卡密有效期；具体有效期请查看商品说明。",
        ],
        links: [{ href: "/recharge/history", label: "历史订单兑换" }],
      },
      {
        id: "after-sales",
        question: "遇到问题怎么联系售后？",
        answer: [
          "通过右上角「客服」联系我们，带上订单号和错误提示截图能处理得更快。请不要发送完整 Session 或登录凭证。",
          "各商品的售后范围以商品详情说明为准。",
        ],
      },
    ],
  },
];

// 顶部「大家常问」快捷入口：点击直接展开对应问题。
export const popularQuestions: { id: string; label: string }[] = [
  { id: "membership-expiry", label: "会员没到期" },
  { id: "how-to-recharge", label: "怎么充值" },
  { id: "find-orders", label: "找回订单" },
  { id: "otp-missing", label: "收不到验证码" },
];
