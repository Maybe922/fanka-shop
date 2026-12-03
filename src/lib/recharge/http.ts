import "server-only";
import { RechargeError } from "@/lib/recharge/server";
export const rechargeReply = (body: unknown,status=200) => Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
export function rechargeFailure(e: unknown) {
  if (!(e instanceof RechargeError)) return rechargeReply({error:"充值服务暂不可用，请查询原单或联系客服"},503);
  return rechargeReply(e.code ? {error:e.message,code:e.code} : {error:e.message},e.status);
}
export async function readRechargeBody(req: Request): Promise<unknown> {
  if (!req.headers.get("content-type")?.startsWith("application/json")) throw new RechargeError("请求格式无效",415);
  const reader = req.body?.getReader();
  if (!reader) throw new RechargeError("请求内容为空");
  const parts: Uint8Array[]=[]; let bytes=0;
  while (true) {
    const {value,done}=await reader.read(); if(done) break;
    bytes+=value.byteLength;
    if(bytes>64*1024) {await reader.cancel();throw new RechargeError("登录信息过长，请检查粘贴的内容",413);}
    parts.push(value);
  }
  const merged=new Uint8Array(bytes);let offset=0;
  for(const p of parts){merged.set(p,offset);offset+=p.byteLength;}
  try{return JSON.parse(new TextDecoder().decode(merged));}catch{throw new RechargeError("请求不是有效的 JSON");}
}
