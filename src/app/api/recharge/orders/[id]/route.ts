import { getBuyer } from "@/lib/supabase/auth-server";
import { pollRecharge, submitRecharge, rechargeEnabled } from "@/lib/recharge/server";
import { UUID } from "@/lib/recharge/policy";
import { rechargeReply, rechargeFailure, readRechargeBody } from "@/lib/recharge/http";
type Context = {params:Promise<{id:string}>};
export const dynamic="force-dynamic";
export const runtime="nodejs";
async function handle(req:Request,ctx:Context,submit:boolean) {
  try {
    const buyer=await getBuyer();
    if(!buyer)return rechargeReply({error:"请先登录"},401);
    if(!rechargeEnabled())return rechargeReply({error:"本站充值通道暂未开放，请稍后再试"},503);
    const {id}=await ctx.params;
    if(!UUID.test(id))return rechargeReply({error:"订单编号无效"},400);
    // Polling consumes supplier quota, so GET is same-origin protected too.
    const origin=req.headers.get("origin");
    const allowed=new Set([new URL(req.url).origin,"https://cngptplus.shop","https://www.cngptplus.shop"]);
    if((submit && !origin) || (origin && !allowed.has(origin)) || req.headers.get("sec-fetch-site")==="cross-site") return rechargeReply({error:"请求来源无效"},403);
    return rechargeReply(submit ? await submitRecharge(buyer.id,id,await readRechargeBody(req)) : await pollRecharge(buyer.id,id));
  }catch(e){return rechargeFailure(e);}
}
export const GET=(req:Request,ctx:Context)=>handle(req,ctx,false);
export const POST=(req:Request,ctx:Context)=>handle(req,ctx,true);
