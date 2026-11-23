"use client";
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {ArrowRight,History,MessageSquare,Phone,RefreshCw,ShieldCheck} from 'lucide-react';
import {SMS_PRODUCT_ID,emptyView,canAllocate,canChange,stateLabel,type SmsView} from '@/lib/sms/policy';
type Order={id:string;number:string;paidAt:string;delivered:boolean;received:boolean};
const primary='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40';
const secondary='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 py-2 text-sm hover:bg-surface-secondary disabled:cursor-not-allowed disabled:opacity-40';
const time=(ms:number)=>{const s=Math.max(0,Math.ceil(ms/1000));return `${Math.floor(s/60).toString().padStart(2,'0')}:${(s%60).toString().padStart(2,'0')}`;};
export function SmsPreview({loggedIn,initialOrder=''}:{loggedIn:boolean;initialOrder?:string}){
 const [history,setHistory]=useState(false),[page,setPage]=useState(0),[orders,setOrders]=useState<Order[]>([]),[more,setMore]=useState(false),[selected,setSelected]=useState(initialOrder),[view,setView]=useState<SmsView>(emptyView),[busy,setBusy]=useState(false),[loading,setLoading]=useState(loggedIn),[error,setError]=useState(''),[copied,setCopied]=useState(''),[now,setNow]=useState(0);
 const current=useRef(selected);
 useEffect(()=>{current.current=selected;},[selected]);
 const inFlight=useRef(false);
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t);},[]);
 useEffect(()=>{
  if(!loggedIn)return;let active=true;
  fetch(`/api/sms/orders?scope=${history?'history':'recent'}&page=${page}${initialOrder?`&order=${encodeURIComponent(initialOrder)}`:''}`,{cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error);if(!active)return;setOrders(d.orders);setMore(d.hasMore);const next=d.orders.some((o:Order)=>o.id===current.current)?current.current:(d.orders.find((o:Order)=>o.delivered&&!o.received)||d.orders[0])?.id||'';if(next!==current.current)setView(emptyView());setSelected(next);setError('');}).catch(e=>{if(active)setError(e.message||'订单加载失败，请刷新重试');}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[loggedIn,history,page,initialOrder]);
 useEffect(()=>{
  if(!selected)return;let active=true;let timer:ReturnType<typeof setTimeout>;
  async function poll(){
   if(inFlight.current){timer=setTimeout(poll,1000);return;}
   inFlight.current=true;let delay=5000;let done=false;
   try{const r=await fetch(`/api/sms/orders/${selected}`,{cache:'no-store'});const d=await r.json();if(!r.ok)throw new Error(d.error);if(active){setView(d);setError('');setOrders(a=>a.map(o=>o.id===selected?{...o,received:d.received}:o));delay=Math.max(5000,d.retryAt-Date.now());done=!d.operation&&d.order?.state==='closed';}}
   catch(e){if(active)setError(e instanceof Error?e.message:'查询失败，将自动重试');delay=15000;}
   finally{inFlight.current=false;if(active&&!done)timer=setTimeout(poll,Math.min(delay,300000));}
  }
  void poll();return()=>{active=false;clearTimeout(timer);};
 },[selected]);
 async function act(action:string){
  if(!selected||inFlight.current||busy)return;const id=selected;inFlight.current=true;setBusy(true);setError('');
  try{const r=await fetch(`/api/sms/orders/${id}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action})});const d=await r.json();if(!r.ok)throw new Error(d.error);if(current.current===id)setView(d);}
  catch(e){if(current.current===id)setError(e instanceof Error?e.message:'操作结果未确认，请等待查询原进度');}
  finally{inFlight.current=false;setBusy(false);}
 }
 async function copy(value:string,label:string){try{await navigator.clipboard.writeText(value);setCopied(label);setTimeout(()=>setCopied(''),1800);}catch{setError('复制失败，请长按号码或验证码复制');}}
 const order=view.order,received=Boolean(order?.messages.length||order?.charged),waiting=order?.state==='waiting',locked=busy||view.operation||now<view.retryAt,activeStep=received?2:order?.phone?1:0;
 function choose(id:string){setView(emptyView());setError('');setSelected(id);}
 return <section className="mx-auto max-w-6xl px-5 py-10 sm:py-14">
  <div className="mb-8 flex flex-wrap items-end justify-between gap-5"><div><p className="mb-3 font-mono text-[10px] tracking-[0.2em] text-accent">SMS VERIFICATION</p><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">拿号码，收验证码<span className="text-accent">。</span></h1><p className="mt-4 max-w-xl text-sm leading-7 text-muted">选择已付款的接码订单，在目标平台发送短信，回到这里查看验证码。<br/>卡密自动关联，无需填写。</p></div><button className={secondary} onClick={()=>{setPage(0);setHistory(!history);}}><History size={16}/>{history?'返回近 7 天订单':'历史接码订单'}<ArrowRight size={15}/></button></div>
  {error&&<p role="alert" className="mb-5 rounded-xl border border-accent/20 bg-accent/5 p-4 text-sm text-accent">{error}</p>}
  <div className="grid items-start gap-5 lg:grid-cols-[290px_minmax(0,1fr)]">
   <aside className="rounded-3xl border border-border bg-surface p-5 sm:p-6"><div className="mb-5 flex justify-between"><h2 className="font-semibold">选择接码订单</h2><span className="text-xs text-muted">{history?'历史订单':'近 7 天'}</span></div>
    {orders.map(o=><button key={o.id} onClick={()=>choose(o.id)} disabled={busy} className={`mb-3 w-full rounded-2xl border p-4 text-left ${selected===o.id?'border-accent/40 bg-accent/5':'border-border hover:bg-background'}`}><p className="text-sm font-semibold">Codex 短信接码（美国 +1）</p><p className="mt-3 break-all font-mono text-xs text-muted">{o.number}</p><p className="mt-3 text-xs text-accent">{!o.delivered?'已付款 · 等待补货':o.received?'已收码 · 查看结果':'已付款 · 可进入接码'}</p></button>)}
    {!orders.length&&<div className="rounded-2xl bg-background p-6 text-center"><MessageSquare size={26} className="mx-auto text-muted"/><p className="mt-4 text-sm">{!loggedIn?'登录后查看你的接码订单':loading?'正在读取订单…':'暂无已付款接码订单'}</p>{!loggedIn&&<Link href={`/login?next=${encodeURIComponent('/sms'+(initialOrder?'?order='+initialOrder:''))}`} className={`${secondary} mt-4`}>登录账户</Link>}</div>}
    {(page>0||more)&&<div className="mt-3 flex justify-between"><button className={secondary} disabled={!page} onClick={()=>setPage(p=>p-1)}>上一页</button><button className={secondary} disabled={!more} onClick={()=>setPage(p=>p+1)}>下一页</button></div>}
    <p className="mt-4 text-xs leading-6 text-muted">默认显示最近 7 天的订单，更早的订单可从历史入口查找。请使用下单邮箱登录。</p><Link href={`/products/${SMS_PRODUCT_ID}`} className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-accent">查看接码商品<ArrowRight size={14}/></Link>
   </aside>
   <div className="min-w-0 overflow-hidden rounded-3xl border border-border bg-surface">
    <div className="border-b border-border bg-background/50 px-6 py-5 sm:px-8"><div className="mb-5 flex justify-between gap-3"><p className="text-xs text-muted">接码进度</p><span role="status" className={`rounded-full px-3 py-1.5 text-xs ${received?'bg-green-500/10 text-green-700':'bg-accent/10 text-accent'}`}>{selected?stateLabel(view):'等待选择订单'}</span></div><ol className="grid grid-cols-3 gap-2">{['获取号码','发送短信','查看验证码'].map((s,i)=><li key={s} aria-current={i===activeStep?'step':undefined} className={`text-xs ${i<=activeStep?'text-accent':'text-muted'}`}><div className={`mb-3 h-1 rounded-full ${i<=activeStep?'bg-accent':'bg-border'}`}/>0{i+1} {s}</li>)}</ol></div>
    <div className="p-6 sm:p-8"><h2 className="text-xl font-semibold">{received?'验证码已收到':waiting?'将号码填入目标平台，发送短信':'准备好后，再获取号码'}</h2><p className="mt-2 text-sm leading-7 text-muted">{received?'复制验证码，返回目标平台完成验证。': '请先打开需要验证的页面，并确认可以选择短信 / SMS 验证。'}</p>
     {view.notice&&<p role="status" className="mt-4 rounded-xl bg-background p-4 text-sm leading-6 text-accent">{view.notice}</p>}
     {view.retryAt>now&&<p className="mt-3 text-xs text-muted">请等待 {time(view.retryAt-now)} 后更新</p>}
     <div className="mt-6 rounded-2xl border border-accent/15 bg-accent/5 p-5 sm:p-6"><p className="flex items-center gap-2 text-xs text-muted"><Phone size={15}/>美国号码 · +1</p><p className="my-5 break-all font-mono text-2xl font-semibold sm:text-3xl">{order?.phone||'尚未获取号码'}</p><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-muted">{view.available===null?'号码与订单自动关联':`剩余可用次数：${view.available}`}</p>{order?.phone?<button className={secondary} onClick={()=>copy(order.phone!,'号码')}>{copied==='号码'?'已复制':'复制号码'}</button>:<button className={primary} disabled={!selected||locked||!canAllocate(view)} onClick={()=>act('allocate')}>{busy?'处理中…':'获取号码'}<ArrowRight size={15}/></button>}</div></div>
     <div className={`mt-5 rounded-2xl border p-5 sm:p-6 ${received?'border-green-600/25 bg-green-500/5':'border-border'}`} aria-live="polite"><p className="flex items-center gap-2 text-xs text-muted"><MessageSquare size={15}/>短信验证码</p>{order?.messages.length?order.messages.map((m,i)=><div key={i} className="py-4 text-center"><p className="break-all font-mono text-4xl font-semibold tracking-widest">{m.code||'请查看下方短信'}</p><p className="my-3 break-words text-sm leading-6 text-muted">{m.text}</p>{m.code&&<button className={secondary} onClick={()=>copy(m.code,'验证码')}>{copied==='验证码'?'已复制':'复制验证码'}</button>}</div>):<><p className="my-6 text-center font-mono text-4xl tracking-widest text-muted">— — — — — —</p><p className="text-center text-xs leading-6 text-muted">{waiting?'正在自动查询短信，无需反复刷新。':'获取号码并请求短信后，验证码将显示在这里。'}</p></>}</div>
     {waiting&&<div className="mt-5 rounded-xl bg-background p-4 text-sm"><div className="flex justify-between"><span className="text-muted">剩余等待时间</span><span className="font-mono">{time(order.expires-now)}</span></div><p className="mt-3 text-xs text-muted">{now<order.changeAfter?`${time(order.changeAfter-now)} 后可申请换号或停止`:'未收码可申请换号；号码供应以通道实际结果为准。'}</p>{now>=order.expires&&<p className="mt-2 text-xs">等待已结束，正在查询通道最终结果。</p>}</div>}
     <div className="mt-5 flex flex-wrap gap-3"><button className={secondary} disabled={locked||!canChange(view,now)} onClick={()=>act('change')}><RefreshCw size={15}/>换个号码</button><button className={secondary} disabled={locked||!canChange(view,now)} onClick={()=>act('stop')}>停止等待</button>{order&&canAllocate(view)&&<button className={primary} disabled={locked} onClick={()=>act('allocate')}>重新获取号码</button>}</div><p className="mt-4 text-xs leading-6 text-muted">{received?'本轮已收码，不再换号。收到验证码不等于目标平台验证已成功。':'收到新验证码后扣次；未收码换号、停止及释放次数以通道结果为准。'}</p>
    </div>
   </div>
  </div>
  <div className="mt-7 grid gap-4 sm:grid-cols-3">{[{icon:ShieldCheck,title:'只关联本人的订单',text:'卡密由后台使用，不需要查看或复制。'},{icon:MessageSquare,title:'仅支持短信 SMS',text:'不支持 WhatsApp。无法选择短信时，请勿继续向原号码发送。'},{icon:History,title:'回来继续，不重复取号',text:'刷新后恢复原进度。共享号码不是长期独占手机号。'}].map(({icon:Icon,title,text})=><div key={title} className="rounded-2xl border border-border p-5"><h3 className="flex items-center gap-2 text-sm font-medium"><Icon size={16} className="text-accent"/>{title}</h3><p className="mt-2 text-xs leading-6 text-muted">{text}</p></div>)}</div>
 </section>;
}
