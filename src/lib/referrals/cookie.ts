import { createHmac, timingSafeEqual } from 'node:crypto';
import { validInviteCode, type ReferralSource } from './policy';
export const REFERRAL_COOKIE = process.env.NODE_ENV === 'production' ? '__Host-sj-ref' : 'sj-ref';
function key() {
  const secret = process.env.REFERRAL_COOKIE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error('Referral signing unavailable');
  return createHmac('sha256',secret).update('shuangji:referral-cookie:v1').digest();
}
export function signReferral(source:ReferralSource) {
  const payload=Buffer.from(JSON.stringify(source)).toString('base64url');
  return payload+'.'+createHmac('sha256',key()).update(payload).digest('base64url');
}
export function readReferral(value:string|undefined, now=Date.now()):ReferralSource|null {
  if (!value || value.length>500) return null;
  try {
    const [payload,mac,...rest]=value.split('.'); if(rest.length || !mac) return null;
    const supplied=Buffer.from(mac,'base64url');const expected=createHmac('sha256',key()).update(payload).digest();
    if(supplied.length!==expected.length || !timingSafeEqual(supplied,expected))return null;
    const s=JSON.parse(Buffer.from(payload,'base64url').toString()) as ReferralSource;
    return validInviteCode(s.code) && Number.isSafeInteger(s.expires) && s.expires>now && s.expires<=now+30*86400000 ? s : null;
  }catch{return null;}
}
