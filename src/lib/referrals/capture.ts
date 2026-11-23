import type { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';
import { REFERRAL_COOKIE, readReferral, signReferral } from './cookie';
import { validInviteCode } from './policy';
export async function captureReferral(request:NextRequest,response:NextResponse,verified:boolean) {
  if(process.env.REFERRALS_ENABLED!=='true' || verified)return;
  const code=request.nextUrl.searchParams.get('ref')?.toLowerCase();
  if(!code || !validInviteCode(code) || readReferral(request.cookies.get(REFERRAL_COOKIE)?.value))return;
  const {data,error}=await createServiceClient().from('referral_promoters').select('id').eq('code',code).eq('status','active').maybeSingle();
  if(error || !data)return; // Never break normal navigation when capture is unavailable.
  const expires=Date.now()+30*86400000;
  response.cookies.set(REFERRAL_COOKIE,signReferral({code,expires}),{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',expires:new Date(expires)});
  response.headers.set('Cache-Control','private, no-store');
}
