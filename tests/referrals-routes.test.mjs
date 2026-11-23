import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
const ctx={buyer:null,promoter:null,calls:[],cookie:null,dbError:false};globalThis.__referralTest=ctx;
const source=s=>({url:'data:text/javascript,'+encodeURIComponent(s),shortCircuit:true});
const hooks=registerHooks({resolve(s,parent,next){
 if(s==='server-only')return source('export {};');
 if(s==='next/headers')return source('export const cookies=async()=>({get:()=>({value:globalThis.__referralTest.cookie})});');
 if(s==='@/lib/supabase/auth-server')return source('export const getBuyer=async()=>globalThis.__referralTest.buyer;');
 if(s==='@/lib/supabase/server')return source(`const c=globalThis.__referralTest; export const createServiceClient=()=>({from:()=>({select(){return this},eq(){return this},async maybeSingle(){return {data:c.promoter,error:c.dbError?{code:'DB_DOWN'}:null}}}),rpc:async(name,args)=>{c.calls.push([name,args]);return {data:{owner:args.p_promoter},error:c.dbError?{code:'DB_DOWN'}:null}}});`);
 if(s.startsWith('@/'))return {url:pathToFileURL(resolve(root,'src',s.slice(2)+'.ts')).href,shortCircuit:true};
 if(s.startsWith('./') && parent.parentURL?.includes('/src/lib/referrals/'))return {url:new URL(s+'.ts',parent.parentURL).href,shortCircuit:true};
 return next(s,parent);
}});
process.env.REFERRALS_ENABLED='true';process.env.ADMIN_EMAILS='staff@example.invalid';process.env.REFERRAL_COOKIE_SECRET='test-only-do-not-use';
const mine=await import('../src/app/api/referrals/route.ts');const admin=await import('../src/app/api/admin/referrals/route.ts');
const {signReferral,readReferral}=await import('../src/lib/referrals/cookie.ts');
const {captureReferral}=await import('../src/lib/referrals/capture.ts');
const {referralForLogin}=await import('../src/lib/referrals/server.ts');
const {referralRange,formatReferralMoney}=await import('../src/lib/referrals/policy.ts');
const a='11111111-1111-4111-a111-111111111111',b='22222222-2222-4222-a222-222222222222';const code='a'.repeat(24);
const request=(url='/api/referrals',options)=>new Request('https://cngptplus.shop'+url,options);
test('API isolation, authorization, CSRF, signed attribution and dates',async t=>{
 await t.test('unauthenticated and ordinary users cannot administer or self-enable',async()=>{
  assert.equal((await mine.GET(request())).status,401);
  for(const buyer of [null,{id:a,email:'buyer@example.invalid'}]){ctx.buyer=buyer;assert.equal((await admin.GET(request('/api/admin/referrals'))).status,403);assert.equal((await admin.POST(request('/api/admin/referrals',{method:'POST',body:JSON.stringify({userId:a,status:'active'})}))).status,403);}
 });
 await t.test('promoter A cannot select B; paused promoter still reads own history; unenabled fails',async()=>{
  ctx.buyer={id:a,email:'a@example.invalid'};ctx.promoter={id:a,status:'paused'};
  assert.equal((await mine.GET(request('/api/referrals?id='+b))).status,200);assert.equal(ctx.calls.at(-1)[1].p_promoter,a);assert.equal(ctx.calls.at(-1)[1].p_admin,false);
  assert.equal((await mine.GET(request('/api/referrals?kind=audit'))).status,400);
  ctx.promoter=null;assert.equal((await mine.GET(request())).status,403);
 });
 await t.test('admin mutation requires origin and records real session actor',async()=>{
  ctx.buyer={id:a,email:'staff@example.invalid'};
  const opts={method:'POST',headers:{origin:'https://evil.invalid'},body:JSON.stringify({userId:b,status:'active',actor:b})};
  assert.equal((await admin.POST(request('/api/admin/referrals',opts))).status,403);
  opts.headers.origin='https://cngptplus.shop';assert.equal((await admin.POST(request('/api/admin/referrals',opts))).status,200);assert.equal(ctx.calls.at(-1)[1].p_actor,a);
 });
 await t.test('report outage returns error, not fabricated zero statistics',async()=>{ctx.dbError=true;assert.equal((await admin.GET(request('/api/admin/referrals'))).status,503);ctx.dbError=false;});
 await t.test('cookie tamper, malformed signature, future horizon and expiry fail closed',async()=>{
  const source={code,expires:Date.now()+86400000};const cookie=signReferral(source);assert.deepEqual(readReferral(cookie),source);
  assert.equal(readReferral(cookie+'x'),null);assert.equal(readReferral(cookie.replace(/^./,'Z')),null);
  assert.equal(readReferral(signReferral({code,expires:Date.now()-1})),null);
  assert.equal(readReferral(signReferral({code,expires:Date.now()+31*86400000})),null);
 });
 await t.test('first browser source never overwritten or refreshed; invalid and unavailable sources never captured',async()=>{
  let saved;const response={cookies:{set:(...args)=>{saved=args;}},headers:{set(){}}};ctx.promoter={id:a};
  const source={code,expires:Date.now()+86400000};const cookie=signReferral(source);
  await captureReferral({nextUrl:new URL('https://cngptplus.shop/?ref='+'b'.repeat(24)),cookies:{get:()=>({value:cookie})}},response,false);assert.equal(saved,undefined);
  await captureReferral({nextUrl:new URL('https://cngptplus.shop/?ref='+code),cookies:{get:()=>undefined}},response,false);assert.equal(saved[2].httpOnly,true);assert.equal(saved[2].sameSite,'lax');assert.equal(saved[2].path,'/');
  saved=undefined;ctx.promoter=null;await captureReferral({nextUrl:new URL('https://cngptplus.shop/?ref='+code),cookies:{get:()=>undefined}},response,false);assert.equal(saved,undefined);
  ctx.cookie=cookie;assert.deepEqual(await referralForLogin('b'.repeat(24)),source);ctx.cookie=null;
  await assert.rejects(referralForLogin(code),/无效/);
 });
 await t.test('Beijing half-open dates, invalid dates and integer-cent formatting',()=>{
  assert.deepEqual(referralRange('2026-10-19','2026-10-19'),{from:'2026-10-18T16:00:00.000Z',until:'2026-10-19T16:00:00.000Z'});
  assert.equal(referralRange('2026-02-30','2026-03-01'),null);assert.equal(referralRange('2026-10-20','2026-10-19'),null);
  assert.equal(formatReferralMoney('900719925474099101'),'¥9,007,199,254,740,991.01');
 });
 hooks.deregister();delete globalThis.__referralTest;
});
