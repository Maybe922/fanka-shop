import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const modulePath=process.env.PGLITE_MODULE;
test('referrals: isolated database attribution, all payment paths, privacy and complete aggregation',{skip:!modulePath},async t=>{
 const {PGlite}=await import(modulePath);const db=new PGlite();
 await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz default now());');
 await db.exec((await readFile(new URL('../supabase/schema.sql',import.meta.url),'utf8')).replace('create extension if not exists pgcrypto;',''));
 for(const file of ['20260929_atomic_order_limits.sql','20261017_usdt_bep20.sql','20261017_usdt_trc20.sql','20261017_buyer_cancel.sql'])await db.exec(await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8'));
 let seq=10;const uid=()=>`00000000-0000-4000-a000-${String(++seq).padStart(12,'0')}`;
 const staff=uid(),a=uid(),b=uid(),old=uid();
 for(const id of [staff,a,b,old])await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now()-interval '2 days')",[id,id+'@example.invalid']);
 const migration=await readFile(new URL('../supabase/migrations/20261019_referral_program.sql',import.meta.url),'utf8');
 await db.exec(migration);await db.exec(migration);
 const enable=async(user,status='active')=>(await db.query('select referral_set_promoter($1,$2,$3) id',[user,staff,status])).rows[0].id;
 const pa=await enable(a),pb=await enable(b);
 const code=async(p)=>(await db.query('select code from referral_promoters where id=$1',[p])).rows[0].code;
 const ca=await code(pa),cb=await code(pb);
 const fresh=async()=>{const id=uid();await db.query('insert into auth.users(id,email) values($1,$2)',[id,id+'@example.invalid']);return id;};
 const stage=(user,c=ca,expiry=new Date(Date.now()+86400000).toISOString())=>db.query('select referral_stage($1,$2,$3) ok',[user,c,expiry]);
 const verify=(user)=>db.query('update auth.users set email_confirmed_at=now() where id=$1',[user]);
 const bound=async(user)=>(await db.query('select promoter_id from referral_customers where user_id=$1',[user])).rows[0]?.promoter_id;
 await t.test('unique opaque stable code; audited enable/pause/resume; repeat action is idempotent',async()=>{
  assert.match(ca,/^[a-f0-9]{24}$/);assert.notEqual(ca,cb);
  await enable(a,'paused');await enable(a);await enable(a);
  assert.equal(await code(pa),ca);assert.equal((await db.query('select count(*)::int n from referral_audit where promoter_id=$1',[pa])).rows[0].n,3);
 });
 const customer=await fresh();
 await t.test('first intent wins; first trusted verification binds exactly once, concurrent retries cannot overwrite',async()=>{
  await stage(customer);await stage(customer,cb);
  await Promise.all([verify(customer),verify(customer),stage(customer,cb)]);
  assert.equal(await bound(customer),pa);assert.equal((await db.query('select count(*)::int n from referral_customers where user_id=$1',[customer])).rows[0].n,1);
 });
 await t.test('old users, invalid or expired codes, unverified users and self-referral are not attributed',async()=>{
  assert.equal((await stage(old)).rows[0].ok,false);await verify(old);assert.equal(await bound(old),undefined);
  for(const [c,expiry] of [['bogus',new Date(Date.now()+10000).toISOString()],[ca,new Date(Date.now()-10000).toISOString()]]){const u=await fresh();await stage(u,c,expiry);await verify(u);assert.equal(await bound(u),undefined);}
  const u=await fresh();await stage(u);assert.equal(await bound(u),undefined);
  assert.equal((await stage(a)).rows[0].ok,false);assert.equal(await bound(a),undefined);
  // Old-account email re-verification remains ineligible after a confirmation reset.
  await db.query('update auth.users set email_confirmed_at=null where id=$1',[old]);await stage(old);await verify(old);assert.equal(await bound(old),undefined);
 });
 await t.test('pause blocks both new clicks and already-staged registrations; resume never backfills',async()=>{
  const before=await fresh();await stage(before);await enable(a,'paused');const after=await fresh();assert.equal((await stage(after)).rows[0].ok,false);
  await verify(before);await verify(after);assert.equal(await bound(before),undefined);await enable(a);await stage(before);await verify(before);assert.equal(await bound(before),undefined);
 });
 const product=uid();await db.query("insert into products(id,name,price_cents) values($1,'Isolated product',100)",[product]);
 await db.query("insert into cards(product_id,secret) select $1,'SECRET-TEST-'||n from generate_series(1,30)n",[product]);
 const productPrice=100;
 const createWechat=async()=> (await db.query("select create_order_reserved_limited($1,$2,$3,$4,null,now()+interval '20 minutes',null) id",[product,'WECHAT-'+seq++,productPrice,customer])).rows[0].id;
 const w=await createWechat();
 await t.test('order source is derived from account, no cookie/device needed; clients cannot overwrite; unpaid is excluded',async()=>{
  assert.equal((await db.query('select referral_promoter_id from orders where id=$1',[w])).rows[0].referral_promoter_id,pa);
  await assert.rejects(db.query('update orders set referral_promoter_id=$1 where id=$2',[pb,w]),/IMMUTABLE_REFERRAL/);
  const s=(await db.query("select referral_summary($1,now()-interval '1 day',now()+interval '1 day') s",[pa])).rows[0].s;
  assert.equal(s.orders,1);assert.equal(s.paidOrders,0);assert.equal(s.amountCents,'0');
 });
 await t.test('WeChat trusted settlement and duplicate callback count once',async()=>{
  const trade=(await db.query('select trade_order_id from orders where id=$1',[w])).rows[0].trade_order_id;
  await db.query('select deliver_order($1)',[trade]);await db.query('select deliver_order($1)',[trade]);
  assert.equal((await db.query("select referral_summary($1,now()-interval '1 day',now()+interval '1 day') s",[pa])).rows[0].s.paidOrders,1);
 });
 await t.test('BEP20 and TRC20 creation and duplicate settlement keep the same account-derived source',async()=>{
  for(const tron of [false,true]){
   const recipient=tron?'TXyxwH7MWjTSXZuDUKyMfiCT7tMNLZRtKU':'0xedfbb6a7b8e93f917b73985725d02659121f5830';
   const id=(await db.query(`select ${tron?'create_usdt_trc20_order':'create_usdt_order'}($1,$2,100,$3,null,null,$4,7,now(),100) id`,[product,'CRYPTO-'+seq++,customer,recipient])).rows[0].id;
   const p=(await db.query('select * from usdt_payments where order_id=$1',[id])).rows[0];
   assert.equal((await db.query('select referral_promoter_id from orders where id=$1',[id])).rows[0].referral_promoter_id,pa);
   const receiptTime=new Date(new Date(p.created_at).getTime()+1000).toISOString();
   if(!tron){const args=[id,'0x'+'d'.repeat(64),'0x'+'b'.repeat(64),receiptTime,recipient,p.token,(BigInt(p.amount_micros)*1000000000000n).toString()];await db.query('select settle_usdt_payment($1,$2,0,101,$3,$4,$5,$6,$7)',args);await db.query('select settle_usdt_payment($1,$2,0,101,$3,$4,$5,$6,$7)',args);}
   else {
    const args=[id,'0x'+'e'.repeat(64),'0x'+'b'.repeat(64),receiptTime,recipient,p.token,String(p.amount_micros)];
    await db.query('select settle_usdt_payment($1,$2,0,101,$3,$4,$5,$6,$7)',args);await db.query('select settle_usdt_payment($1,$2,0,101,$3,$4,$5,$6,$7)',args);
   }
  }
 });
 await t.test('pause preserves existing attribution and repeat purchases',async()=>{
  await enable(a,'paused');const repeat=await createWechat();assert.equal((await db.query('select referral_promoter_id from orders where id=$1',[repeat])).rows[0].referral_promoter_id,pa);assert.equal(await bound(customer),pa);await enable(a);
 });
 await t.test('counts exceed REST default cap; integer cents, distinct people, date edges and all-site first purchase',async()=>{
  await db.query("update orders set paid_at='2026-10-17T15:59:59Z' where id=$1",[w]);
  await db.query("insert into orders(product_id,trade_order_id,user_id,amount_cents,status,created_at,paid_at) select $1,'BULK-'||n,$2,101,'paid','2026-10-17T16:00:00Z','2026-10-17T16:00:00Z' from generate_series(1,1105)n",[product,customer]);
  await db.query("insert into orders(product_id,trade_order_id,user_id,amount_cents,status,created_at,paid_at) values($1,'END-EXCLUDED',$2,101,'paid','2026-10-18T16:00:00Z','2026-10-18T16:00:00Z')",[product,customer]);
  const s=(await db.query("select referral_summary($1,'2026-10-17T16:00:00Z','2026-10-18T16:00:00Z') s",[pa])).rows[0].s;
  assert.equal(s.paidOrders,1105);assert.equal(s.amountCents,String(1105*101));assert.equal(s.payingCustomers,1);assert.equal(s.orderingCustomers,1);assert.equal(s.firstOrders,0);assert.equal(s.repeatOrders,1105);
 });
 await t.test('promoter DTO contains no email, user ID, order ID, secret, payment receipt or order links; pagination stable',async()=>{
  const report=async(page,kind='orders')=>(await db.query("select referral_report($1,'2026-10-17T16:00:00Z','2026-10-18T16:00:00Z',$2,$3,false) r",[pa,page,kind])).rows[0].r;
  const r=await report(1);assert.equal(r.rows.length,20);assert.equal(r.total,1105);
  assert.equal((await report(56)).rows.length,5);
  for(const value of [r,await report(1,'customers')])assert.doesNotMatch(JSON.stringify(value),/@|SECRET|trade_order|user_id|\/order\/|tx_hash/);
  const other=(await db.query("select referral_summary($1,'2026-10-17T16:00:00Z','2026-10-18T16:00:00Z') s",[pb])).rows[0].s;assert.equal(other.paidOrders,0);
  await assert.rejects(report(1,'audit'),/INVALID_REPORT/);
 });
 await t.test('RLS, least privilege RPC and business table permissions',async()=>{
  for(const role of ['anon','authenticated']){
   const checks=(await db.query("select has_table_privilege($1,'referral_customers','SELECT') rd,has_function_privilege($1,'referral_set_promoter(uuid,uuid,text)','EXECUTE') admin,has_function_privilege($1,'referral_stage(uuid,text,timestamptz)','EXECUTE') bind",[role])).rows[0];assert.deepEqual(checks,{rd:false,admin:false,bind:false});
  }
  assert.equal((await db.query("select has_table_privilege('service_role','referral_customers','UPDATE') v")).rows[0].v,false);
 });
 await db.close();
});
