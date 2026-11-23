import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getBuyer } from '@/lib/supabase/auth-server';
import { SiteHeader } from '@/components/SiteHeader';
import { ReferralWorkspace } from '@/components/referrals/ReferralWorkspace';
export const dynamic='force-dynamic';
export default async function MyReferrals(){
 const buyer=await getBuyer();if(!buyer)redirect('/login?next=/referrals');
 return <><SiteHeader/><main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6"><Link href="/" className="mb-6 inline-block text-sm text-muted">← 返回首页</Link><ReferralWorkspace/></main></>;
}
