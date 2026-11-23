import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const modulePath=process.env.PGLITE_MODULE;
test('Coupon rules, real API routes and atomic payment reservations', {skip: !modulePath}, async t => {
 const {context,databaseAdapter,freshDatabase,restoreHarness}=await import('./helpers/payment-harness.mjs');
 const {POST:create}=await import('../src/app/api/orders/route.ts');
 const {POST:quote}=await import('../src/app/api/coupons/quote/route.ts');
 const admin=await import('../src/app/api/admin/coupons/route.ts');
 const {couponSaveInput}=await import('../src/lib/coupons/policy.ts');
 const user='00000000-0000-4000-a000-000000000001', product='00000000-0000-4000-a000-000000000002', other='00000000-0000-4000-a000-000000000003';
 const adminBefore=process.env.ADMIN_EMAILS;process.env.ADMIN_EMAILS='admin@example.invalid';
 let db, gateway=[];
 const req=(path,body,method='POST',origin='https://test.invalid')=>new Request('https://test.invalid'+path,{method,headers:{'content-type':'application/json',origin},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
 const payload={code:'welcome10',kind:'fixed',value:1000,min_amount_cents:0,product_id:null,starts_at:null,ends_at:null,enabled:true};
 async function setup(){
  if(db)await db.close(); db=await freshDatabase(modulePath);
  await db.exec(await readFile(new URL('../supabase/migrations/20261021_discount_codes.sql',import.meta.url),'utf8'));
  context.db=databaseAdapter(db);context.buyer={id:user,email:'admin@example.invalid'};
  await db.query('insert into auth.users values($1)',[user]);
  await db.query("insert into products(id,name,price_cents) values($1,'coupon test',13000),($2,'other',500)",[product,other]);
  await db.query("insert into cards(product_id,secret) select $1,'TEST-'||n from generate_series(1,5)n",[product]);
  const res=await admin.POST(req('/api/admin/coupons',payload));assert.equal(res.status,200,await res.clone().text());
  gateway=[];context.wechatCreate=async args=>{gateway.push(args);return {payUrl:'https://test.invalid/pay',qrCode:'weixin://test'};};
 }
 const preview=()=>quote(req('/api/coupons/quote',{productId:product,code:' welcome10 '}));
 const buy=(extra={})=>create(req('/api/orders',{productId:product,couponCode:'WELCOME10',expectedAmountCents:12000,...extra}));
 const reserve=(method='wechat',extra={})=>context.db.rpc('create_coupon_order',{p_code:'WELCOME10',p_product_id:product,p_expected_amount_cents:12000,p_trade_order_id:'TEST-'+crypto.randomUUID(),p_user_id:user,p_email:null,p_ip:null,p_payment_method:method,...extra});
 try{
  await t.test('admin authorization, CSRF, duplicate code, validation, edit, pause and list',async()=>{
   await setup();
   let list=await (await admin.GET(req('/api/admin/coupons',undefined,'GET'))).json();assert.equal(list.total,1);const id=list.items[0].id;
   assert.equal((await admin.POST(req('/api/admin/coupons',payload))).status,409);
   assert.equal((await admin.POST(req('/api/admin/coupons',payload,'POST','https://evil.invalid'))).status,403);
   assert.equal((await admin.POST(req('/api/admin/coupons',{...payload,kind:'percent',value:100}))).status,400);
   assert.equal((await admin.POST(req('/api/admin/coupons',{...payload,id,code:'RENAMED'}))).status,503);
   assert.equal((await admin.POST(req('/api/admin/coupons',{...payload,id,value:2000}))).status,200);
   assert.equal((await (await preview()).json()).amountCents,11000);
   assert.equal((await admin.PATCH(req('/api/admin/coupons',{id,enabled:false},'PATCH'))).status,200);
   assert.equal((await preview()).status,400);
   context.buyer={id:user,email:'buyer@example.invalid'};
   assert.equal((await admin.GET(req('/api/admin/coupons',undefined,'GET'))).status,403);
   assert.equal((await admin.POST(req('/api/admin/coupons',payload))).status,403);
   context.buyer=null;assert.equal((await preview()).status,401);assert.equal((await buy()).status,401);
  });
  await t.test('fixed, percent, floor rounding and minimum one cent; validation',async()=>{
   await setup();assert.deepEqual(await (await preview()).json(),{code:'WELCOME10',originalAmountCents:13000,discountCents:1000,amountCents:12000});
   await db.exec("update discount_codes set kind='percent',value=15;update products set price_cents=999 where id='"+product+"'");
   assert.equal((await (await preview()).json()).amountCents,850);
   await db.exec("update discount_codes set kind='fixed',value=100000");assert.equal((await (await preview()).json()).amountCents,1);
   await db.exec('update products set price_cents=1');assert.equal((await preview()).status,400);
   assert.equal(couponSaveInput.safeParse({...payload,code:'WELCOME10',value:1.5}).success,false);
   assert.equal(couponSaveInput.safeParse({...payload,starts_at:'2026-10-22T00:00:00Z',ends_at:'2026-10-21T00:00:00Z'}).success,false);
  });
  await t.test('expired, future, minimum, wrong product, inactive and contact-only reject without inventory writes',async()=>{
   await setup();
   for(const change of ["ends_at=now()-interval '1 day'","starts_at=now()+interval '1 day'",'min_amount_cents=14000',"product_id='"+other+"'",'enabled=false']){
    await db.exec('update discount_codes set starts_at=null,ends_at=null,min_amount_cents=0,product_id=null,enabled=true');
    await db.exec('update discount_codes set '+change);assert.equal((await buy()).status,409,change);
   }
   await db.exec('update discount_codes set enabled=true,product_id=null;update products set contact_only=true');assert.equal((await buy()).status,409);
   await db.exec('update products set contact_only=false,is_active=false');assert.equal((await buy()).status,404);
   assert.equal(await scalar('select count(*)::int from orders'),0);assert.equal(await scalar("select count(*)::int from cards where status='reserved'"),0);
  });
  await t.test('WeChat charges authoritative discounted amount, snapshot survives rule changes, paid stats',async()=>{
   await setup();const r=await buy();assert.equal(r.status,200,await r.clone().text());const {orderId}=await r.json();
   assert.equal(gateway[0].totalFeeYuan,'120.00');assert.equal(await scalar('select amount_cents from orders where id=$1',[orderId]),12000);
   await db.exec('update discount_codes set value=5000,enabled=false');
   assert.equal(await scalar('select discount_cents from order_discounts where order_id=$1',[orderId]),1000);
   await db.query('select deliver_order(trade_order_id) from orders where id=$1',[orderId]);
   const list=await (await admin.GET(req('/api/admin/coupons',undefined,'GET'))).json();assert.equal(list.items[0].paid_uses,1);assert.equal(list.items[0].total_discount_cents,1000);
  });
  await t.test('tampered and stale preview cannot set prices; missing coupon never silently charges full price',async()=>{
   await setup();assert.equal((await buy({expectedAmountCents:1})).status,409);
   assert.equal((await buy({couponCode:'NOEXIST'})).status,409);
   assert.equal((await buy({expectedAmountCents:undefined})).status,400);
   await db.exec('update discount_codes set value=2000');assert.equal((await buy()).status,409);
   assert.equal(gateway.length,0);assert.equal(await scalar('select count(*)::int from orders'),0);
  });
  await t.test('sold out, gateway rejection and uncertain timeout preserve correct inventory and snapshots',async()=>{
   await setup();context.wechatCreate=async()=>({payUrl:null,raw:{test:true}});assert.equal((await buy()).status,502);
   assert.equal(await scalar('select count(*)::int from order_discounts'),0);assert.equal(await scalar("select count(*)::int from cards where status='reserved'"),0);
   context.wechatCreate=async()=>{throw Error('timeout')};assert.equal((await buy()).status,502);
   assert.equal(await scalar('select count(*)::int from order_discounts'),1);
   await db.exec("delete from cards where status='unsold'");assert.equal((await buy()).status,409);
  });
  await t.test('all coupon RPCs/tables deny browser roles',async()=>{
   await setup();
   const rows=(await db.query("select p.oid::regprocedure::text name,has_function_privilege('anon',p.oid,'execute') a,has_function_privilege('authenticated',p.oid,'execute') b from pg_proc p where proname in ('coupon_quote','create_coupon_order','coupon_admin_list')")).rows;
   assert.equal(rows.length,3);for(const r of rows){assert.equal(r.a,false,r.name);assert.equal(r.b,false,r.name);}
   for(const table of ['discount_codes','order_discounts'])assert.equal(await scalar("select has_table_privilege('authenticated',$1,'select')",[table]),false);
  });
  for(const method of ['usdt_bep20','usdt_trc20'])await t.test(method+' discounted invoice settles once using existing delivery; stale FX rolls back',async()=>{
   await setup();const tron=method==='usdt_trc20';const extra={p_recipient:tron?'TRxrRkp3adSyUtQK1NYVA9VJVds1r4fhWb':'0xaf70d68c0bae1555411d99109b402d7457df2cab',p_rate_cny:6.68,p_rate_fetched_at:new Date().toISOString(),p_start_block:100};
   const bad=await reserve(method,{...extra,p_rate_fetched_at:'2020-01-01T00:00:00Z'});assert.equal(bad.error.message,'INVALID_USDT_QUOTE');assert.equal(await scalar('select count(*)::int from orders'),0);
   const r=await reserve(method,extra);assert.equal(r.error,null);const id=r.data.orderId;
   const invoice=(await db.query('select * from usdt_payments where order_id=$1',[id])).rows[0];
   assert.equal(await scalar('select amount_cents from orders where id=$1',[id]),12000);
   const base=Math.floor(12000/6.68)*10000;assert.ok(Number(invoice.amount_micros)>base&&Number(invoice.amount_micros)<base+10000);
   const args={p_order_id:id,p_tx_hash:'0x'+'a'.repeat(64),p_log_index:0,p_block_number:101,p_block_hash:'0x'+'b'.repeat(64),p_block_time:new Date(new Date(invoice.created_at).getTime()+1000).toISOString(),p_recipient:invoice.recipient,p_token:invoice.token,p_amount_atomic:String(BigInt(invoice.amount_micros)*(tron?1n:1000000000000n))};
   assert.equal((await context.db.rpc('settle_usdt_payment',args)).data,true);assert.equal((await context.db.rpc('settle_usdt_payment',args)).data,true);
   assert.equal(await scalar("select count(*)::int from cards where status='sold'"),1);
  });
  await t.test('legacy order path stays full price and coupon orders retain pending limits',async()=>{
   await setup();const legacy=await create(req('/api/orders',{productId:product}));assert.equal(legacy.status,200);assert.equal(gateway[0].totalFeeYuan,'130.00');
   assert.equal((await buy()).status,200);assert.equal((await buy()).status,200);assert.equal((await buy()).status,429);
  });
 }finally{if(db)await db.close();if(adminBefore===undefined)delete process.env.ADMIN_EMAILS;else process.env.ADMIN_EMAILS=adminBefore;restoreHarness();}
});
