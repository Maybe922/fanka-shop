'use client';
import { useEffect, useState } from 'react';
import { analyticsDay, shiftAnalyticsDay } from '@/lib/analytics-policy';
import { formatReferralMoney, referralRange, type Promoter, type ReferralReport, type ReferralSummary } from '@/lib/referrals/policy';
const box='rounded-2xl border border-border bg-surface p-4 sm:p-6';
const button='rounded-xl border border-border px-3 py-2 text-sm transition hover:bg-default disabled:opacity-40';
const primary='rounded-xl bg-accent px-4 py-2 text-sm font-medium text-accent-foreground disabled:opacity-40';
const date=(v?:string)=>v?new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'—';
const state=(s?:string)=>({paid:'已付款',pending:'待付款',expired:'已过期',cancelled:'已取消',active:'推广中',paused:'已暂停'}[s??'']??s);
function InviteLink({code}:{code:string}){
 const url=`https://cngptplus.shop/?ref=${code}`;const [message,setMessage]=useState('');
 return <div><div className="mt-3 flex flex-wrap items-center gap-2"><code className="min-w-0 flex-1 break-all rounded-xl bg-background px-3 py-3 text-sm">{url}</code><button className={button} onClick={async()=>{try{await navigator.clipboard.writeText(url);setMessage('链接已复制');}catch{setMessage('复制失败，请手动选择上方链接复制');}}}>复制链接</button></div><p role="status" className="mt-1 text-xs text-accent">{message}</p></div>;
}
function Metrics({s}:{s:ReferralSummary}){
 const entries=[['累计邀请注册人数',`${s.customers} 人`],['区间新增注册人数',`${s.newCustomers} 人`],['区间下单人数',`${s.orderingCustomers} 人`],['区间下单数',`${s.orders} 单`],['区间付款客户数',`${s.payingCustomers} 人`],['区间已付款订单数',`${s.paidOrders} 单`],['区间已付款成交额',formatReferralMoney(s.amountCents)],['区间首购 / 复购',`${s.firstOrders} / ${s.repeatOrders} 单`]];
 return <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">{entries.map(([label,value])=><div key={label} className="rounded-xl border border-border bg-background p-4"><dt className="text-xs leading-5 text-muted">{label}</dt><dd className="mt-2 break-words text-xl font-semibold tabular-nums">{value}</dd></div>)}</dl>;
}
export function ReferralWorkspace({admin=false}:{admin?:boolean}) {
 const today=analyticsDay();const [range,setRange]=useState({start:today,end:today});const [draft,setDraft]=useState(range);const [preset,setPreset]=useState('今天');
 const [custom,setCustom]=useState(false);const [page,setPage]=useState(1);const [id,setId]=useState('');const [kind,setKind]=useState('orders');
 const [query,setQuery]=useState('');const [input,setInput]=useState('');const [version,setVersion]=useState(0);
 const [data,setData]=useState<ReferralReport|{rows:Promoter[];total:number}|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [busy,setBusy]=useState(false);const [notice,setNotice]=useState('');
 const endpoint=admin?'/api/admin/referrals':'/api/referrals';
 const search=Boolean(query);
 useEffect(()=>{
  const c=new AbortController();
  void(async()=>{try{
   const q=new URLSearchParams({...range,page:String(page),kind,...(id?{id}:{}),...(admin?{q:query,search:search?'1':'0'}:{})});
   const response=await fetch(`${endpoint}?${q}`,{signal:c.signal,cache:'no-store'});const result=await response.json();
   if(!response.ok)throw new Error(result.error??'加载失败');
   if(!c.signal.aborted){setData(result);setError('');}
  }catch(e){if(!c.signal.aborted)setError(e instanceof Error?e.message:'加载失败');}finally{if(!c.signal.aborted)setLoading(false);}})();
  return()=>c.abort();
 },[admin,endpoint,id,kind,page,query,range,search,version]);
 function reset(){setLoading(true);setData(null);setError('');setPage(1);setVersion(v=>v+1);}
 async function change(p:Promoter,status:'active'|'paused') {
  setBusy(true);setError('');setNotice('');
  try{const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:p.userId,status})});const result=await res.json();if(!res.ok)throw new Error(result.error);setNotice(status==='paused'?'已暂停：不再接收新客户，历史与复购继续保留。':p.id?'已恢复推广资格':'已开通推广资格');setLoading(true);setVersion(v=>v+1);}catch(e){setError(e instanceof Error?e.message:'操作失败');}finally{setBusy(false);}
 }
 const report=data && 'promoter' in data ? data : null; const list=data && !('promoter' in data)?data:null;
 return <section className="min-w-0 space-y-5">
  <div><h1 className="text-2xl font-semibold">{admin?'推广管理':'我的推广'}</h1><p className="mt-2 text-sm text-muted">{admin?'为已验证账号开通推广资格，查看来源客户与订单业绩。':'分享专属链接，查看你带来的客户与成交。'}</p></div>
  <div className="rounded-2xl border border-accent/25 bg-accent/5 p-4"><p className="font-medium text-accent">佣金规则待设置，当前仅记录推广业绩</p><p className="mt-1 text-xs leading-5 text-muted">尚未承诺佣金比例，不计算应付佣金；当前不提供提现、结算或付款。</p></div>
  <div className="flex flex-wrap gap-2" aria-label="推广统计日期">
   {[['今天',1],['昨天',0],['近 7 天',7],['近 30 天',30],['近 90 天',90]].map(([label,days])=><button className={preset===label?primary:button} aria-pressed={preset===label} key={label} onClick={()=>{reset();setCustom(false);setPreset(String(label));const n=Number(days);setRange({start:shiftAnalyticsDay(today,n===0?-1:1-n),end:n===0?shiftAnalyticsDay(today,-1):today});}}>{label}</button>)}
   <button className={button} onClick={()=>{setDraft(range);setCustom(v=>!v);}}>自定义</button><button disabled={loading} className={button} onClick={()=>{setLoading(true);setError('');setVersion(v=>v+1);}}>↻ 刷新</button>
  </div>
  {custom && <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();if(!referralRange(draft.start,draft.end)){setError('请选择有效区间，最长 366 天');return;}reset();setRange(draft);setPreset('自定义');}}><label className="text-xs text-muted">开始日期<input aria-label="推广开始日期" type="date" required className="mt-1 block rounded-lg border border-border bg-background p-2 text-foreground" value={draft.start} onChange={e=>setDraft({...draft,start:e.target.value})}/></label><label className="text-xs text-muted">结束日期<input aria-label="推广结束日期" type="date" required className="mt-1 block rounded-lg border border-border bg-background p-2 text-foreground" value={draft.end} onChange={e=>setDraft({...draft,end:e.target.value})}/></label><button className={primary}>应用</button></form>}
  <p className="text-xs text-muted">{range.start} — {range.end} · 北京时间 · 含起日 00:00，不含结束日期的次日 00:00</p>
  {admin && !id && <div className={box}><div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-semibold">{search?'邮箱搜索结果':'推广者列表'}</h2>{search && <button className={button} onClick={()=>{reset();setQuery('');setInput('');}}>返回推广者列表</button>}</div><form className="flex gap-2" onSubmit={e=>{e.preventDefault();reset();setQuery(input.trim());}}><input aria-label="搜索注册邮箱" placeholder="输入注册邮箱，搜索要开通的账号" value={input} maxLength={200} onChange={e=>setInput(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm"/><button className={button}>搜索</button></form></div>}
  {id && admin && <button className={button} onClick={()=>{reset();setId('');}}>← 返回推广者列表</button>}
  {notice && <p role="status" className="text-sm text-accent">{notice}</p>}
  {error && <div role="alert" className="rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm">{error}<button className={`${button} ml-3`} onClick={()=>{setLoading(true);setError('');setVersion(v=>v+1);}}>重试</button></div>}
  {loading && <div role="status" className={`${box} animate-pulse text-muted`}>正在加载推广数据…</div>}
  {!loading && !error && list && <div className="space-y-4">{list.rows.length===0?<div className={`${box} text-sm text-muted`}>{search?'没有找到已验证账号，请核对邮箱。':'还没有推广者，在上方搜索注册邮箱即可开通。'}</div>:list.rows.map(p=><article key={p.userId} className={box}><div className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><h2 className="break-all font-semibold">{p.email}</h2><p className="mt-1 text-xs text-muted">{p.id?state(p.status):'尚未开通'}</p></div><div className="flex gap-2">{p.id && <button className={button} onClick={()=>{reset();setId(p.id);setKind('orders');}}>查看详情</button>}<button disabled={busy} className={primary} onClick={()=>change(p,p.id&&p.status==='active'?'paused':'active')}>{p.id?p.status==='active'?'暂停':'恢复':'开通'}</button></div></div>{p.code && <InviteLink code={p.code}/>} {p.summary && <div className="mt-4"><Metrics s={p.summary}/></div>}</article>)}</div>}
  {!loading && !error && report && <>
   <div className={box}><div className="flex items-center justify-between gap-3"><h2 className="font-semibold">专属邀请链接</h2><span className="rounded-full bg-accent/10 px-3 py-1 text-sm text-accent">{state(report.promoter.status)}</span></div><InviteLink code={report.promoter.code}/>{report.promoter.status==='paused' && <p className="mt-2 text-sm text-warning">资格已暂停：链接停止接收新客户，包括此前点击后尚未完成注册的人。已有客户归属、历史订单和后续复购继续保留。</p>}</div>
   <Metrics s={report.summary}/>
   <div className={box}><div className="mb-4 flex flex-wrap gap-2">{[['orders','区间订单'],['customers','累计关联客户'],...(admin?[['audit','操作记录']]:[])].map(([k,label])=><button key={k} className={kind===k?primary:button} onClick={()=>{reset();setKind(k);}}>{label}</button>)}</div>
    {report.rows.length===0?<p className="py-6 text-sm text-muted">暂无{kind==='orders'?'该区间订单':'记录'}。</p>:<div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead className="border-b border-border text-xs text-muted"><tr>{(kind==='orders'?['客户 / 商品','下单 / 付款时间','订单金额','状态','首购 / 复购']:kind==='customers'?['客户标识',...(admin?['邮箱']:[]),'首次验证时间']:['操作时间','管理员','变更']).map(h=><th key={h} className="px-2 py-3 font-normal">{h}</th>)}</tr></thead><tbody>{report.rows.map((r,i)=><tr key={i} className="border-b border-border last:border-0">{kind==='orders'?<><td className="px-2 py-4"><p>{r.customer}</p><p className="mt-1 text-xs text-muted">{r.product}</p></td><td className="px-2 py-4 text-xs"><p>{date(r.createdAt)}</p><p className="mt-1 text-muted">付款：{date(r.paidAt)}</p></td><td className="px-2 py-4 tabular-nums">{formatReferralMoney(r.amountCents??'0')}</td><td className="px-2 py-4">{state(r.status)}{r.status==='paid'&&!r.paidInRange&&<p className="mt-1 text-xs text-muted">付款不在本区间</p>}</td><td className="px-2 py-4">{r.purchase==='first'?'首购':r.purchase==='repeat'?'复购':'—'}</td></>:kind==='customers'?<><td className="px-2 py-4">{r.customer}</td>{admin&&<td className="px-2 py-4">{r.email}</td>}<td className="px-2 py-4">{date(r.verifiedAt)}</td></>:<><td className="px-2 py-4">{date(r.createdAt)}</td><td className="px-2 py-4">{r.actor}</td><td className="px-2 py-4">{{enable:'开通',pause:'暂停',resume:'恢复'}[r.action??'']??r.action} → {state(r.status)}</td></>}</tr>)}</tbody></table></div>}
   </div>
  </>}
  {!loading&&!error&&data&&<div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span className="text-muted">共 {data.total} 条 · 第 {page} / {Math.max(1,Math.ceil(data.total/20))} 页</span><div className="flex gap-2"><button className={button} disabled={page<=1} onClick={()=>{setLoading(true);setPage(p=>p-1);}}>上一页</button><button className={button} disabled={page*20>=data.total} onClick={()=>{setLoading(true);setPage(p=>p+1);}}>下一页</button></div></div>}
  <details className={`${box} text-xs leading-6 text-muted`}><summary className="cursor-pointer text-sm font-medium text-foreground">归属与统计口径</summary><p className="mt-3">首次有效邀请保留 30 天，再次访问其他链接不会覆盖或延长有效期。仅新用户首次邮箱验证后建立归属；已有注册账号和自邀不计入。注册前换设备或清除 Cookie 可能丢失来源，注册后换设备购买仍可识别。</p><p>累计客户数不受日期影响。新增注册按首次邮箱验证时间；下单人数与下单数按创建时间，含取消和过期订单；付款客户、已付款订单及成交额按付款成功时间。人数分别去重。首购按客户全站首次成功付款判断，不按本区间第一单判断。</p><p>订单明细包含区间内创建或付款的订单；「累计关联客户」和「操作记录」不受日期筛选影响。没有严格注册转化率。当前系统不支持完整退款核算，展示已付款成交额，不代表扣除退款后的净成交额。当前不回填历史订单或补绑老客户。</p></details>
 </section>;
}
