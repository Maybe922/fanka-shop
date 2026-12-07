import {test} from 'node:test';
import assert from 'node:assert/strict';
import {context,freshDatabase,databaseAdapter,restoreHarness} from './helpers/payment-harness.mjs';
const {parseSession,canonicalJson}=await import('../src/lib/recharge/policy.ts');
const {interpretResponse}=await import('../src/lib/recharge/provider.ts');
const {publicRecharge,listRechargeOrders,redeemedOrderIds}=await import('../src/lib/recharge/server.ts');
const {POST,GET}=await import('../src/app/api/recharge/orders/[id]/route.ts');
const {GET:listRoute}=await import('../src/app/api/recharge/orders/route.ts');
const list=(query='')=>listRoute(new Request(`https://test.invalid/api/recharge/orders${query}`));

const modulePath=process.env.PGLITE_MODULE;
const account={user:{email:'Buyer@example.invalid'},accessToken:'isolated-session-value',expires:'2030-01-01',account:{planType:'free'},extra:{retain:'all fields'}};
const providerId='SJ-original';
test('recharge session validation preserves full JSON, requires account confirmation, rejects active subscriptions',()=>{
  assert.deepEqual(parseSession(JSON.stringify(account)),{credential:account,email:'buyer@example.invalid'});
  for(const raw of ['', 'token', '{}','[]',JSON.stringify({accessToken:'token'}),JSON.stringify({...account,accessToken:''}),JSON.stringify({...account,account:{planType:'team'}}),JSON.stringify({...account,account:{planType:'plus'}}),'x'.repeat(50000)])assert.throws(()=>parseSession(raw));
  assert.equal(canonicalJson({b:{y:1,x:2},a:[2,1]}),canonicalJson({a:[2,1],b:{x:2,y:1}}));
});
test('recharge accepts an explicitly inactive personal subscription without rewriting the Session',()=>{
  for(const fields of [
    {structure:'personal',planType:'plus',isPaidSubscriptionActive:false},
    {structure:' PERSONAL ',planType:'free',plan_type:' Pro ',isPaidSubscriptionActive:false},
  ]){
    const credential={...account,account:fields};
    assert.deepEqual(parseSession(JSON.stringify(credential)),{credential,email:'buyer@example.invalid'});
  }
  for(const fields of [
    {structure:'personal',planType:'free',isPaidSubscriptionActive:true},
    {structure:'personal',planType:' Go '},
    {structure:'personal',planType:'free',plan_type:'prolite'},
    {structure:'personal',planType:'plus',isPaidSubscriptionActive:'false'},
    {structure:'workspace',planType:'free',isPaidSubscriptionActive:false},
    {structure:'personal',planType:'free',plan_type:'team',isPaidSubscriptionActive:false},
    {planType:'plus',isPaidSubscriptionActive:false},
  ]) assert.throws(()=>parseSession(JSON.stringify({...account,account:fields})),/付费会员|团队或企业/);
});
test('upstream truth table, original ID, Retry-After and sensitive-message filtering',()=>{
  const call=(status,body,method='GET',header=null)=>interpretResponse(status,body,header,method,providerId,['isolated-session-value','ABCD1234EFGH5678']);
  const body=(status,final=false)=>({ok:true,trace_id:'tr_123',data:{order_id:providerId,status,final}});
  assert.equal(call(200,body('succeeded',true)).state,'succeeded');
  assert.equal(call(200,body('failed',true)).state,'failed');
  for(const s of ['succeeded','failed'])assert.equal(call(200,body(s)).state,'unknown');
  assert.equal(call(200,body('processing')).state,'processing');
  const verifying=call(200,body('verifying'));assert.equal(verifying.state,'processing');assert.equal(verifying.confirmed,false);assert.match(verifying.message,/核验/);
  assert.equal(call(200,body('pending')).state,'unknown');
  assert.equal(call(200,body('succeeded',true)).requestId,'tr_123');
  const declined=call(200,{...body('failed',true),data:{...body('failed',true).data,reason_code:'SANDBOX_DECLINED',card_released:true,message:'支付未通过'}});
  assert.equal(declined.errorCode,'SANDBOX_DECLINED');assert.equal(declined.message,'支付未通过');
  assert.equal(call(200,{ok:true}).state,'unknown');
  assert.equal(call(200,{...body('succeeded',true),data:{...body('succeeded',true).data,order_id:'wrong'}}).state,'unknown');
  assert.equal(call(404,{ok:false,error:{code:'ORDER_NOT_FOUND'}}).state,'unknown');
  assert.equal(call(503,null).state,'unknown');
  assert.equal(call(403,'error code:1010').state,'blocked');
  const auth=call(401,{ok:false,trace_id:'tr_9',error:{code:'AUTH_INVALID',message:'API Key 无效或已重置，请核对密钥'}},'POST');
  assert.equal(auth.state,'blocked');assert.equal(auth.errorCode,'AUTH_INVALID');assert.equal(auth.message.includes('API Key'),false);
  const expired=call(422,{ok:false,trace_id:'tr_8',error:{code:'SESSION_EXPIRED',message:'客户 ChatGPT 登录凭证已失效',card_locked:false}},'POST');
  assert.equal(expired.state,'blocked');assert.equal(expired.message,'客户 ChatGPT 登录凭证已失效');assert.equal(expired.requestId,'tr_8');
  for(const code of ['SERVICE_NOT_READY','ORDER_WORKER_OFFLINE','ORDER_QUEUE_BUSY']){
    assert.equal(call(503,{ok:false,error:{code}},'POST','60').state,'retryable');
    assert.equal(call(503,{ok:false,error:{code}},'GET','60').state,'unknown');
  }
  assert.equal(call(429,null,'GET','60').delay,60);
  const date=new Date(Date.now()+120000).toUTCString();assert.ok(call(503,null,'GET',date).delay>=119);
  assert.equal(call(200,{...body('processing'),data:{...body('processing').data,next_poll_seconds:4}}).delay,15);
  assert.equal(call(200,{ok:false,error:{code:'ORDER_RESULT_UNAVAILABLE',retry_after_seconds:90}}).delay,90);
  assert.equal(call(422,{ok:false,error:{message:'card ABCD1234EFGH5678 token isolated-session-value'}}).message.includes('ABCD1234'),false);
  assert.equal(call(422,{ok:false,error:{message:JSON.stringify(account)}}).message.includes('isolated-session'),false);
});
test('five-minute / twenty-query cap survives reload and never marks unknown as failed',()=>{
  const base={provider_order_id:'SJ-test',state:'unknown',confirmed:false,account_email:'a@example.invalid',message:'waiting',next_poll_at:new Date().toISOString(),created_at:new Date().toISOString(),poll_count:0,post_count:1};
  assert.equal(publicRecharge(base).stopped,false);
  assert.equal(publicRecharge({...base,poll_count:20}).stopped,true);
  const result=publicRecharge({...base,created_at:new Date(Date.now()-301000).toISOString()});
  assert.equal(result.stopped,true);assert.equal(result.confirmed,false);assert.equal(result.state,'unknown');
});

test('recharge lifecycle against isolated PostgreSQL and mocked upstream', {skip:!modulePath},async t=>{
  let db,orders=[],calls=[];
  const user='00000000-0000-4000-a000-000000000001', product='00000000-0000-4000-a000-000000000002', other='00000000-0000-4000-a000-000000000003';
  const originalEnv={...process.env};
  process.env.HONGYUN_API_KEY='hyv3_isolated_test';process.env.HONGYUN_RECHARGE_ENABLED='true';process.env.HONGYUN_PRODUCT_MAP=JSON.stringify({[product]:'chatgpt_card'});
  const request=(id,body,method='POST',origin='https://test.invalid')=>new Request(`https://test.invalid/api/recharge/orders/${id}`,{method,headers:{origin,'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const input={session:JSON.stringify(account),confirmedEmail:'buyer@example.invalid',consent:true};
  const submit=(id=orders[0],body=input,origin='https://test.invalid')=>POST(request(id,body,'POST',origin),{params:Promise.resolve({id})});
  const poll=(id=orders[0])=>GET(request(id,undefined,'GET'),{params:Promise.resolve({id})});
  const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
  const due=()=>db.exec("update recharge_orders set next_poll_at=now()-interval '1 second',lease_until=null");
  const respond=(status='processing',confirmed=false,http=200,error)=>{context.fetch=async(url,init)=>{
    calls.push({url,init});
    const sent=init.body?JSON.parse(init.body):null;
    const orderId=sent?.order_id??url.split('/').at(-1);
    return Response.json(error?{ok:false,error,trace_id:'tr_isolated'}:{ok:true,trace_id:'tr_isolated',data:{order_id:orderId,status,final:confirmed,next_poll_seconds:4}},{status:http});
  };};
  async function setup(){
    if(db)await db.close();db=await freshDatabase(modulePath);
    context.db=databaseAdapter(db);context.buyer={id:user,email:'shop@example.invalid'};
    await db.query('insert into auth.users values($1),($2)',[user,other]);
    await db.query("insert into products(id,name,price_cents) values($1,'Plus card',10000)",[product]);
    orders=[];
    for(let i=0;i<3;i++){
      await db.query("insert into cards(product_id,secret) values($1,$2)",[product,'ABCDEFGHIJKLMNOP'.slice(0,15)+i]);
      const id=await scalar("select create_order_reserved_limited($1,$2,10000,$3,'shop@example.invalid',now()+interval '20 minutes',null)",[product,'ORDER-'+i,user]);
      await db.query('select deliver_order($1)',['ORDER-'+i]);orders.push(id);
    }
    calls=[];respond();
  }
  try{
    await t.test('customer disable preserves paid/card records and blocks lists, HTTP and database fulfillment',async()=>{
      await setup();
      const before=(await db.query('select status,card_id,user_id from orders where id=$1',[orders[0]])).rows[0];
      await db.query('select disable_order_customer($1,$2)',['ORDER-0','Customer refund approved; external refund handled by merchant']);
      const after=(await db.query('select status,card_id,user_id from orders where id=$1',[orders[0]])).rows[0];
      assert.deepEqual(after,before);
      assert.equal(await scalar('select status from cards where id=$1',[before.card_id]),'sold');
      assert.equal((await listRechargeOrders(user,'history',0,orders[0])).items.some(o=>o.id===orders[0]),false);
      assert.equal((await submit()).status,404);
      const disabled=await poll();assert.equal(disabled.status,404);assert.equal((await disabled.json()).code,undefined,'a disabled order must not look resubmittable');
      assert.equal(calls.length,0);
      await assert.rejects(db.query('select recharge_begin($1,$2,$3,$4,$5,$6,$7)',[orders[0],user,before.card_id,'a'.repeat(64),'b'.repeat(64),'chatgpt_card','test@example.invalid']),/ORDER_CUSTOMER_DISABLED/);
      assert.equal(await scalar('select count(*) from recharge_orders'),0);
      // Before any submit there is no ledger row; the poll says so with a machine-readable code.
      const missing=await poll(orders[1]);assert.equal(missing.status,404);
      assert.deepEqual(await missing.json(),{error:'该订单尚未提交本站充值',code:'RECHARGE_NOT_FOUND'});assert.equal(calls.length,0);
      await submit(orders[1]);assert.equal(calls.length,1,'other orders still work');
      await assert.rejects(db.query('select disable_order_customer($1,$2)',['ORDER-1','refund']),/RECHARGE_REVIEW/);
      assert.equal(await scalar('select customer_disabled_at from orders where id=$1',[orders[1]]),null);
      for(const role of ['anon','authenticated']){
        await db.exec(`set role ${role}`);
        await assert.rejects(db.query('select disable_order_customer($1,$2)',['ORDER-2','refund']),e=>e.code==='42501');
        await db.exec('reset role');
      }
    });
    await t.test('only confirmed successful recharge marks its own paid order redeemed',async()=>{
      await setup();
      assert.deepEqual([...await redeemedOrderIds(user,orders)],[]);
      respond('succeeded',false,200);await submit();
      assert.deepEqual([...await redeemedOrderIds(user,orders)],[]);
      await due();respond('succeeded',true,200);await poll();
      assert.deepEqual([...await redeemedOrderIds(user,orders)],[orders[0]]);
      assert.deepEqual([...await redeemedOrderIds(other,orders)],[]);
      assert.deepEqual([...await redeemedOrderIds(user,[orders[1]])],[]);
      await db.exec("update recharge_orders set state='failed',confirmed=true");
      assert.deepEqual([...await redeemedOrderIds(user,orders)],[]);
      await assert.rejects(db.exec("update recharge_orders set state='succeeded',confirmed=false"),e=>e.code==='23514');
      await db.exec("update recharge_orders set state='processing',confirmed=false");
      assert.deepEqual([...await redeemedOrderIds(user,orders)],[]);
      assert.deepEqual([...await redeemedOrderIds(user,[])],[]);
    });
    await t.test('recent purchases use paid time and include the exact seven-day boundary; history keeps old cards usable',async()=>{
      await setup();
      const now=Date.parse('2026-10-24T12:00:00.000Z'),cutoff=now-7*86400000;
      for(const [i,time] of [cutoff,cutoff-1,now-1000].entries())await db.query('update orders set paid_at=$1 where id=$2',[new Date(time).toISOString(),orders[i]]);
      const recent=await listRechargeOrders(user,'recent',0,'',now);
      assert.deepEqual(new Set(recent.items.map(o=>o.id)),new Set([orders[0],orders[2]]));
      const history=await listRechargeOrders(user,'history',0,'',now);
      assert.equal(history.items.length,3);assert.equal(history.hasMore,false);
      assert.equal((await listRechargeOrders(other,'history',0,orders[1],now)).items.length,0);
      assert.equal((await listRechargeOrders(user,'recent',0,orders[1],now)).items.some(o=>o.id===orders[1]),false);
      assert.equal((await submit(orders[1])).status,200);assert.equal(calls.length,1);
      assert.equal((await list('?scope=history')).status,200);
      for(const query of ['?scope=all','?page=-1','?page=NaN','?page=1.5','?order=bad'])assert.equal((await list(query)).status,400);
      assert.equal((await list('?scope=history&page=1')).status,200);
    });
    await t.test('history pagination reaches older cards and an order link pins its own record beyond page one',async()=>{
      await setup();
      await db.query("update orders set paid_at='2020-01-01' where id=$1",[orders[0]]);
      for(let i=0;i<101;i++){
        await db.query('insert into cards(product_id,secret) values($1,$2)',[product,`HISTORYCARD${String(i).padStart(5,'0')}`]);
        await scalar("select create_order_reserved_limited($1,$2,10000,$3,'shop@example.invalid',now()+interval '20 minutes',null)",[product,'EXTRA-'+i,user]);
        await db.query('select deliver_order($1)',['EXTRA-'+i]);
        await db.query("update orders set created_at=now()-interval '2 hours' where trade_order_id=$1",['EXTRA-'+i]);
      }
      await submit(orders[0]);
      const first=await listRechargeOrders(user,'history');
      assert.equal(first.items.length,100);assert.equal(first.hasMore,true);assert.ok(!first.items.some(o=>o.id===orders[0]));
      const second=await listRechargeOrders(user,'history',1);
      assert.equal(second.items.length,4);assert.equal(second.hasMore,false);
      assert.equal(new Set([...first.items,...second.items].map(o=>o.id)).size,104);
      assert.equal(second.items.find(o=>o.id===orders[0]).recharge.state,'processing');
      const pinned=await (await list(`?scope=history&order=${orders[0]}`)).json();
      assert.equal(pinned.items[0].id,orders[0]);assert.equal(pinned.items[0].recharge.state,'processing');
      assert.equal(pinned.items.length,101);
      context.buyer={id:other};assert.deepEqual((await (await list(`?scope=history&order=${orders[0]}`)).json()).items,[]);
      assert.equal(calls.length,1);
    });
    await t.test('auth, CSRF, ownership and unpaid orders fail before supplier calls',async()=>{
      await setup();context.buyer=null;assert.equal((await submit()).status,401);assert.equal((await list()).status,401);
      context.buyer={id:other};assert.equal((await submit()).status,404);
      context.buyer={id:user};assert.equal((await submit(undefined,input,'https://evil.invalid')).status,403);
      assert.equal((await submit(undefined,{...input,consent:false})).status,400);
      assert.equal((await submit(undefined,{...input,confirmedEmail:'wrong@example.invalid'})).status,400);
      assert.equal((await submit('not-a-uuid')).status,400);
      await db.query("update orders set status='pending' where id=$1",[orders[0]]);assert.equal((await submit()).status,404);
      assert.equal(calls.length,0);
    });
    await t.test('inactive personal subscription reaches the provider with original fields',async()=>{
      await setup();
      const credential={...account,account:{structure:'personal',planType:'plus',isPaidSubscriptionActive:false}};
      const denied={...credential,account:{...credential.account,isPaidSubscriptionActive:true}};
      assert.equal((await submit(orders[0],{...input,session:JSON.stringify(denied)})).status,400);
      assert.equal(calls.length,0);
      assert.equal((await submit(orders[0],{...input,session:JSON.stringify(credential)})).status,200);
      assert.equal(calls.length,1);
      assert.deepEqual(JSON.parse(calls[0].init.body).session,credential);
    });
    await t.test('persist-before-send, correct headers, original complete session, dedupe concurrent tabs',async()=>{
      await setup();let rowsAtSend=0;const fetch=context.fetch;
      context.fetch=async(...args)=>{rowsAtSend=await scalar('select count(*)::int from recharge_orders');return fetch(...args);};
      const results=await Promise.all([submit(),submit(),submit()]);
      for(const r of results)assert.equal(r.status,200,await r.clone().text());
      assert.equal(rowsAtSend,1);assert.equal(calls.length,1);
      const {init,url}=calls[0];assert.equal(url,'https://hongyunai.pro/api/v3/orders');
      assert.equal(init.headers.Authorization,'Bearer hyv3_isolated_test');assert.equal(init.redirect,'error');
      const sent=JSON.parse(init.body);assert.deepEqual(Object.keys(sent).sort(),['cdk','order_id','session']);assert.deepEqual(sent.session,account);assert.match(sent.cdk,/^[A-Z0-9]{16}$/);
      assert.equal(sent.order_id,'SJ-'+orders[0].replaceAll('-',''));
      const stored=JSON.stringify((await db.query('select * from recharge_orders')).rows);
      assert.ok(!stored.includes(account.accessToken));assert.ok(!stored.includes(sent.cdk));
      assert.equal((await submit(undefined,{...input,session:JSON.stringify({...account,accessToken:'changed-token'})})).status,409);
      assert.equal(calls.length,1);
    });
    await t.test('timeout persists unknown; retries only GET, polls throttle globally and terminal confirms once',async()=>{
      await setup();context.fetch=async(...args)=>{calls.push(args);throw Error('network interrupted');};
      assert.equal((await (await submit()).json()).state,'unknown');assert.equal(calls.length,1);
      await submit();assert.equal(calls.length,1);
      respond('succeeded',true,200);await due();
      const values=await Promise.all([poll(),poll(),poll()]);assert.equal(calls.length,2);
      assert.ok((await Promise.all(values.map(r=>r.json()))).some(v=>v.state==='succeeded'));
      assert.equal(calls.at(-1).init.method,'GET');assert.equal(calls.at(-1).init.body,undefined);
      await due();const result=await (await poll()).json();assert.equal(result.state,'succeeded');assert.equal(result.confirmed,true);assert.equal(calls.length,2);
    });
    await t.test('safe overload retry uses identical original id, payload and cooldown; never resends GET failures',async()=>{
      await setup();respond('',false,503,{code:'ORDER_QUEUE_BUSY',retry_after_seconds:60});
      const first=await (await submit()).json();assert.equal(first.state,'retryable');assert.ok(first.nextPollSeconds>=59);
      await submit();assert.equal(calls.length,1);await poll();assert.equal(calls.length,1);
      await due();respond();await submit();assert.equal(calls.length,2);assert.equal(calls[0].init.body,calls[1].init.body);
      await due();respond('',false,503,{code:'SERVICE_NOT_READY'});assert.equal((await (await poll()).json()).state,'unknown');
      await submit();assert.equal(calls.length,3);
    });
    await t.test('404/unconfirmed results stay unknown; confirmed failure never auto resubmits',async()=>{
      await setup();respond('',false,404,{code:'ORDER_NOT_FOUND'});assert.equal((await (await submit()).json()).state,'unknown');
      await due();respond('succeeded',false,200);assert.equal((await (await poll()).json()).state,'unknown');
      await due();respond('failed',true,200);assert.equal((await (await poll()).json()).state,'failed');
      const n=calls.length;await due();await submit();await poll();assert.equal(calls.length,n);
    });
    await t.test('persistent poll limit/deadline and database lease prevent restart/resubmit races',async()=>{
      await setup();await submit();await due();await db.exec('update recharge_orders set poll_count=20');
      assert.equal((await (await poll()).json()).stopped,true);assert.equal(calls.length,1);
      await db.exec("update recharge_orders set poll_count=0,created_at=now()-interval '6 minutes'");
      assert.equal((await (await poll()).json()).stopped,true);assert.equal(calls.length,1);
      await db.exec("update recharge_orders set created_at=now(),state='submitting',lease_until=now()+interval '30 seconds'");
      await poll();assert.equal(calls.length,1);
      await due();await poll();assert.equal(calls.length,2);assert.equal(calls[1].init.method,'GET');
    });
    await t.test('duplicate card cannot create a second business id; list exposes no cards, tokens or hashes',async()=>{
      await setup();await submit();
      await db.query('update cards set secret=(select secret from cards where order_id=$1) where order_id=$2',[orders[0],orders[1]]);
      assert.equal((await submit(orders[1])).status,409);assert.equal(calls.length,1);
      const response=await list();assert.equal(response.status,200);const body=await response.json();assert.equal(body.items.length,3);
      const text=JSON.stringify(body);for(const secret of ['payload_hash','card_hash','ABCDEFGHIJKLMNOP','isolated-session-value','hyv3_'])assert.equal(text.includes(secret),false);
      context.buyer={id:other};assert.equal((await poll()).status,404);assert.deepEqual((await (await list()).json()).items,[]);
    });
    await t.test('public/authenticated roles cannot access ledger or claim RPCs',async()=>{
      await setup();
      for(const role of ['anon','authenticated']){
        assert.equal(await scalar(`select has_table_privilege('${role}','recharge_orders','select')`),false);
        assert.equal(await scalar(`select has_function_privilege('${role}','recharge_begin(uuid,uuid,uuid,text,text,text,text)','execute')`),false);
        assert.equal(await scalar(`select has_function_privilege('${role}','recharge_poll_claim(uuid,uuid)','execute')`),false);
      }
      assert.equal(await scalar("select relrowsecurity from pg_class where oid='recharge_orders'::regclass"),true);
    });
  } finally {if(db)await db.close();for(const k of ['HONGYUN_API_KEY','HONGYUN_RECHARGE_ENABLED','HONGYUN_PRODUCT_MAP']){if(originalEnv[k]===undefined)delete process.env[k];else process.env[k]=originalEnv[k];}restoreHarness();}
});
