import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const ctx={buyer:null, calls:[], refresh:[]};
globalThis.__stockActionTest=ctx;
const stub=source=>({url:'data:text/javascript,'+encodeURIComponent('const ctx=globalThis.__stockActionTest;'+source),shortCircuit:true});
const hook=registerHooks({resolve(s,c,next){
  if(s==='next/navigation')return stub('export const redirect=url=>{throw new Error("redirect:"+url)};');
  if(s==='next/cache')return stub('export const revalidatePath=p=>ctx.refresh.push(p);export const revalidateTag=(t,o)=>ctx.refresh.push("tag:"+t+":"+JSON.stringify(o));');
  if(s==='@/lib/admin-auth')return stub('export const isAdminEmail=email=>email==="admin@example.invalid";');
  if(s==='@/lib/supabase/auth-server')return stub('export const getBuyer=async()=>ctx.buyer;');
  if(s==='@/lib/supabase/server')return stub('export const createServiceClient=()=>({from:()=>({update:()=>({eq:async()=>({error:null})})})});');
  if(s==='@/lib/card-stock')return stub('export const addUniqueCards=async(db,id,secrets)=>{ctx.calls.push({id,secrets});return {added:secrets.length-1,skipped:1}};');
  if(s.startsWith('@/lib/'))return {url:new URL('../src/lib/'+s.slice(6)+'.ts',import.meta.url).href,shortCircuit:true};
  return next(s,c);
}});
const {addCards}=await import('../src/app/admin/actions.ts');
const data=(secret='card-a\ncard-a\ncard-b',confirmed=true)=>{
  const fd=new FormData();fd.set('productId','228409d0-e092-46ab-90bc-0ce21aa0b4dc');fd.set('secrets',secret);if(confirmed)fd.set('confirmImport','yes');return fd;
};
test('stock action requires admin and explicit confirmation; validates before writing, preserves RPC result', async()=>{
  await assert.rejects(addCards(null,data()),/redirect:/);
  ctx.buyer={email:'customer@example.invalid'};await assert.rejects(addCards(null,data()),/redirect:/);
  ctx.buyer={email:'admin@example.invalid'};
  assert.equal((await addCards(null,data('card',false))).ok,false);
  assert.equal((await addCards(null,data('x\n'.repeat(501)))).ok,false);
  assert.equal((await addCards(null,data(' \n '))).ok,false);
  assert.equal(ctx.calls.length,0);
  const result=await addCards(null,data());
  assert.deepEqual(ctx.calls[0].secrets,['card-a','card-b']);
  assert.equal(result.ok,true);assert.match(result.message,/已进货 1 张，跳过 1 张历史重复卡密/);
  assert.deepEqual(ctx.refresh,['/admin','/','tag:public-products:{"expire":0}']);
  hook.deregister();delete globalThis.__stockActionTest;
});
