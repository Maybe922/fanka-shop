export const SMS_PRODUCT_ID = "76d9a615-54f0-4e41-b036-a178263e229a";
export const isSmsProduct = (id: string) => id === SMS_PRODUCT_ID;
export type SmsOrder = {id:string;state:string;phone:string|null;expires:number;changeAfter:number;charged:boolean;messages:{code:string;text:string;received:string}[]};
export type SmsView = {order:SmsOrder|null;available:number|null;operation:boolean;retryAt:number;notice:string;received:boolean};
export const emptyView = ():SmsView => ({order:null,available:null,operation:false,retryAt:0,notice:"",received:false});
const obj=(v:unknown):Record<string,unknown> => v && typeof v==='object' && !Array.isArray(v)?v as Record<string,unknown>:{};
const str=(v:unknown,max=2000)=>typeof v==='string'?v.slice(0,max):"";
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:0;
// Explicit allowlist: provider responses can contain the CDK itself.
export function sanitizeView(raw:unknown,previous=emptyView()):SmsView {
 const b=obj(raw),o=obj(b.order),c=obj(b.cdk);
 if (!("order" in b) || !("cdk" in b)) throw new Error("invalid response");
 const order:SmsOrder|null=b.order===null?null:{id:str(o.id,80),state:str(o.state,80),phone:typeof o.phone==='string'?str(o.phone,40):null,expires:num(o.expires),changeAfter:num(o.changeAfter),charged:o.charged===true,messages:Array.isArray(o.messages)?o.messages.slice(0,20).map(v=>{const m=obj(v);return {code:str(m.code,100),text:str(m.text),received:str(m.received,80)};}):[]};
 if(order && (!/^[a-f\d-]{36}$/i.test(order.id)||!order.state)) throw new Error("invalid order");
 return {...previous,order,available:typeof c.available==='number'&&c.available>=0?c.available:null,notice:"",received:previous.received||Boolean(order?.charged||order?.messages.length)};
}
export function canAllocate(v:SmsView){return !v.operation&&v.available!==null&&v.available>0&&(!v.order||['cancelled','refunded','failed'].includes(v.order.state))&&!v.order?.charged&&!v.order?.messages.length;}
export function canChange(v:SmsView,now=Date.now()){return !v.operation&&v.order?.state==='waiting'&&!v.order.charged&&!v.order.messages.length&&now>=v.order.changeAfter&&now<v.order.expires;}
export function stateLabel(v:SmsView){if(v.operation)return '正在确认处理结果';if(v.order?.messages.length||v.order?.charged)return '已收码';return ({waiting:'等待短信',closed:'本轮已结束',cancelled:'已停止',refunded:'本轮已结束',failed:'本轮未完成',allocating:'正在取号',uncertain:'正在确认号码',review_pending:'通道核对中'} as Record<string,string>)[v.order?.state||'']||(v.order?'正在查询状态':'待取号');}
