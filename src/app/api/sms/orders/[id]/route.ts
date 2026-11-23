import {getBuyer} from '@/lib/supabase/auth-server';
import {smsSession,SmsError} from '@/lib/sms/server';
export const runtime='nodejs';
async function run(req:Request,context:{params:Promise<{id:string}>},write:boolean){
 const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 const buyer=await getBuyer();if(!buyer)return reply({error:'请先登录'},401);
 const {id}=await context.params;if(!/^[a-f\d-]{36}$/i.test(id))return reply({error:'订单号无效'},400);
 const origin=req.headers.get('origin');
 const allowed=new Set([new URL(req.url).origin,'https://cngptplus.shop','https://www.cngptplus.shop']);
 if((write&&!origin)||(origin&&!allowed.has(origin))||req.headers.get('sec-fetch-site')==='cross-site')return reply({error:'请从本站操作'},403);
 let action='view';
 if(write){
  if(!req.headers.get('content-type')?.startsWith('application/json'))return reply({error:'格式无效'},415);
  const reader=req.body?.getReader();if(!reader)return reply({error:'内容为空'},400);
  let body='';let size=0;const decoder=new TextDecoder();
  while(true){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>1024){await reader.cancel();return reply({error:'内容过长'},413);}body+=decoder.decode(r.value,{stream:true});}
  try{action=JSON.parse(body).action;}catch{return reply({error:'格式无效'},400);}
  if(!['allocate','change','stop'].includes(action))return reply({error:'操作无效'},400);
 }
 try{return reply(await smsSession(buyer.id,id,action));}catch(e){return reply({error:e instanceof SmsError?e.message:'接码服务暂不可用，请稍后刷新'},e instanceof SmsError?e.status:503);}
}
export const GET=(req:Request,c:{params:Promise<{id:string}>})=>run(req,c,false);
export const POST=(req:Request,c:{params:Promise<{id:string}>})=>run(req,c,true);
