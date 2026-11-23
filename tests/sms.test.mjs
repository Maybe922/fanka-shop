import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
import {SMS_PRODUCT_ID,emptyView,sanitizeView,canAllocate,canChange} from '../src/lib/sms/policy.ts';
const pid='11111111-1111-4111-8111-111111111111';
const response=(state='waiting')=>({order:{id:pid,state,phone:'+15550000123',expires:Date.now()+600000,changeAfter:Date.now()-1000,charged:false,messages:[]},cdk:{secret:'NEVER_EXPOSE',available:1}});
test('SMS payload allowlist preserves leading zeros and ignores credentials',()=>{
 const raw=response();raw.order.messages=[{code:'003456',text:'code',received:'2026-10-29',secret:'SECRET'}];
 const v=sanitizeView(raw);assert.equal(v.order.messages[0].code,'003456');assert.equal(JSON.stringify(v).includes('SECRET'),false);assert.equal(JSON.stringify(v).includes('NEVER_EXPOSE'),false);assert.equal(v.received,true);assert.equal(canChange(v),false);
 assert.throws(()=>sanitizeView({error:'no'}));
});
test('SMS actions fail closed for pending, unknown, expired, charged and exhausted states',()=>{
 assert.equal(canAllocate(emptyView()),false);
 const v=sanitizeView({order:null,cdk:{available:1}});assert.equal(canAllocate(v),true);assert.equal(canAllocate({...v,operation:true}),false);
 for(const state of ['uncertain','review_pending','closed','future_state'])assert.equal(canChange(sanitizeView(response(state))),false);
 const waiting=sanitizeView(response());assert.equal(canChange(waiting),true);assert.equal(canChange(waiting,waiting.order.expires+1),false);assert.equal(canChange({...waiting,order:{...waiting.order,charged:true}}),false);
});
test('durable SMS operations survive timeouts; ownership, duplicate writes, code and RLS verified',{skip:!process.env.PGLITE_MODULE},async()=>{
 const {context,databaseAdapter,restoreHarness}=await import('./helpers/payment-harness.mjs');
 const extra=registerHooks({resolve(s,c,next){if(['./policy','./provider'].includes(s)&&c.parentURL?.includes('/sms/'))return {url:new URL(s+'.ts',c.parentURL).href,shortCircuit:true};return next(s,c);}});
 const {PGlite}=await import(process.env.PGLITE_MODULE);const db=new PGlite();
 try{
 await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create table orders(id uuid primary key,user_id uuid,status text,card_id uuid,product_id uuid);create table cards(id uuid primary key,order_id uuid,product_id uuid,status text,secret text);');
 await db.exec(await readFile(new URL('../supabase/migrations/20261029_sms_sessions.sql',import.meta.url),'utf8'));
 const user='22222222-2222-4222-8222-222222222222',order='33333333-3333-4333-8333-333333333333',card='44444444-4444-4444-8444-444444444444';
 await db.query('insert into auth.users values ($1)',[user]);await db.query("insert into orders values ($1,$2,'paid',$3,$4)",[order,user,card,SMS_PRODUCT_ID]);await db.query("insert into cards values ($1,$2,$3,'sold','TEST_CDK_ONLY')",[card,order,SMS_PRODUCT_ID]);
 await db.exec('alter table orders add column customer_disabled_at timestamptz');
 const base=databaseAdapter(db);context.db={from(t){const q=base.from(t);q.maybeSingle=()=>{q.one=true;return {then:(resolve,reject)=>q.then(r=>resolve(r.error?.message==='No unique row'?{data:null,error:null}:r),reject)}};return q;},async rpc(name,args){try{return {data:(await db.query('select * from sms_claim($1,$2,$3,$4,$5,$6)',Object.values(args))).rows,error:null};}catch(e){return {data:null,error:e};}}};
 const {smsSession}=await import('../src/lib/sms/server.ts');
 const unlock=()=>db.exec("update sms_sessions set next_poll_at=null,lease_until=null");
 let calls=[],phase='timeout';
 context.fetch=async(url,opts)=>{
  calls.push({url,opts});assert.equal(opts.headers.Authorization,'Bearer TEST_CDK_ONLY');assert.equal(opts.redirect,'error');
  if(url.endsWith('/cdk'))return Response.json(phase==='external'?{order:null,cdk:{available:1},operation:{id:pid,state:'pending'}}:phase==='recovered'?response():phase==='received'?{...response('closed'),order:{...response('closed').order,charged:true,messages:[{code:'003456',text:'verify',received:'2026-10-29'}]}}:{order:null,cdk:{available:1}});
  if(url.includes('/operations/')){phase='recovered';return Response.json({state:'done',result:response()});}
  if(opts.method==='GET'&&url.includes('/numbers/'))return Response.json(response());
  const stored=(await db.query('select operation from sms_sessions')).rows[0].operation;assert.equal(stored.id,opts.headers['X-Request-ID']);
  if(phase==='timeout')throw new Error('timeout');
  return Response.json(response());
 };
 await assert.rejects(smsSession('55555555-5555-4555-8555-555555555555',order,'allocate'),e=>e.status===404);assert.equal(calls.length,0);
 const a=await smsSession(user,order,'allocate');assert.equal(a.operation,true);assert.equal(calls.filter(c=>c.opts.method==='POST').length,1);
 const b=await smsSession(user,order);assert.equal(b.operation,true);assert.equal(calls.length,2);
 await unlock();await smsSession(user,order,'allocate');assert.equal(calls.filter(c=>c.opts.method==='POST').length,1,'pending operation queried instead of a new write');
 assert.equal((await db.query('select view from sms_sessions')).rows[0].view.order.phone,'+15550000123');
 phase='received';await unlock();const result=await smsSession(user,order);assert.equal(result.received,true);assert.equal(result.order.messages[0].code,'003456');assert.equal(JSON.stringify(result).includes('TEST_CDK'),false);
 await unlock();await smsSession(user,order,'change');assert.equal(calls.filter(c=>c.opts.method==='POST').length,1,'received card cannot change');
 phase='external';await unlock();const external=await smsSession(user,order,'allocate');assert.equal(external.operation,true);assert.equal(calls.filter(c=>c.opts.method==='POST').length,1);
 for(const role of ['anon','authenticated']){await db.exec(`set role ${role}`);await assert.rejects(db.query('select * from sms_sessions'),{code:'42501'});await db.exec('reset role');}
 }finally{extra.deregister();restoreHarness();await db.close();}
});
