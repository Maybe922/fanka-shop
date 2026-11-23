"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Modal } from "@heroui/react";
import { ArrowRight, Check, CircleCheck, Clock3, ExternalLink, Pause, Play, ShieldCheck } from "lucide-react";
import { PaymentIcon } from "@/components/PaymentIcon";
import { site } from "@/lib/site";
import shared from "./purchase-demo.module.css";
import styles from "./tutorial.module.css";

type Method = "wechat" | "usdt_bep20" | "usdt_trc20";
const chapters = [
  { label: "选择商品", page: "商品目录", title: "选好商品，点击「立即购买」", action: "选择有库存、支持本站充值的商品。", detail: "标有「客服定制」的商品请点「咨询购买」，先与客服确认。", seconds: 10 },
  { label: "邮箱登录", page: "登录 / 注册", title: "用常用邮箱登录商城", action: "填写邮箱，按提示完成安全验证，点击「获取验证码」。", detail: "填写邮件里的 6 位验证码，再点击「登录」。已经登录的用户会直接进入商品购买页。", seconds: 14 },
  { label: "确认订单", page: "商品购买页", title: "核对商品，选择支付方式", action: "确认商品、金额和支付方式，再点击「立即下单」。", detail: "有优惠码可先填写。微信或 USDT 以页面实际提供的方式为准；下单后进入收银台。", seconds: 12 },
  { label: "完成付款", page: "收银台", title: "按收银台提示完成付款", action: "核对金额后付款，保留页面并等待到账确认。", detail: "请在倒计时结束前完成支付。付款后无需重复下单，确认到账后会自动进入订单详情。", seconds: 14 },
  { label: "立即充值", page: "订单详情", title: "付款成功，点击「立即充值」", action: "在订单详情中找到「支付成功」，点击下方的「立即充值」。", detail: "卡密已与订单关联，无需复制或填写。付款完成后，还需要继续完成账号充值。", seconds: 10 },
  { label: "核对订单", page: "历史订单充值", title: "确认选中的是要兑换的订单", action: "从订单详情进入时，页面会自动选中对应订单。", detail: "也可从顶部「充值」进入近 7 天订单；更早的订单点击「超过一周？前往兑换」。使用购买时的邮箱登录商城。", seconds: 14 },
  { label: "填写账号", page: "本站充值 · 填写账号", title: "登录 ChatGPT，再复制完整登录信息", action: "先在同一浏览器登录目标 ChatGPT 账号，再点「打开 ChatGPT 登录信息页面」。", detail: "复制打开页面的全部 JSON，回到本站粘贴到「完整 Session JSON」，点击「下一步，核对邮箱」。不要将登录信息发给他人或公开截图。", seconds: 22 },
  { label: "确认充值", page: "本站充值 · 确认账号", title: "核对目标邮箱，阅读并勾选确认", action: "确认邮箱正确、满足页面条件并同意说明后，点击「确认账号，开始充值」。", detail: "充值邮箱可以与商城邮箱不同，提交后不能修改。邮箱不对请点「返回修改」；已有会员、续费或账号状态不确定时，先联系客服。", seconds: 20 },
  { label: "等待结果", page: "本站充值 · 处理进度", title: "提交后留在页面，等待处理结果", action: "页面会显示充值进度，并自动查询结果。", detail: "排队中、充值中或等待确认都不代表已完成。超时、报错或等待结束时，先查询原单并联系客服，不要重复提交。", seconds: 12 },
  { label: "兑换完成", page: "本站充值 · 结果 / 我的订单", title: "看到「已兑换」，即可查看充值结果", action: "充值成功后，订单显示「已兑换」，入口变为「查看充值结果」。", detail: "同一订单不能重复充值。可回到 ChatGPT 刷新并检查订阅状态；需要帮助时，保留订单号联系客服。", seconds: 12 },
];
const PHOTO_ROOT = "https://dtetbnnhdldloetfdakr.supabase.co/storage/v1/object/public/product-images/nature-subjects-20261016/";
const SESSION_EXAMPLE = '{\n  "user": { "email": "chatgpt@example.invalid" },\n  "accessToken": "DEMO-NOT-A-REAL-TOKEN"\n}';
const CONSENT = "我确认目标邮箱正确、卡密未在其他渠道使用、账号不属于团队/企业且没有需要续费或覆盖的现有会员，并同意将本次卡密和完整登录信息发送给鸿运充值服务完成充值。";

function Action({ children, secondary = false }: { children: React.ReactNode; secondary?: boolean }) {
  return <div className={secondary ? styles.secondaryAction : styles.action}>{children}</div>;
}
function Methods({ method, onChange }: { method: Method; onChange: (method: Method) => void }) {
  return <div className={styles.methods} role="group" aria-label="演示支付方式">{(["wechat", "usdt_bep20", "usdt_trc20"] as Method[]).map(value => <button key={value} type="button" aria-pressed={method === value} onClick={() => onChange(value)}><PaymentIcon method={value}/><span>{value === "wechat" ? "微信" : value === "usdt_bep20" ? "USDT · BEP20" : "USDT · TRC20"}</span></button>)}</div>;
}
function OrderChoice({ success = false }: { success?: boolean }) {
  return <aside className={styles.orderList}><h3>选择历史订单</h3><div className={styles.selectedOrder}><strong>ChatGPT Plus 卡充 <Check size={16}/></strong><code>DEMO-ORDER</code><span>{success ? "已兑换" : "已付款 · 可提交充值"}</span></div><p>仅显示本人已付款的适用订单。</p></aside>;
}
function RechargeScene({ step }: { step: number }) {
  return <div className={styles.recharge}>
    {step === 5 && <div className={styles.rechargeHeading}><div><small>RECHARGE HISTORY</small><h3>历史卡密，继续在本站充值。</h3></div><span className={styles.linkLabel}>返回近 7 天订单 →</span></div>}
    <div className={styles.rechargeGrid}><OrderChoice success={step === 9}/><div className={styles.formPanel}>
      {step < 8 ? <><div className={styles.formSteps}><span>01 选择订单</span><span>02 填写账号</span><span>03 确认充值</span></div><div className={styles.formBody}>
        <h3>{step === 7 ? "确认你的充值账号" : "为你的 ChatGPT 账号充值"}</h3>
        <p>{step === 7 ? "请仔细核对以下邮箱，提交后不能改成其他账号。" : "卡密已从订单自动关联。请在同一浏览器登录要充值的 ChatGPT 账号，再复制完整登录信息。"}</p>
        {step === 7 ? <><div className={styles.email}><small>将充值到这个 ChatGPT 账号</small><strong>chatgpt@example.invalid</strong><span>此邮箱可以与商城登录邮箱不同，请确认是你自己的目标账号。</span></div><div className={styles.consent}><span aria-hidden="true">☑</span><p>{CONSENT}</p></div><p className={styles.muted}>本站不保存 Session 正文，只保存充值单号、目标邮箱和处理结果。</p><div className={styles.actionRow}><Action>确认账号，开始充值</Action><Action secondary>返回修改</Action></div></> : <>
          <div className={step === 6 ? styles.highlight : undefined}><Action secondary>打开 ChatGPT 登录信息页面 <ExternalLink size={15}/></Action></div>
          <div className={styles.fieldLabel}>完整 Session JSON</div><pre className={styles.session}>{step === 6 ? SESSION_EXAMPLE : "粘贴 Session 页面的全部内容（包括 user、accessToken 等字段）"}</pre>
          <p className={styles.credential}><ShieldCheck size={15}/>Session 包含账号登录凭证，请勿发送到聊天、截图或公开页面。</p>
          <Action>下一步，核对邮箱 <ArrowRight size={15}/></Action>
        </>}
      </div><div className={styles.formFooter}>信用卡充值通道 · 以卡密对应套餐为准 <span>客服</span></div></> : <div className={styles.formBody}>
        {step === 9 ? <CircleCheck className={styles.success} size={32}/> : <Clock3 className={styles.accent} size={32}/>}
        <h3>{step === 9 ? "已兑换" : "充值中"}</h3><p>{step === 9 ? "示例结果：充值成功。" : "示例状态：正在处理充值，请耐心等待。"}</p>
        <dl className={styles.details}><div><dt>充值账号</dt><dd>chatgpt@example.invalid</dd></div><div><dt>充值单号</dt><dd>DEMO-RECHARGE</dd></div></dl>
        {step === 8 ? <p className={styles.credential}>系统按通道要求查询，至少间隔 15 秒，最多等候 5 分钟。</p> : <div className={styles.orderResult}><small>返回「我的订单」后</small><div><strong>ChatGPT Plus 卡充</strong><span className={styles.success}>已兑换</span></div><Action secondary>查看充值结果 <ArrowRight size={15}/></Action></div>}
        <div className={styles.formFooter}><span>返回购买订单 →</span><span>客服</span></div>
      </div>}
    </div></div>
  </div>;
}
function Scene({ step, method, onMethod }: { step: number; method: Method; onMethod: (method: Method) => void }) {
  const wechat = method === "wechat";
  const network = method === "usdt_bep20" ? "BEP20（BSC）" : "TRC20（TRON）";
  return <section className={styles.screen} aria-label={`教程画面：${chapters[step].label}`}>
    <div className={styles.screenBar}><span className={styles.brand}>{/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={site.logoUrl} alt="" width="22" height="22"/>双吉AI</span><span>{chapters[step].page}</span><small>操作示意 · 虚构数据</small></div>
    <div className={styles.screenBody}>
      {step === 0 && <div className={styles.catalog}><h3>AI 订阅，按需选择</h3><div className={styles.catalogTabs}><strong>全部商品</strong><span>自助购买</span><span>客服定制</span></div><div className={styles.products}>
        <div className={styles.product}>{/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${PHOTO_ROOT}plus-card-v1.webp`} alt="ChatGPT Plus 商品封面"/><div className={styles.productBody}><div className={styles.productMeta}><span>自助购买</span><span className={styles.success}>有库存</span></div><h3>ChatGPT Plus 卡充</h3><p>付款确认后自动发卡，使用指引随订单提供。</p><Action>立即购买 <ExternalLink size={15}/></Action></div></div>
        <div className={`${styles.product} ${styles.secondaryProduct}`}>{/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${PHOTO_ROOT}pro-100-ios-v1.webp`} alt="ChatGPT Pro 商品封面"/><div className={styles.productBody}><div className={styles.productMeta}><span>客服定制</span><span>咨询套餐</span></div><h3>ChatGPT Pro</h3><p>联系人工客服，确认套餐与交付方式。</p><Action secondary>咨询购买</Action></div></div>
      </div></div>}
      {step === 1 && <div className={styles.login}><h3>登录 / 注册</h3><p>邮箱验证码登录，首次验证后自动创建账号。</p><div className={styles.loginPhases}><div><span className={styles.phase}>先获取验证码</span><div className={styles.fieldLabel}>邮箱</div><div className={styles.input}>buyer@example.invalid</div><p className={styles.muted}>按页面提示完成安全验证</p><Action>获取验证码</Action></div><ArrowRight className={styles.phaseArrow} size={20}/><div><span className={styles.phase}>再填写邮件验证码</span><div className={styles.fieldLabel}>6 位验证码</div><div className={styles.otp}>{Array.from({length:6}, (_,i)=><span key={i}>•</span>)}</div><Action>登录</Action><p className={styles.muted}>← 换个邮箱 / 重新获取</p></div></div></div>}
      {step === 2 && <div className={styles.checkout}><div><h3>ChatGPT Plus 卡充</h3><p>请先阅读商品购买说明，确认套餐及适用条件。</p><div className={styles.noteBox}>示意中隐藏价格，请在实际页面核对应付金额。</div></div><div className={styles.checkoutCard}><h3>订单信息</h3><div className={styles.input}>优惠码（选填）</div><div className={styles.fieldLabel}>支付方式</div><Methods method={method} onChange={onMethod}/><p>{wechat ? "使用微信扫码付款。" : `使用 ${network} 网络，准确金额以下单后收银台为准。`}</p><Action>立即下单 <ArrowRight size={15}/></Action><p className={styles.muted}>下单后进入收银台，请在 20 分钟内完成支付</p></div></div>}
      {step === 3 && <div className={styles.payment}><h3>{wechat ? "微信扫码支付" : "USDT 支付"}</h3><p>ChatGPT Plus 卡充</p><div className={styles.amount}>以收银台金额为准</div><div className={styles.payCard}>{wechat ? <div className={styles.qr}><PaymentIcon method="wechat"/><strong>支付二维码区域</strong><small>操作示意，不可扫码</small></div> : <><div className={styles.noteBox}>收款网络：{network}</div><div className={styles.input}>从实际收银台复制完整收款地址</div><p>到账数量须与应付数量完全一致，包括末尾小数位。</p></>}<p><Clock3 size={15}/> 剩余时间以收银台倒计时为准</p><div className={styles.success}>付款后请耐心等待</div></div><small>订单号 DEMO-ORDER</small></div>}
      {step === 4 && <div className={styles.delivery}><span className={styles.phase}>订单详情 · DEMO-ORDER</span><h3>ChatGPT Plus 卡充</h3><div className={styles.paidCard}><strong className={styles.success}>支付成功</strong><p>订单已准备好，点击下方按钮，确认要充值的 ChatGPT 账号后即可提交。</p><Action>立即充值</Action><p className={styles.muted}>已经充值的订单可进入查看结果，请勿重复兑换。</p></div></div>}
      {step >= 5 && <RechargeScene step={step}/>}
    </div>
  </section>;
}

export function PurchaseDemo({ compact = false, compactLabel = "看购买演示" }: { compact?: boolean; compactLabel?: string }) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [open,setOpen] = useState(false);
  const [active,setActive] = useState(0);
  const [playing,setPlaying] = useState(false);
  const [elapsed,setElapsed] = useState(0);
  const [method,setMethod] = useState<Method>("wechat");
  const [directoryOpen,setDirectoryOpen] = useState(false);
  const chapter = chapters[active];
  const last = active === chapters.length-1;
  useEffect(() => {
    if (!open || !playing) return;
    let previous = performance.now();
    let seconds = 0;
    const timer = setInterval(() => {
      const now = performance.now();
      seconds += Math.min((now-previous)/1000,0.5);
      previous = now;
      if (seconds >= chapters[active].seconds) {
        setElapsed(0);
        bodyRef.current?.scrollTo({top:0});
        if (active === chapters.length-1) setPlaying(false);
        else setActive(value=>value+1);
      } else setElapsed(seconds);
    },100);
    return () => clearInterval(timer);
  },[open,playing,active]);
  useEffect(() => {
    const pause = () => { if(document.hidden) setPlaying(false); };
    document.addEventListener("visibilitychange",pause);
    return () => document.removeEventListener("visibilitychange",pause);
  },[]);
  function navigate(step:number) {setActive(step);setElapsed(0);setPlaying(false);setDirectoryOpen(false);bodyRef.current?.scrollTo({top:0});}
  function changeOpen(value:boolean) {setOpen(value);setPlaying(false);setElapsed(0);if(value){setActive(0);setDirectoryOpen(false);}}
  return <Modal isOpen={open} onOpenChange={changeOpen}>
    <Button variant="ghost" className={compact ? shared.compactTrigger : shared.featureTrigger} aria-label="观看购买充值完整教程"><span className={shared.triggerPlay}><Play size={19}/></span><span className={shared.triggerText}>{!compact&&<small>第一次购买？从选购到充值，一步步看懂</small>}<strong>{compact ? compactLabel : "购买与充值完整教程"}</strong>{!compact&&<span>选择商品 → 邮箱登录 → 付款 → 本站充值 → 查看结果</span>}</span>{!compact&&<span className={shared.triggerEnd}>打开教程 ↗</span>}</Button>
    <Modal.Backdrop><Modal.Container size="full" placement="center" className={styles.container}><Modal.Dialog className={styles.dialog}>
      <Modal.CloseTrigger aria-label="关闭购买充值教程"/>
      <Modal.Header className={styles.header}><Modal.Heading className={styles.title}>从购买到充值，一步步完成</Modal.Heading><p>共 10 步 · 点击「下一步」慢慢看，也可以自动播放。</p></Modal.Header>
      <Modal.Body ref={bodyRef} className={styles.body}><div className={styles.layout}>
        <aside className={styles.directory}><div className={styles.directoryTitle}>完整流程 <span>{active+1} / {chapters.length}</span></div><button type="button" className={styles.directoryToggle} aria-expanded={directoryOpen} aria-controls="purchase-tutorial-chapters" onClick={()=>setDirectoryOpen(value=>!value)}>第 {active+1} 步 · {chapter.label}<span>{directoryOpen ? "收起目录 −" : "选择步骤 +"}</span></button><nav id="purchase-tutorial-chapters" aria-label="完整教程步骤" className={`${styles.chapterList} ${directoryOpen ? styles.directoryExpanded : ""}`}>{chapters.map((item,index)=><button key={item.label} type="button" aria-current={index===active?"step":undefined} onClick={()=>navigate(index)}><span>{String(index+1).padStart(2,"0")}</span>{item.label}{index===active&&<ArrowRight size={14}/>}</button>)}</nav><p>适用于支持本站充值的商品。其他商品请按交付说明使用。</p></aside>
        <div className={styles.content}><section className={styles.instruction} aria-live="polite" aria-atomic="true"><span className={styles.step}>第 {active+1} 步 / 共 {chapters.length} 步</span><h2>{chapter.title}</h2><p>{chapter.action}</p><p className={styles.explanation}>{chapter.detail}</p></section>
          {active===3&&<div className={styles.demoOptions}><span>选择要查看的付款示意</span><Methods method={method} onChange={value=>{setMethod(value);setPlaying(false);}}/></div>}
          <Scene step={active} method={method} onMethod={value=>{setMethod(value);setPlaying(false);}}/>
          <div className={styles.navigation}><button type="button" className={styles.previous} disabled={active===0} onClick={()=>navigate(active-1)}>← 上一步</button><button type="button" className={styles.autoplay} onClick={()=>{setElapsed(0);if(last&&!playing)setActive(0);setPlaying(value=>!value);}}>{playing?<Pause size={16}/>:<Play size={16}/>}<span>{playing?"暂停播放":"自动播放"}</span></button><button type="button" className={styles.next} onClick={()=>navigate(last?0:active+1)}>{last?"从头再看":"下一步"}<ArrowRight size={16}/></button></div>
          {playing&&<div className={styles.progress} aria-hidden="true"><span style={{width:`${Math.min(100,elapsed/chapter.seconds*100)}%`}}/></div>}
          <p className={styles.disclaimer}>图中为虚构数据，价格已隐藏。观看教程不会下单、付款或消耗卡密。</p>
        </div>
      </div></Modal.Body>
    </Modal.Dialog></Modal.Container></Modal.Backdrop>
  </Modal>;
}
