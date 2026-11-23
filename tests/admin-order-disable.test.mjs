import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
function setup({admin=true,buyer=true,error=null}={}) {
 const calls=[]; const exports={};
 const imports={
  '@/lib/supabase/auth-server':{getBuyer:async()=>buyer?{email:'test@example.com'}:null},
  '@/lib/admin-auth':{isAdminEmail:()=>admin},
  '@/lib/supabase/server':{createServiceClient:()=>({rpc:async(...args)=>{calls.push(args);return {error};}})},
 };
 const source=readFileSync('src/app/api/admin/orders/disable/route.ts','utf8');
 new Function('require','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)((id)=>imports[id],exports);
 return {calls,post:(body={tradeOrderId:'FK123',reason:'客户退款',confirmed:true},origin='https://cngptplus.shop')=>exports.POST(new Request('https://cngptplus.shop/api/admin/orders/disable',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)}))};
}
test('anonymous/non-admin and cross-origin requests never reach database',async()=>{
 for(const opts of [{buyer:false},{admin:false}]){const s=setup(opts);assert.equal((await s.post()).status,403);assert.equal(s.calls.length,0);}
 const s=setup();assert.equal((await s.post(undefined,'https://untrusted.example')).status,403);assert.equal(s.calls.length,0);
});
test('confirmation, reason and exact order identifier required',async()=>{
 for(const change of [{confirmed:false},{reason:' '},{reason:'a'.repeat(501)},{tradeOrderId:'FK123%'}]){const s=setup();assert.equal((await s.post({tradeOrderId:'FK123',reason:'退款',confirmed:true,...change})).status,400);assert.equal(s.calls.length,0);}
});
test('only target order and trimmed reason reach disable RPC',async()=>{
 const s=setup();assert.equal((await s.post({tradeOrderId:'FK123',reason:'  客户退款  ',confirmed:true})).status,200);
 assert.deepEqual(s.calls,[['disable_order_customer',{p_trade_order_id:'FK123',p_reason:'客户退款'}]]);
});
test('existing fulfillment refuses operation and returns actionable error',async()=>{
 for(const message of ['ORDER_DISABLE_REQUIRES_RECHARGE_REVIEW','ORDER_DISABLE_REQUIRES_SMS_REVIEW','PAID_ORDER_NOT_FOUND']){const s=setup({error:{message}});assert.equal((await s.post()).status,409);}
 const s=setup({error:{message:'private database details'}});const r=await s.post();assert.equal(r.status,503);assert.ok(!(await r.text()).includes('private database'));
});
