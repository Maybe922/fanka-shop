import Link from "next/link";
import { Card, buttonVariants } from "@heroui/react";
import { ArrowRight, History, KeyRound, ShieldCheck } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { RechargeWorkspace } from "@/components/storefront/RechargeWorkspace";
import { getBuyer } from "@/lib/supabase/auth-server";
import { rechargeEnabled } from "@/lib/recharge/server";
import type { RechargeScope } from "@/lib/recharge/policy";
export async function RechargePageContent({scope,order=""}:{scope:RechargeScope;order?:string}) {
  const history=scope==="history";
  const buyer=await getBuyer();
  const enabled=rechargeEnabled();
  const next=`${history?"/recharge/history":"/recharge"}${order?`?order=${order}`:""}`;
  return <><SiteHeader/><main className="flex-1"><section className="mx-auto max-w-6xl px-5 py-10 sm:py-14">
    <div className="mb-8 flex flex-wrap items-end justify-between gap-5"><div><p className="mb-3 font-mono text-[10px] tracking-[0.2em] text-accent">{history?"RECHARGE HISTORY":"ACCOUNT RECHARGE"}</p><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{history?"历史卡密，继续在本站充值":"卡密到手，在这里完成充值"}<span className="text-accent">。</span></h1><p className="mt-4 max-w-xl text-sm leading-7 text-muted">{history?"查看全部已付款订单，超过 7 天未兑换的卡密也可以在这里充值。":"选择近 7 天购买的卡密，确认你的 ChatGPT 账号。卡密自动带入，充值进度随时可查。"}</p></div><div className="flex flex-col items-start gap-3 sm:items-end"><Link href={history?"/recharge":"/recharge/history"} className={`${buttonVariants({variant:"secondary"})} text-sm`}><History size={16}/>{history?"返回近 7 天订单":"超过一周？前往兑换"}<ArrowRight size={15}/></Link><span className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-2 text-xs text-muted"><ShieldCheck size={14}/>仅限本人已付款订单</span></div></div>
    {!enabled?<Card className="p-8"><h2 className="font-semibold">充值通道准备中</h2><p className="mt-3 text-sm text-muted">请稍后再来，或通过页面右上角联系客服。</p></Card>:!buyer?<Card className="items-center px-6 py-14 text-center"><KeyRound size={28} className="text-accent"/><h2 className="mt-5 text-xl font-semibold">登录后查看你的充值订单</h2><p className="mt-3 max-w-md text-sm leading-7 text-muted">使用购买卡密时的邮箱登录，已付款并发卡的适用订单会自动关联，无需再次输入卡密。</p><Link href={`/login?next=${encodeURIComponent(next)}`} className={`${buttonVariants({variant:"primary"})} mt-6`}>登录并继续<ArrowRight size={15}/></Link></Card>:<RechargeWorkspace key={`${scope}:${order}`} initialOrderId={order} scope={scope}/>}
    <p className="mt-8 text-xs leading-7 text-muted">支持已接入的 ChatGPT 信用卡与 iOS 卡密。提交后请等待本页结果；出现超时或异常时，先查询原单并联系客服，避免重复充值。</p>
  </section></main></>;
}
