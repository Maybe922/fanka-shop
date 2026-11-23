import { getBuyer } from '@/lib/supabase/auth-server';
import { isAdminEmail } from '@/lib/admin-auth';
import { createServiceClient } from '@/lib/supabase/server';
import { referralsEnabled } from '@/lib/referrals/server';
import { referralRange } from '@/lib/referrals/policy';
import { analyticsDay } from '@/lib/analytics-policy';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
const uuid=(s:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export async function GET(req:Request) {
  const buyer=await getBuyer();
  if(!buyer || !isAdminEmail(buyer.email))return Response.json({error:'仅管理员可以查看'},{status:403,headers});
  if(!referralsEnabled())return Response.json({error:'推广功能尚未开放'},{status:503,headers});
  const q=new URL(req.url).searchParams;
  const range=referralRange(q.get('start')??analyticsDay(),q.get('end')??analyticsDay());
  const page=Number(q.get('page')??1);const kind=q.get('kind')??'orders';const id=q.get('id');const query=q.get('q')??'';
  if(!range || !Number.isInteger(page) || page<1 || page>100000 || query.length>200 || (id && !uuid(id)) || !['orders','customers','audit'].includes(kind))return Response.json({error:'日期、搜索或分页无效'},{status:400,headers});
  const db=createServiceClient();
  const {data,error}=id ? await db.rpc('referral_report',{p_promoter:id,p_start:range.from,p_end:range.until,p_page:page,p_kind:kind,p_admin:true}) : await db.rpc('referral_admin_list',{p_query:query,p_start:range.from,p_end:range.until,p_page:page,p_search:q.get('search')==='1'});
  if(error)return Response.json({error:'推广数据暂时无法加载，请重试'},{status:503,headers});
  return Response.json(data,{headers});
}
export async function POST(req:Request) {
  const buyer=await getBuyer();
  if(!buyer || !isAdminEmail(buyer.email))return Response.json({error:'仅管理员可以操作'},{status:403,headers});
  if(!referralsEnabled())return Response.json({error:'推广功能尚未开放'},{status:503,headers});
  const expected=new URL(req.url).origin;
  const origins=new Set([expected,'https://cngptplus.shop','https://www.cngptplus.shop']);
  if(!origins.has(req.headers.get('origin')??''))return Response.json({error:'请求来源无效'},{status:403,headers});
  try{
    const b=await req.json();
    if(typeof b.userId!=='string' || !uuid(b.userId) || !['active','paused'].includes(b.status))return Response.json({error:'参数无效'},{status:400,headers});
    const {data,error}=await createServiceClient().rpc('referral_set_promoter',{p_user:b.userId,p_actor:buyer.id,p_status:b.status});
    if(error)throw error;
    return Response.json({ok:true,id:data},{headers});
  }catch{return Response.json({error:'操作失败，请确认账号已完成邮箱验证并重试'},{status:503,headers});}
}
