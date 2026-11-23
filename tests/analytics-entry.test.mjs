import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { randomUUID } from 'node:crypto';
const state={admin:false,calls:[],cookies:[],error:null};globalThis.__analyticsEntry=state;
const mod=s=>({url:'data:text/javascript,'+encodeURIComponent(s),shortCircuit:true});
const hook=registerHooks({resolve(s,c,next){
  const bind='const c=globalThis.__analyticsEntry;';
  if(s==='next/server')return mod(bind+'export class NextRequest extends Request {};export class NextResponse extends Response {cookies={set:(...a)=>c.cookies.push(a)}};');
  if(s==='@/lib/admin-auth')return mod(bind+'export const isAdmin=async()=>c.admin;export const adminEmails=()=>["admin@example.invalid"];');
  if(s==='@/lib/supabase/server')return mod(bind+'export const createServiceClient=()=>({from:()=>({select(){return this},gte(){return this},lt(){return Promise.resolve({count:3,error:c.error})}}),rpc:async(name,args)=>{c.calls.push({name,args});return {data:{visitors:7},error:c.error}}});');
  if(s.startsWith('@/lib/analytics-'))return {url:new URL('../src/lib/'+s.split('/').at(-1)+'.ts',import.meta.url).href,shortCircuit:true};
  return next(s,c);
}});
const {POST}=await import('../src/app/api/analytics/visit/route.ts');
const {GET}=await import('../src/app/api/admin/analytics/route.ts');
function req(body,headers={},cookie){
  const r=new Request('https://www.cngptplus.shop/api/analytics/visit',{method:'POST',headers:{origin:'https://www.cngptplus.shop','user-agent':'Mozilla/5.0 Chrome/130.0 Safari/537.36',...headers},body:typeof body==='string'?body:JSON.stringify(body)});
  r.nextUrl=new URL(r.url);r.cookies={get:()=>cookie?{value:cookie}:undefined};return r;
}
function getReq(q=''){const r=new Request('https://www.cngptplus.shop/api/admin/analytics'+q);r.nextUrl=new URL(r.url);return r;}
test('tracking endpoint and admin API enforce isolation',async()=>{
  const old=process.env.AUTH_RATE_LIMIT_SECRET;process.env.AUTH_RATE_LIMIT_SECRET='isolated-test-'.repeat(5);
  const body={page:'home',eventId:randomUUID()};
  assert.equal((await POST(req(body,{origin:'https://evil.invalid'}))).status,403);
  assert.equal((await POST(req(body,{'sec-fetch-site':'cross-site'}))).status,403);
  assert.equal((await POST(req(body,{'user-agent':'Googlebot'}))).status,204);
  assert.equal((await POST(req({...body,page:'__proto__'}))).status,400);
  assert.equal((await POST(req({...body,eventId:'invalid'}))).status,400);
  assert.equal((await POST(req('x'.repeat(513)))).status,413);
  state.admin=true;assert.equal((await POST(req(body))).status,204);
  assert.equal(state.calls.length,0);assert.equal(state.cookies.length,0);
  state.admin=false;
  assert.equal((await POST(req(body))).status,204);assert.equal(state.calls.length,1);
  assert.deepEqual(Object.keys(state.calls[0].args).sort(),['p_event_id','p_page','p_visitor_key']);
  assert.equal(state.cookies[0][2].httpOnly,true);
  const cookie=state.cookies[0][1];const key=state.calls[0].args.p_visitor_key;
  await POST(req({...body,eventId:randomUUID()}, {},cookie));assert.equal(state.calls[1].args.p_visitor_key,key);
  const n=state.calls.length;
  assert.equal((await GET(getReq())).status,403);assert.equal(state.calls.length,n);
  state.admin=true;
  assert.equal((await GET(getReq('?start=2026-02-30&end=2026-02-30'))).status,400);assert.equal(state.calls.length,n);
  const res=await GET(getReq());assert.equal(res.status,200);assert.match(res.headers.get('cache-control'),/no-store/);assert.deepEqual(await res.json(),{visitors:7,orderCount:3});
  state.error={code:'test-unavailable'};assert.equal((await GET(getReq())).status,503);
  if(old===undefined)delete process.env.AUTH_RATE_LIMIT_SECRET;else process.env.AUTH_RATE_LIMIT_SECRET=old;
  hook.deregister();delete globalThis.__analyticsEntry;
});
