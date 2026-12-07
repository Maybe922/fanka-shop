import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const state={buyer:null,writes:[],error:null,eligible:true,revalidated:[]};
globalThis.__reviewActionTest=state;
const source=text=>({url:'data:text/javascript,'+encodeURIComponent(text),shortCircuit:true});
registerHooks({resolve(s,c,next){
 if(s==='@/lib/supabase/auth-server')return source('export async function getBuyer(){return globalThis.__reviewActionTest.buyer}');
 if(s==='@/lib/supabase/server')return source('export function createServiceClient(){return {from(){return {insert(value){globalThis.__reviewActionTest.writes.push(value);return {select(){return {async single(){const s=globalThis.__reviewActionTest;return {data:{eligible:s.eligible},error:s.error}}}}}}}}}}');
 if(s==='@/lib/reviews/policy')return {url:new URL('../src/lib/reviews/policy.ts',import.meta.url).href,shortCircuit:true};
 if(s==='next/cache')return source('export function revalidatePath(p){globalThis.__reviewActionTest.revalidated.push(p)}');
 return next(s,c);
}});
const {submitReview}=await import('../src/app/(store)/reviews/actions.ts');
function form(){const f=new FormData();f.set('nickname','访客');f.set('body','希望界面更易使用');f.set('consent','on');f.set('user_id','attacker');f.set('created_at','2000-01-01');f.set('eligible','true');return f;}
test('closed wall refuses submissions without writing anything',async()=>{
 delete process.env.REVIEWS_ENABLED;state.buyer={id:'verified-id'};
 assert.match((await submitReview({},form())).error,/已关闭/);assert.equal(state.writes.length,0);
 state.buyer=null;
});
test('submission validates identity and consent, ignores forged qualification, handles retries and failures',async()=>{
 process.env.REVIEWS_ENABLED='true';
 assert.match((await submitReview({},form())).error,/登录/);assert.equal(state.writes.length,0);
 state.buyer={id:'verified-id'};const f=form();f.delete('consent');assert.match((await submitReview({},f)).error,/确认/);assert.equal(state.writes.length,0);
 assert.deepEqual(await submitReview({},form()),{success:true,eligible:true});
 assert.deepEqual(state.writes[0],{user_id:'verified-id',nickname:'访客',body:'希望界面更易使用'});
 state.error={code:'23505'};assert.match((await submitReview({},form())).error,/已经提交/);
 state.error={code:'XX'};assert.match((await submitReview({},form())).error,/重试/);
 state.error=null;state.eligible=false;assert.deepEqual(await submitReview({},form()),{success:true,eligible:false});
});
