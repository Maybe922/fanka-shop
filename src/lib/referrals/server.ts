import 'server-only';
import { cookies } from 'next/headers';
import { createServiceClient } from '@/lib/supabase/server';
import { REFERRAL_COOKIE, readReferral } from './cookie';
import { validInviteCode, type ReferralSource } from './policy';
export const referralsEnabled=()=>process.env.REFERRALS_ENABLED==='true';
export async function referralForLogin(optionalCode=''):Promise<ReferralSource|null> {
  if(!referralsEnabled())return null;
  const saved=readReferral((await cookies()).get(REFERRAL_COOKIE)?.value);
  // Preserve the original signed expiry, even if its promoter has since paused.
  if(saved)return saved;
  const code=optionalCode.trim().toLowerCase();
  if(!code)return null;
  if(!validInviteCode(code))throw new Error('邀请码格式不正确');
  const {data,error}=await createServiceClient().from('referral_promoters').select('id').eq('code',code).eq('status','active').maybeSingle();
  if(error)throw new Error('邀请服务暂不可用，请稍后重试');
  if(!data)throw new Error('邀请码无效或已暂停，请核对后重试');
  return {code,expires:Date.now()+30*86400000};
}
export async function getMyPromoter(userId:string) {
  const {data,error}=await createServiceClient().from('referral_promoters').select('id,code,status,created_at').eq('user_id',userId).maybeSingle();
  if(error)throw new Error('推广数据加载失败');
  return data;
}
