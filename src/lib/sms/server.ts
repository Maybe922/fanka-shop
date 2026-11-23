import 'server-only';
import { createHash,randomUUID } from 'node:crypto';
import { createServiceClient } from '@/lib/supabase/server';
import { SMS_PRODUCT_ID,emptyView,sanitizeView,canAllocate,canChange,type SmsView } from '@/lib/sms/policy';
import { smsRequest,SmsProviderError } from '@/lib/sms/provider';
export class SmsError extends Error {status:number;constructor(message:string,status=400){super(message);this.status=status;}}
type Operation={id:string;path:string;kind:string};
export async function smsOrders(user:string,history=false,page=0,selected?:string){
 const db=createServiceClient();
 let q=db.from('orders').select('id,trade_order_id,paid_at,card_id').eq('user_id',user).is('customer_disabled_at',null).eq('product_id',SMS_PRODUCT_ID).eq('status','paid').order('paid_at',{ascending:false});
 if(!history)q=q.gte('paid_at',new Date(Date.now()-7*86400000).toISOString());
 const {data,error}=await q.range(page*50,page*50+50);if(error)throw new SmsError('订单暂时无法读取',503);
 const orders=(data||[]).slice(0,50);
 if(selected&&!orders.some(o=>o.id===selected)){
  const {data:one}=await db.from('orders').select('id,trade_order_id,paid_at,card_id').eq('id',selected).eq('user_id',user).is('customer_disabled_at',null).eq('product_id',SMS_PRODUCT_ID).eq('status','paid').maybeSingle();if(one)orders.unshift(one);
 }
 const {data:sessions,error:se}=await db.from('sms_sessions').select('id,view').eq('user_id',user).in('id',orders.map(o=>o.id));
 if(se)throw new SmsError('接码订单暂时无法读取',503);
 return {orders:orders.map(o=>({id:o.id,number:o.trade_order_id,paidAt:o.paid_at,delivered:Boolean(o.card_id),received:Boolean(sessions?.find(s=>s.id===o.id)?.view?.received)})),hasMore:(data?.length||0)>50};
}
export async function receivedSmsIds(user:string,ids:string[]){
 if(!ids.length)return new Set<string>();
 const {data,error}=await createServiceClient().from('sms_sessions').select('id,view').eq('user_id',user).in('id',ids);
 if(error)throw new SmsError('接码结果暂不可用',503);
 return new Set((data||[]).filter(r=>r.view?.received).map(r=>r.id));
}
export async function smsSession(user:string,id:string,action='view'):Promise<SmsView>{
 const db=createServiceClient();
 const {data:order,error}=await db.from('orders').select('id,card_id').eq('id',id).eq('user_id',user).is('customer_disabled_at',null).eq('product_id',SMS_PRODUCT_ID).eq('status','paid').maybeSingle();
 if(error)throw new SmsError('订单查询失败',503);if(!order)throw new SmsError('没有找到本人的已付款接码订单',404);if(!order.card_id)throw new SmsError('订单正在补货，请联系客服',409);
 const {data:card}=await db.from('cards').select('secret').eq('id',order.card_id).eq('order_id',id).eq('product_id',SMS_PRODUCT_ID).eq('status','sold').single();
 if(!card?.secret)throw new SmsError('订单交付信息不一致，请联系客服',409);
 const hash=createHash('sha256').update(card.secret.trim()).digest('hex'),lease=randomUUID();
 const {data:claimed,error:claimError}=await db.rpc('sms_claim',{p_order:id,p_user:user,p_card:order.card_id,p_hash:hash,p_lease:lease,p_write:action!=='view'});
 if(claimError)throw new SmsError('订单绑定异常，请联系客服核对',503);
 if(!claimed?.length){
  const {data:r}=await db.from('sms_sessions').select('view,operation,next_poll_at,card_hash').eq('id',id).eq('user_id',user).single();
  if(!r||r.card_hash!==hash)throw new SmsError('订单卡密已变更，请联系客服',409);
  const v={...emptyView(),...r.view,operation:Boolean(r.operation)};
  if(action!=='view')throw new SmsError('正在更新订单，请稍后再操作',409);
  return v;
 }
 const row=claimed[0];let v:SmsView={...emptyView(),...row.view};let op:Operation|null=row.operation;let changed=false;
 const persist=async(release=false)=>{
  const {data,error:e}=await db.from('sms_sessions').update({view:{...v,operation:Boolean(op)},operation:op,updated_at:new Date().toISOString(),...(release?{lease:null,lease_until:null,next_poll_at:new Date(Math.max(Date.now()+5000,v.retryAt)).toISOString()}: {})}).eq('id',id).eq('lease',lease).select('id');
  if(e||!data?.length)throw new SmsError('进度保存失败，请稍后刷新，勿重复取号',503);
 };
 const apply=(raw:unknown)=>{
  v=sanitizeView(raw,v);
  const external=(raw as Record<string,unknown>).operation;
  if(!op&&external&&typeof external==='object'){
   const item=external as Record<string,unknown>;
   if(!['done','failed'].includes(String(item.state))){
    op={id:typeof item.id==='string'&&/^[\w-]{16,80}$/.test(item.id)?item.id:'',path:'',kind:'external'};
    v.operation=true;v.notice='通道有尚未完成的请求，正在恢复进度';
   }
  }
 };
 const refresh=async()=>{
  apply(await smsRequest(card.secret,'cdk'));
  if(v.order&&!['closed','cancelled','refunded','failed'].includes(v.order.state))apply(await smsRequest(card.secret,`numbers/${encodeURIComponent(v.order.id)}`));
 };
 const consume=(raw:Record<string,unknown>)=>{
  if('order'in raw){apply(raw);op=null;return;}
  if(raw.state==='done'){apply(raw.result);op=null;return;}
  if(raw.state==='failed'){op=null;v.notice='操作未完成，请刷新状态后再试';return;}
  if(raw.state==='pending'||raw.state==='review'){
   if(typeof raw.id==='string'&&/^[\w-]{16,80}$/.test(raw.id)&&op)op={...op,id:raw.id};
   v.notice=raw.state==='review'?'通道正在核对，请保留订单号联系客服；暂勿重复操作':'请求已受理，正在查询结果';
   if(typeof raw.prepareAt==='number')v.retryAt=Math.max(v.retryAt,raw.prepareAt);
   return;
  }
  throw new SmsProviderError(0);
 };
 try{
  if(op){
   // A persisted operation always takes precedence over a new browser action.
   if(op.kind==='external'){
    const raw=await smsRequest(card.secret,'cdk');op=null;apply(raw);
   }else if(op.kind==='stop'){
    await refresh();
    if(v.order?.state!=='waiting')op=null;
    else v.notice='停止结果尚未确认，正在保留原号码查询；请勿重复操作，长时间未更新请联系客服';
   }else{
    try{consume(await smsRequest(card.secret,`operations/${encodeURIComponent(op.id)}`));}
    catch(e){if(e instanceof SmsProviderError&&e.status===404)consume(await smsRequest(card.secret,op.path,'POST',op.id));else throw e;}
   }
   if(!op)await refresh();
  }else{
   await refresh();
   v.retryAt=0;
   if(action!=='view'){
    if(action==='allocate'?!canAllocate(v):!canChange(v))throw new SmsError('当前状态暂不支持此操作，请按最新进度继续',409);
    const path=action==='allocate'?'numbers':`numbers/${encodeURIComponent(v.order!.id)}/${action}`;
    op={id:randomUUID(),path,kind:action};v.operation=true;
    await persist(); // Durable idempotency key BEFORE any provider write.
    changed=true;consume(await smsRequest(card.secret,path,'POST',action==='stop'?undefined:op.id));
   }
  }
 }catch(e){
  if(e instanceof SmsError){v.notice=e.message;}
  else {
   const status=e instanceof SmsProviderError?e.status:0;
   v.retryAt=e instanceof SmsProviderError?e.retryAt:0;
   if(changed&&[400,401,403,404,409,429].includes(status))op=null;
   v.notice=status===401?'卡密未通过通道验证，请联系客服':status===429?'查询或换号较频繁，请等待后重试':status===409?'通道暂不允许此操作，稍后将刷新原号码状态':'通道结果暂未确认，正在保留原进度，请勿重复取号';
  }
 }
 v.operation=Boolean(op);await persist(true);return v;
}
