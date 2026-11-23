import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {freshDatabase,restoreHarness} from './helpers/payment-harness.mjs';
const modulePath=process.env.PGLITE_MODULE;
test('order and card database binding',{skip:!modulePath},async t=>{
 const db=await freshDatabase(modulePath);
 const user='00000000-0000-4000-a000-000000000001',product='00000000-0000-4000-a000-000000000002',otherProduct='00000000-0000-4000-a000-000000000003';
 const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
 const create=trade=>scalar("select create_order_reserved($1,$2,100,$3,null,now()+interval '20 minutes')",[product,trade,user]);
 const mismatchCount=()=>scalar('select count(*)::int from orders o join cards c on c.id=o.card_id where c.order_id is distinct from o.id or c.product_id is distinct from o.product_id');
 try{
  await db.query('insert into auth.users values($1)',[user]);
  await db.query("insert into products(id,name,price_cents) values($1,'card',100),($2,'other',200)",[product,otherProduct]);
  await db.query("insert into cards(product_id,secret) select $1,'BINDING-TEST-'||n from generate_series(1,8)n",[product]);
  const first=await create('BIND-FIRST'),second=await create('BIND-SECOND');
  const card=await scalar('select card_id from orders where id=$1',[first]);
  await t.test('reservation and repeated payment callbacks retain exactly the same card and trade number',async()=>{
   assert.equal(await scalar('select order_id from cards where id=$1',[card]),first);
   const original=await scalar("select deliver_order('BIND-FIRST')");
   for(let i=0;i<3;i++)assert.equal(await scalar("select deliver_order('BIND-FIRST')"),original);
   assert.equal(await scalar('select card_id from orders where id=$1',[first]),card);
   assert.equal(await scalar('select trade_order_id from orders where id=(select order_id from cards where id=$1)',[card]),'BIND-FIRST');
   assert.equal(await mismatchCount(),0);
  });
  await t.test('database rejects a second order claiming one card or a second card claiming one order',async()=>{
   await assert.rejects(db.query('update orders set card_id=$1 where id=$2',[card,second]),e=>e.code==='23505');
   await assert.rejects(db.query('update cards set order_id=$1 where id=(select card_id from orders where id=$2)',[first,second]),e=>e.code==='23505');
   assert.equal(await mismatchCount(),0);
  });
  await t.test('database rejects unilateral unlinking, missing parents and cross-product binding',async()=>{
   for(const [sql,args] of [
    ['update orders set card_id=null where id=$1',[first]],
    ['update cards set order_id=null where id=$1',[card]],
    ['update orders set product_id=$1 where id=$2',[otherProduct,first]],
    ['update cards set product_id=$1 where id=$2',[otherProduct,card]],
    ['delete from orders where id=$1',[first]],
    ['delete from cards where id=$1',[card]],
   ])await assert.rejects(db.query(sql,args),e=>e.code==='23503');
   assert.equal(await mismatchCount(),0);
  });
  await t.test('cancellation and expiry release only reservations; late payment gets its own available card',async()=>{
   const released=await scalar('select card_id from orders where id=$1',[second]);
   assert.equal(await scalar('select cancel_buyer_order($1,$2)',[second,user]),'cancelled');
   assert.equal(await scalar('select card_id from orders where id=$1',[second]),null);
   assert.equal(await scalar('select order_id from cards where id=$1',[released]),null);
   const next=await create('BIND-NEXT');
   await scalar("select deliver_order('BIND-SECOND')");
   assert.notEqual(await scalar('select card_id from orders where id=$1',[second]),await scalar('select card_id from orders where id=$1',[next]));
   await db.query("update orders set expires_at=now()-interval '1 second' where id=$1",[next]);
   await scalar('select expire_stale_orders()');
   assert.equal(await scalar('select card_id from orders where id=$1',[next]),null);
   await scalar("select deliver_order('BIND-NEXT')");
   assert.equal(await mismatchCount(),0);
   assert.equal(await scalar('select card_id from orders where id=$1',[first]),card);
  });
  await t.test('failed payment creation can delete a reservation, and a paid stockout can remain unbound',async()=>{
   const cancelled=await create('BIND-ROLLBACK');await scalar('select cancel_order($1)',[cancelled]);
   assert.equal(await scalar('select count(*)::int from orders where id=$1',[cancelled]),0);
   await db.query("insert into orders(product_id,trade_order_id,amount_cents,status,user_id) values($1,'BIND-STOCKOUT',100,'paid',$2)",[product,user]);
   assert.equal(await scalar("select card_id from orders where trade_order_id='BIND-STOCKOUT'"),null);
  });
  await t.test('migration can be reapplied without changing order or card data',async()=>{
   const before=JSON.stringify([(await db.query('select * from orders order by id')).rows,(await db.query('select * from cards order by id')).rows]);
   await db.exec(await readFile(new URL('../supabase/migrations/20261024_order_card_binding.sql',import.meta.url),'utf8'));
   assert.equal(JSON.stringify([(await db.query('select * from orders order by id')).rows,(await db.query('select * from cards order by id')).rows]),before);
   assert.equal(await scalar("select count(*)::int from pg_constraint where conname in ('orders_card_binding_fk','cards_order_binding_fk') and condeferrable and condeferred and convalidated"),2);
  });
 }finally{await db.close();restoreHarness();}
});
