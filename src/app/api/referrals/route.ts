import { getBuyer } from '@/lib/supabase/auth-server';
import { createServiceClient } from '@/lib/supabase/server';
import { getMyPromoter, referralsEnabled } from '@/lib/referrals/server';
import { referralRange } from '@/lib/referrals/policy';
import { analyticsDay } from '@/lib/analytics-policy';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(req:Request) {
  const buyer=await getBuyer();
  if(!buyer)return Response.json({error:'请先登录'},{status:401,headers});
  if(!referralsEnabled())return Response.json({error:'推广功能尚未开放'},{status:503,headers});
  const q=new URL(req.url).searchParams;
  const range=referralRange(q.get('start')??analyticsDay(),q.get('end')??analyticsDay());
  const page=Number(q.get('page')??1);const kind=q.get('kind')??'orders';
  if(!range || !Number.isInteger(page) || page<1 || page>100000 || !['orders','customers'].includes(kind))return Response.json({error:'日期或分页无效（区间最长 366 天）'},{status:400,headers});
  try {
    const promoter=await getMyPromoter(buyer.id);
    if(!promoter)return Response.json({error:'此账号未开通推广资格'},{status:403,headers});
    // The promoter ID comes ONLY from the authenticated account, never query parameters.
    const {data,error}=await createServiceClient().rpc('referral_report',{p_promoter:promoter.id,p_start:range.from,p_end:range.until,p_page:page,p_kind:kind,p_admin:false});
    if(error)throw error;
    return Response.json(data,{headers});
  }catch{return Response.json({error:'推广数据暂时无法加载，请重试'},{status:503,headers});}
}
