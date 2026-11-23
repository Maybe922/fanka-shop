import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const modulePath=process.env.PGLITE_MODULE;
test('Actual order → worker → PostgreSQL delivery → buyer API (isolated, both networks)',{skip:!modulePath},async t=>{
 const {context,databaseAdapter,freshDatabase,restoreHarness}=await import('./helpers/payment-harness.mjs');
 const {POST:createOrder}=await import('../src/app/api/orders/route.ts');
 const {POST:worker}=await import('../src/app/api/internal/payments/usdt/reconcile/route.ts');
 const {GET:readOrder}=await import('../src/app/api/orders/[id]/route.ts');
 const {USDT_TOKEN,TRANSFER_TOPIC,recipientTopic,atomicAmount}=await import('../src/lib/bep20/core.ts');
 const {TRON_TOKEN,tronHex}=await import('../src/lib/trc20/core.ts');
 const bep='0xaf70d68c0bae1555411d99109b402d7457df2cab',tron='TRxrRkp3adSyUtQK1NYVA9VJVds1r4fhWb';
 const envBefore={...process.env};
 Object.assign(process.env,{USDT_BEP20_ENABLED:'true',USDT_BEP20_ADDRESS:bep,USDT_BEP20_RPC_URL:'https://bsc.test.invalid',USDT_BEP20_VERIFY_RPC_URL:'https://bsc-fallback.test.invalid',USDT_TRC20_ENABLED:'true',USDT_TRC20_ADDRESS:tron,USDT_RECONCILE_SECRET:'isolated-test-secret'});
 const buyer='00000000-0000-4000-a000-000000000001',product='00000000-0000-4000-a000-000000000002';
 let db,phase='creating',invoice,mode='valid',blockTime=Date.now(),head=100;
 const blockHash='0x'+'b'.repeat(64),tx='0x'+'a'.repeat(64),tronBlockId='0000000000000065'+'c'.repeat(48);
 const orderReq=(method,coupon=false)=>new Request('https://test.invalid/api/orders',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({productId:product,paymentMethod:method,...(coupon?{couponCode:"FLOW10",expectedAmountCents:12000}:{})})});
 const run=()=>worker(new Request('https://test.invalid/api/internal/payments/usdt/reconcile',{method:'POST',headers:{authorization:'Bearer isolated-test-secret'}}));
 const read=id=>readOrder(new Request('https://test.invalid/api/orders/'+id),{params:Promise.resolve({id})});
 const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
 function chainFetch(url,options={}){
  const u=new URL(url),body=options.body?JSON.parse(options.body):{};
  const json=d=>new Response(JSON.stringify(d),{headers:{date:new Date().toUTCString()}});
  if(u.hostname==='api.coinbase.com')return json({data:{currency:'USDT',rates:{CNY:'6.68'}}});
  if(mode==='unavailable'&&phase==='mined')return new Response('{}',{status:503});
  const amount=Number(invoice?.amount_micros??0)+(mode==='wrong-amount'?1:0);
  const time=Math.floor(blockTime/1000);
  if(u.hostname==='bsc.test.invalid'||u.hostname==='bsc-fallback.test.invalid'){
   if(mode==='archive'&&u.hostname==='bsc.test.invalid'&&body.method==='eth_getTransactionReceipt')return json({error:{code:-32602,message:'Archive restricted'}});
   const log={address:mode==='wrong-token'?'0x'+'1'.repeat(40):USDT_TOKEN,topics:[TRANSFER_TOPIC,mode==='self-transfer'?recipientTopic(bep):'0x'+'0'.repeat(64),recipientTopic(mode==='wrong-address'?'0x'+'2'.repeat(40):bep)],data:'0x'+BigInt(atomicAmount(amount||1)).toString(16).padStart(64,'0'),blockNumber:'0x65',blockHash,transactionHash:tx,logIndex:'0x0'};
   let result;
   switch(body.method){
    case 'eth_chainId':result='0x38';break;
    case 'eth_call':result='0x12';break;
    case 'eth_getBlockByNumber':{const event=body.params[0]==='0x65';result={number:event?'0x65':'0x'+head.toString(16),hash:blockHash,timestamp:'0x'+(event?time:Math.floor(Date.now()/1000)).toString(16)};break;}
    case 'eth_getLogs':result=phase==='mined'&&mode!=='no-transfer'?[log]:[];break;
    case 'eth_getTransactionReceipt':result={status:mode==='failed'?'0x0':'0x1',transactionHash:tx,blockNumber:'0x65',blockHash,logs:[log]};break;
    default:throw Error('Unexpected BSC method '+body.method);
   }
   return json({jsonrpc:'2.0',id:1,result});
  }
  if(u.hostname==='api.trongrid.io'){
   const p=u.pathname;
   if(p.endsWith('/getblockbynum')&&body.num===0)return json({blockID:'00000000000000001ebf88508a03865c71d452e25f4d51194196a1d22b6653dc'});
   if(p.endsWith('/getnowblock'))return json({blockID:head.toString(16).padStart(16,'0')+'c'.repeat(48),block_header:{raw_data:{number:head,timestamp:Date.now()}}});
   if(p.endsWith('/transactions/trc20'))return json({success:true,data:phase==='mined'&&mode!=='no-transfer'?[{transaction_id:tx.slice(2),type:'Transfer',to:mode==='wrong-address'?TRON_TOKEN:tron,value:String(amount),token_info:{address:mode==='wrong-token'?tron:TRON_TOKEN,decimals:6}}]:[],meta:{}});
   if(p.endsWith('/gettransactioninfobyid'))return json({id:tx.slice(2),blockNumber:101,blockTimeStamp:blockTime,receipt:{result:mode==='failed'?'REVERT':'SUCCESS'},log:[{address:tronHex(TRON_TOKEN).slice(2),topics:[TRANSFER_TOPIC.slice(2),mode==='self-transfer'?tronHex(tron).slice(2).padStart(64,'0'):'0'.repeat(64),tronHex(tron).slice(2).padStart(64,'0')],data:amount.toString(16).padStart(64,'0')}]});
   if(p.endsWith('/getblockbynum'))return json({blockID:tronBlockId,block_header:{raw_data:{number:101,timestamp:blockTime}},transactions:[{txID:tx.slice(2)}]});
   throw Error('Unexpected TRON path '+p);
  }
  throw Error('External network forbidden: '+u.hostname);
 }
 async function setup(method,coupon=false){
  db=await freshDatabase(modulePath);context.db=databaseAdapter(db);context.buyer={id:buyer,email:'buyer@example.invalid'};context.notices=[];
  context.fetch=async(...args)=>chainFetch(...args);phase='creating';mode='valid';head=100;
  await db.query('insert into auth.users values ($1)',[buyer]);
  await db.query("insert into products(id,name,price_cents) values ($1,'isolated-test-product',13000)",[product]);
  await db.query("insert into cards(product_id,secret) select $1,'TEST-CARD-'||n from generate_series(1,3)n",[product]);
  if(coupon){
   await db.exec(await readFile(new URL('../supabase/migrations/20261021_discount_codes.sql',import.meta.url),'utf8'));
   await db.exec("insert into discount_codes(code,kind,value) values('FLOW10','fixed',1000)");
  }
  const response=await createOrder(orderReq(method,coupon));assert.equal(response.status,200,await response.clone().text());
  const {orderId}=await response.json();assert.ok(orderId);
  invoice=(await db.query('select * from usdt_payments where order_id=$1',[orderId])).rows[0];
  blockTime=Math.ceil(new Date(invoice.created_at).getTime()/1000)*1000+1000;
  return orderId;
 }
 try{
  for(const method of ['usdt_bep20','usdt_trc20']){
   await t.test(method+' coupon route → discounted chain invoice → worker → one delivered card',async()=>{
    const id=await setup(method,true);
    assert.equal(await scalar('select amount_cents from orders where id=$1',[id]),12000);
    assert.equal(await scalar('select discount_cents from order_discounts where order_id=$1',[id]),1000);
    const base=Math.floor(12000/6.68)*10000;assert.ok(invoice.amount_micros>base&&invoice.amount_micros<base+10000);
    phase='mined';head=102;const r=await run();assert.equal(r.status,200);assert.deepEqual(await r.json(),{settled:1,needsReview:0});
    assert.equal((await (await read(id)).json()).status,'paid');
    assert.equal(await scalar("select count(*)::int from cards where status='sold'"),1);
    await db.close();
   });
   await t.test(method+' valid payment automatically delivers exactly one card and only owner can read it',async()=>{
    const id=await setup(method);
    assert.equal(await scalar("select count(*)::int from cards where status='reserved'"),1);
    const pending=await (await read(id)).json();assert.equal(pending.status,'pending');assert.equal(pending.secret,null);
    const denied=await worker(new Request('https://test.invalid/worker',{method:'POST'}));assert.equal(denied.status,401);
    phase='mined';head=102;const r=await run();assert.equal(r.status,200,await r.clone().text());assert.deepEqual(await r.json(),{settled:1,needsReview:0});
    const paid=await (await read(id)).json();assert.equal(paid.status,'paid');assert.equal(paid.paymentState,'paid');assert.match(paid.secret,/^TEST-CARD-/);assert.equal(paid.stockOut,false);
    const card=await scalar('select card_id from orders where id=$1',[id]);
    assert.deepEqual(await (await run()).json(),{settled:0,needsReview:0});
    assert.equal(await scalar("select count(*)::int from cards where status='sold'"),1);assert.equal(await scalar('select count(*)::int from usdt_receipts'),1);assert.equal(await scalar('select card_id from orders where id=$1',[id]),card);
    context.buyer={id:'00000000-0000-4000-a000-000000000099'};assert.equal((await read(id)).status,403);
    context.buyer=null;assert.equal((await read(id)).status,403);await db.close();
   });
   if(method==='usdt_bep20')await t.test('BEP20 restricted primary receipt still delivers via verified fallback',async()=>{
    const id=await setup(method);phase='mined';head=102;mode='archive';
    const r=await run();assert.equal(r.status,200);assert.deepEqual(await r.json(),{settled:1,needsReview:0});
    assert.match((await (await read(id)).json()).secret,/^TEST-CARD-/);await db.close();
   });
   await t.test(method+' overlapping workers cannot issue two cards',async()=>{
    const id=await setup(method);phase='mined';head=102;
    await Promise.all([run(),run()]);
    assert.equal((await (await read(id)).json()).status,'paid');
    assert.equal(await scalar("select count(*)::int from cards where status='sold'"),1);
    assert.equal(await scalar('select count(*)::int from usdt_receipts'),1);await db.close();
   });
   for(const bad of ['no-transfer','wrong-amount','wrong-token','wrong-address','self-transfer','failed','unavailable'])await t.test(method+' '+bad+' never issues a card',async()=>{
    const id=await setup(method);phase='mined';head=102;mode=bad;await run();
    const status=await (await read(id)).json();assert.equal(status.status,'pending');assert.equal(status.secret,null);assert.equal(await scalar('select count(*)::int from usdt_receipts'),0);
    if(['failed','unavailable'].includes(bad)){
     // A provider failure cannot consume the scan cursor or lose a later retry.
     assert.equal(Number(await scalar('select scanned_to from usdt_payments where order_id=$1',[id])),100);
     mode='valid';const retry=await run();assert.equal(retry.status,200);assert.equal((await (await read(id)).json()).status,'paid');
    }
    await db.close();
   });
   await t.test(method+' late payment goes to review without issuing stock',async()=>{
    const id=await setup(method);await db.query("update usdt_payments set created_at=now()-interval '2 minutes',expires_at=now()-interval '1 second' where order_id=$1",[id]);
    phase='mined';head=102;const r=await run();assert.equal(r.status,200);assert.deepEqual(await r.json(),{settled:0,needsReview:1});
    assert.equal((await (await read(id)).json()).secret,null);assert.equal(await scalar("select count(*)::int from cards where status='sold'"),0);await db.close();
   });
   await t.test(method+' payment mined before expiry can still deliver after inventory reservation expires',async()=>{
    const id=await setup(method);const created=new Date(Date.now()-1800000),expiry=new Date(Date.now()-600000);blockTime=Date.now()-900000;
    await db.query('update usdt_payments set created_at=$2,expires_at=$3 where order_id=$1',[id,created,expiry]);await db.query('update orders set expires_at=$2 where id=$1',[id,expiry]);await db.query('select expire_stale_orders()');
    invoice.created_at=created;invoice.expires_at=expiry;assert.equal(await scalar('select status from orders where id=$1',[id]),'expired');
    phase='mined';head=102;const r=await run();assert.equal(r.status,200);assert.equal((await (await read(id)).json()).status,'paid');assert.match((await (await read(id)).json()).secret,/^TEST-CARD-/);await db.close();
   });
  }
 }finally{restoreHarness();for(const name of Object.keys(process.env))if(!(name in envBefore))delete process.env[name];Object.assign(process.env,envBefore);if(db&&!db.closed)await db.close();}
});
