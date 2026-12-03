"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button, Card, Spinner } from "@heroui/react";
import { ArrowRight, Check, CircleCheck, Clock3, ExternalLink, KeyRound, ShieldCheck } from "lucide-react";
import { parseSession, type RechargeChoice, type RechargeScope, type RechargeView } from "@/lib/recharge/policy";
import { CustomerService } from "@/components/CustomerService";

const stateLabels: Record<RechargeView["state"],string> = {
  submitting:"正在提交",pending:"排队中",processing:"充值中",unknown:"等待确认",retryable:"等待重试",blocked:"需要协助",succeeded:"已兑换",failed:"本次未成功",
};
// The submit returns once the channel accepts the order (the server caps its supplier call at
// 12 s; ~2–3 s in practice). The recharge itself (often about a minute) is followed by polling,
// so this only bounds a dead connection. On timeout the page checks the original order instead
// of guessing, and only offers a resubmit when the server confirms nothing was created.
const SUBMIT_TIMEOUT_MS=45000;
async function jsonResponse(response: Response) {
  const data = await response.json();
  if(!response.ok) throw new Error(data.error ?? "服务暂不可用，请稍后重试");
  return data;
}

export function RechargeWorkspace({ initialOrderId, scope }: { initialOrderId:string; scope:RechargeScope }) {
  const [items,setItems]=useState<RechargeChoice[]|null>(null);
  const [selected,setSelected]=useState(initialOrderId);
  const [error,setError]=useState("");
  const [reload,setReload]=useState(0);
  const [page,setPage]=useState(0);
  const [hasMore,setHasMore]=useState(false);
  const [loadingMore,setLoadingMore]=useState(false);
  const [moreError,setMoreError]=useState("");
  const history=scope==="history";
  const updateRecord=useCallback((id:string,value:RechargeView)=>setItems(current=>current?.map(item=>item.id===id?{...item,recharge:value}:item)??null),[]);
  useEffect(()=>{
    let active=true;
    fetch(`/api/recharge/orders?scope=${scope}&order=${initialOrderId}`,{cache:"no-store"}).then(jsonResponse).then(data=>{
      if(!active)return;
      setItems(data.items);setError("");setHasMore(data.hasMore);setPage(0);
      setSelected(previous=>initialOrderId ? initialOrderId : data.items.some((i:RechargeChoice)=>i.id===previous) ? previous : data.items[0]?.id ?? "");
    }).catch(e=>{if(active)setError(e instanceof Error ? e.message : "加载失败");});
    return()=>{active=false;};
  },[reload,scope,initialOrderId]);
  async function loadMore() {
    if(loadingMore)return;
    setLoadingMore(true);setMoreError("");
    try {
      const data=await fetch(`/api/recharge/orders?scope=${scope}&page=${page+1}`,{cache:"no-store"}).then(jsonResponse);
      setItems(current=>[...new Map([...(current??[]),...data.items].map((item:RechargeChoice)=>[item.id,item])).values()]);
      setSelected(current=>current||data.items[0]?.id||"");setPage(p=>p+1);setHasMore(data.hasMore);
    }catch(e){setMoreError(e instanceof Error?e.message:"加载失败，请重试");}
    finally{setLoadingMore(false);}
  }
  if(error)return <Card className="p-8"><p role="alert" className="text-sm text-danger">{error}</p><Button className="mt-5 w-fit" variant="secondary" onPress={()=>setReload(n=>n+1)}>重新加载</Button></Card>;
  if(!items)return <Card className="flex flex-row items-center gap-3 p-8 text-sm text-muted"><Spinner size="sm"/>正在读取你的充值订单…</Card>;
  if(!items.length&&!hasMore&&!initialOrderId)return <Card className="items-center border border-dashed border-border p-10 text-center shadow-none"><KeyRound className="text-muted" size={28}/><h2 className="mt-4 text-lg font-semibold">{history?"还没有可充值的历史订单":"近 7 天暂无可充值订单"}</h2><p className="mt-2 max-w-sm text-sm leading-7 text-muted">{history?"支持本站购买并已发卡的 ChatGPT Plus 卡充和 iOS 商品。":"这里只显示付款时间在近 7 天内的适用订单。更早购买但尚未兑换的卡密，请前往历史订单充值。"}</p><Link href={history?"/":"/recharge/history"} className="mt-5 inline-flex items-center gap-2 text-sm text-accent">{history?"去选择商品":"前往历史订单充值"}<ArrowRight size={16}/></Link></Card>;
  const order=items.find(i=>i.id===selected);
  return <div className="grid items-start gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
    <aside className="rounded-2xl border border-border bg-surface p-4">
      <div className="mb-4 flex items-center justify-between px-1"><h2 className="text-sm font-semibold">{history?"选择历史订单":"选择近 7 天订单"}</h2><span className="text-xs text-muted">{items.length} 笔</span></div>
      <div className="flex max-h-80 flex-col gap-2 overflow-y-auto lg:max-h-[540px]" role="group" aria-label="充值订单">
        {items.map(item=><button key={item.id} type="button" aria-pressed={item.id===selected} disabled={false} onClick={()=>setSelected(item.id)} className={`rounded-xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${item.id===selected ? "border-accent/40 bg-accent/5":"border-transparent hover:bg-surface-secondary"}`}>
          <span className="flex items-start justify-between gap-2 text-sm font-medium">{item.productName}{item.id===selected&&<Check size={16} className="shrink-0 text-accent"/>}</span>
          <span className="mt-2 block break-all font-mono text-[10px] text-muted">{item.orderNo}</span>
          {item.paidAt&&<span className="mt-2 block text-[10px] text-muted">购买于 {new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(item.paidAt))}</span>}
          <span className="mt-3 block text-xs text-muted">{item.recharge ? stateLabels[item.recharge.state] : "已付款 · 可提交充值"}</span>
        </button>)}
      </div>
      {!items.length&&<p className="p-3 text-xs leading-6 text-muted">当前批次没有适用订单，可继续加载更早的订单。</p>}
      {hasMore&&<Button variant="secondary" className="mt-3 w-full" onPress={loadMore} isDisabled={loadingMore}>{loadingMore?"正在加载…":"加载更多订单"}</Button>}
      {moreError&&<p role="alert" className="mt-3 text-xs text-danger">{moreError}</p>}
      <p className="mt-4 px-1 text-xs leading-6 text-muted">{history?"显示当前账号已付款并发卡的适用历史订单，不限购买时间。":"仅显示当前账号近 7 天付款并发卡的适用订单；更早的订单请前往历史订单充值。"}已经在其他网站用过的卡密，请勿再次提交。</p>
    </aside>
    {order?<RechargeForm key={order.id} order={order} onResult={updateRecord}/>:<Card className="p-8"><p className="text-sm leading-7 text-muted">{initialOrderId?"未找到指定的可充值订单。请确认登录的是购买账号，或从左侧选择其他订单。":"请从左侧选择可充值订单。"}</p></Card>}
  </div>;
}

function RechargeForm({order,onResult}:{order:RechargeChoice;onResult:(id:string,value:RechargeView)=>void}) {
  const [session,setSession]=useState("");
  const [email,setEmail]=useState("");
  const [consent,setConsent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [record,setRecord]=useState(order.recharge);
  const [uncertain,setUncertain]=useState(false);
  const [notice,setNotice]=useState("");
  const [waitUntil,setWaitUntil]=useState(0);
  const [now,setNow]=useState(()=>Date.now());
  const terminal=record?.confirmed && (record.state==="succeeded"||record.state==="failed");
  const retryable=record?.state==="retryable"&&!record.stopped;
  const polling=Boolean((record&&!terminal&&!record.stopped&&!["blocked","retryable"].includes(record.state))||uncertain);
  useEffect(()=>{
    if(!retryable)return;
    const timer=setInterval(()=>setNow(Date.now()),1000);
    return()=>clearInterval(timer);
  },[retryable]);
  useEffect(()=>{
    if(!polling)return;
    let active=true,attempts=0;
    const deadline=Date.now()+300000;
    let timer:ReturnType<typeof setTimeout>;
    async function poll() {
      if(!active)return;
      attempts++;
      let delay=15;
      try {
        const response=await fetch(`/api/recharge/orders/${order.id}`,{cache:"no-store"});
        const data=await response.json();
        if(!active)return;
        // After an interrupted submit, a missing ledger row is a definite answer: the server writes the
        // row before it calls the provider, so nothing was sent. Hand the form back for a resubmit;
        // recharge_begin still dedupes if the interrupted request lands late.
        if(!record&&response.status===404&&data?.code==="RECHARGE_NOT_FOUND"){
          setUncertain(false);setConsent(false);setError("");
          setNotice("本站已核对：上次提交没有生成充值单，也没有发送给充值通道，卡密未被使用。请再次核对账号，勾选确认后重新提交。");
          return;
        }
        if(!response.ok)throw new Error(data?.error ?? "服务暂不可用，请稍后重试");
        const value=data as RechargeView;
        setRecord(value);onResult(order.id,value);setUncertain(false);setError("");
        if(value.state!=="retryable")setSession("");
        delay=value.nextPollSeconds;
        // The next render starts its timer from the server-enforced next_poll_at.
        return;
      }catch(e){
        if(!active)return;
        setError(e instanceof Error ? e.message : "查询暂不可用，请保留订单号联系客服");
      }
      if(attempts<20&&Date.now()<deadline)timer=setTimeout(poll,delay*1000);
      else {setUncertain(false);setSession("");setError("暂时无法确认充值结果，请保存订单号联系客服，不要重复充值");}
    }
    timer=setTimeout(poll,Math.min(record?.nextPollSeconds ?? 15,300)*1000);
    return()=>{active=false;clearTimeout(timer);};
  },[order.id,record,polling,onResult]);

  function preview() {
    try {const parsed=parseSession(session);setEmail(parsed.email);setConsent(false);setError("");setNotice("");}
    catch(e){setError(e instanceof Error?e.message:"登录信息无效");}
  }
  async function submit() {
    if(busy||!consent||!email)return;
    setBusy(true);setError("");setNotice("");
    let responseUncertain=true;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),SUBMIT_TIMEOUT_MS);
    try {
      const response=await fetch(`/api/recharge/orders/${order.id}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({session,confirmedEmail:email,consent:true}),signal:controller.signal});
      const data=await response.json();
      responseUncertain=response.status>=500;
      if(!response.ok) {
        // Keep the Session in memory only until the status check settles, so a confirmed
        // "never submitted" can be resubmitted without leaving the page.
        if(response.status>=500)setUncertain(true);
        throw new Error(data.error??"提交暂不可用，请查询原单");
      }
      const result=data as RechargeView;
      setRecord(result);onResult(order.id,result);setWaitUntil(Date.now()+result.nextPollSeconds*1000);
      if(result.state!=="retryable")setSession("");
    }catch(e){
      // A disconnected browser cannot know whether the server sent the request.
      if(responseUncertain)setUncertain(true);
      // Network drops, our timeout and non-JSON gateway pages only carry browser wording;
      // the status panel already says the original order is being checked.
      setError(e instanceof Error&&e.name==="Error"?e.message:responseUncertain?"":"网络中断，请查询原单，避免重复充值");
    }finally{clearTimeout(timer);setBusy(false);}
  }

  if(record||uncertain)return <Card className="overflow-hidden p-0">
    <div className="border-b border-border p-6 sm:p-8">
      <div className={`mb-5 flex size-12 items-center justify-center rounded-2xl ${record?.state==="succeeded" ? "bg-success/10 text-success":"bg-accent/10 text-accent"}`}>{record?.state==="succeeded" ? <CircleCheck size={25}/>:<Clock3 size={25}/>}</div>
      <h2 className="text-xl font-semibold">{record ? stateLabels[record.state]:"正在核对提交结果"}</h2>
      <p className="mt-3 text-sm leading-7 text-muted" role="status" aria-live="polite">{record?.message??"提交响应中断，正在查询原充值单。请保留本页，不要重复充值。"}</p>
      <dl className="mt-6 space-y-3 rounded-xl bg-surface-secondary p-4 text-sm"><div className="flex flex-wrap justify-between gap-2"><dt className="text-muted">充值账号</dt><dd className="break-all font-medium">{record?.email??email}</dd></div><div className="flex flex-wrap justify-between gap-2"><dt className="text-muted">充值单号</dt><dd className="break-all font-mono text-xs">{record?.providerOrderId??`SJ-${order.id.replaceAll("-","")}`}</dd></div></dl>
      {record?.stopped&&!terminal&&<p className="mt-4 rounded-xl bg-warning/10 p-4 text-sm leading-7">本次自动等候已结束，结果未确认不代表失败。充值单号已保留，请联系客服核对，不要另开新单或在其他网站重复充值。</p>}
      {polling&&<p className="mt-4 flex items-center gap-2 text-xs text-muted"><Spinner size="sm"/>系统按通道要求查询，至少间隔 15 秒，最多等候 5 分钟。</p>}
      {retryable&&<div className="mt-5"><Button onPress={submit} isDisabled={busy||!session||now<waitUntil}>{busy?"正在重试…":now<waitUntil?`请等待 ${Math.ceil((waitUntil-now)/1000)} 秒`:"用原内容重试"}</Button>{!session&&<p className="mt-2 text-xs leading-6 text-muted">登录信息未保存在本站。页面刷新后无法重发原内容，请联系客服核对。</p>}</div>}
      {error&&<p className="mt-4 text-sm text-danger" role="alert">{error}</p>}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 p-5"><Link href={`/order/${order.id}`} className="text-sm text-muted hover:text-foreground">返回购买订单 →</Link><CustomerService/></div>
    {record&&(record.requestId||record.errorCode||record.httpStatus)&&<details className="border-t border-border px-5 py-3 text-xs text-muted"><summary className="cursor-pointer">客服核对信息</summary><p className="mt-2 break-all font-mono">HTTP {record.httpStatus??"未知"} · {record.errorCode??"—"} · 请求 {record.requestId??"—"}</p></details>}
  </Card>;

  return <Card className="overflow-hidden p-0">
    <div className="border-b border-border px-6 py-5 sm:px-8"><div className="flex items-center gap-2 text-xs text-muted"><span className="text-accent">01 选择订单</span><ArrowRight size={12}/><span className={!email?"font-medium text-foreground":""}>02 填写账号</span><ArrowRight size={12}/><span className={email?"font-medium text-foreground":""}>03 确认充值</span></div></div>
    <div className="p-6 sm:p-8">
      <h2 className="text-xl font-semibold">{email?"确认你的充值账号":"为你的 ChatGPT 账号充值"}</h2>
      <p className="mt-2 text-sm leading-7 text-muted">{email?"请仔细核对以下邮箱，提交后不能改成其他账号。":"卡密已从订单自动关联。请在同一浏览器登录要充值的 ChatGPT 账号，再复制完整登录信息。"}</p>
      {notice&&<p role="status" className="mt-5 rounded-xl bg-warning/10 p-4 text-sm leading-7">{notice}</p>}
      {!email ? <>
        <a href="https://chatgpt.com/api/auth/session" target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex items-center gap-2 rounded-xl border border-border px-4 py-3 text-sm hover:bg-surface-secondary">打开 ChatGPT 登录信息页面<ExternalLink size={14}/></a>
        <label htmlFor="recharge-session" className="mb-2 mt-6 block text-sm font-medium">完整 Session JSON</label>
        <textarea id="recharge-session" value={session} onChange={e=>{setSession(e.target.value);setError("");}} spellCheck={false} autoComplete="off" maxLength={49152} rows={8} placeholder={'粘贴 Session 页面的全部内容（包括 user、accessToken 等字段）'} className="w-full resize-y rounded-xl border border-border bg-background p-4 font-mono text-xs leading-6 outline-none focus:border-accent focus:ring-2 focus:ring-accent/15"/>
        <p className="mt-2 flex items-start gap-2 text-xs leading-6 text-muted"><ShieldCheck size={14} className="mt-1 shrink-0"/>Session 包含账号登录凭证，请勿发送到聊天、截图或公开页面。</p>
        <Button className="mt-6" onPress={preview} isDisabled={!session.trim()}>下一步，核对邮箱<ArrowRight size={15}/></Button>
      </> : <>
        <div className="mt-6 rounded-2xl border border-accent/25 bg-accent/5 p-5"><p className="text-xs text-muted">将充值到这个 ChatGPT 账号</p><p className="mt-2 break-all text-xl font-semibold">{email}</p><p className="mt-3 text-xs leading-6 text-muted">此邮箱可以与商城登录邮箱不同，请确认是你自己的目标账号。</p></div>
        <label className="mt-6 flex cursor-pointer items-start gap-3 text-sm leading-7"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} className="mt-1.5 size-4 shrink-0 accent-accent"/><span>我确认目标邮箱正确、卡密未在其他渠道使用、账号不属于团队/企业且没有需要续费或覆盖的现有会员，并同意将本次卡密和完整登录信息发送给鸿运充值服务完成充值。</span></label>
        <p className="mt-3 text-xs leading-6 text-muted">本站不保存 Session 正文，只保存充值单号、目标邮箱和处理结果。已有会员、续费或账号状态不确定时，请先联系客服。</p>
        <div className="mt-6 flex flex-wrap gap-3"><Button onPress={submit} isDisabled={!consent||busy}>{busy?"正在提交…":"确认账号，开始充值"}</Button><Button variant="secondary" onPress={()=>{setEmail("");setConsent(false);}} isDisabled={busy}>返回修改</Button></div>
      </>}
      {error&&<p className="mt-4 text-sm text-danger" role="alert">{error}</p>}
    </div>
    <div className="flex items-center justify-between border-t border-border bg-surface-secondary/50 px-6 py-4 text-xs text-muted"><span>{order.product==="chatgpt_card"?"信用卡充值通道":"iOS 充值通道"} · 以卡密对应套餐为准</span><CustomerService/></div>
  </Card>;
}
