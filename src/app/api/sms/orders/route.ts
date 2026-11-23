import {getBuyer} from '@/lib/supabase/auth-server';
import {smsOrders,SmsError} from '@/lib/sms/server';
export const runtime='nodejs';
export async function GET(req:Request){
 const buyer=await getBuyer();if(!buyer)return Response.json({error:'请先登录'},{status:401});
 const u=new URL(req.url),page=Number(u.searchParams.get('page')||0),selected=u.searchParams.get('order')||undefined;
 if(!Number.isInteger(page)||page<0||page>10000||selected&&!/^[a-f\d-]{36}$/i.test(selected))return Response.json({error:'参数无效'},{status:400});
 try{return Response.json(await smsOrders(buyer.id,u.searchParams.get('scope')==='history',page,selected),{headers:{'Cache-Control':'private, no-store'}});}
 catch(e){return Response.json({error:e instanceof SmsError?e.message:'暂时无法读取订单'},{status:503});}
}
