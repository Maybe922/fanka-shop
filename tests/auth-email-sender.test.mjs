import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const ctx={quota:{allowed:true},generated:0,sent:[],apiSent:[],apiAccept:true,dbError:false,mailError:false,user:null,stageError:false,events:[]};globalThis.__authEmailTest=ctx;
const mod=s=>({url:'data:text/javascript,'+encodeURIComponent(s),shortCircuit:true});
const hook=registerHooks({resolve(s,c,next){
 if(s==='server-only')return mod('export {};');
 if(s==='@/lib/supabase/server')return mod('const c=globalThis.__authEmailTest;export const createServiceClient=()=>({rpc:async(name)=>{c.events.push(name);return {data:name==="referral_stage"?true:c.quota,error:name==="referral_stage"?c.stageError:c.dbError}},auth:{admin:{generateLink:async()=>{c.generated++;return {data:{user:c.user,properties:{email_otp:"123456"}},error:null}}}}});');
 if(s==='nodemailer')return mod('export default {createTransport:()=>({sendMail:async(m)=>{const c=globalThis.__authEmailTest;if(c.mailError)throw Error("SMTP failure");c.events.push("send");c.sent.push(m);}})};');
 if(s==='@/lib/brevo-api.mjs')return mod('export const sendBrevoEmail=async(m)=>{const c=globalThis.__authEmailTest;c.events.push("api");c.apiSent.push(m);return c.apiAccept;};');
 if(s.startsWith('@/'))return {url:pathToFileURL(resolve('src',s.slice(2)+'.ts')).href,shortCircuit:true};
 return next(s,c);
}});
const {sendLoginCode}=await import('../src/lib/auth-email.ts');
Object.assign(process.env,{AUTH_RATE_LIMIT_SECRET:'isolated-test-secret-32-characters',BREVO_SMTP_USER:'test-user',BREVO_SMTP_PASSWORD:'test-password'});
test('quota-gated sender never calls auth/SMTP when denied; errors do not leak secrets',async()=>{
 for(const quota of [{allowed:false,reason:'email_daily'},null]){
  ctx.quota=quota;assert.equal((await sendLoginCode('test@example.com','192.0.2.1')).ok,false);
 }
 ctx.quota={allowed:true};ctx.dbError=true;assert.equal((await sendLoginCode('test@example.com','192.0.2.1')).ok,false);
 assert.equal(ctx.generated,0);assert.equal(ctx.sent.length,0);
 ctx.dbError=false;const success=await sendLoginCode('test@example.com','192.0.2.1');assert.equal(success.ok,true);assert.equal(ctx.sent.length,1);
 assert.equal(JSON.stringify(success).includes('123456'),false);
 ctx.mailError=true;const failure=await sendLoginCode('test@example.com','192.0.2.1');assert.equal(failure.ok,false);assert.equal(failure.error.includes('SMTP'),false);
 assert.equal((await sendLoginCode('test@example.com','bad-ip')).ok,false);
 ctx.mailError=false;ctx.user={id:'isolated-new-user',email_confirmed_at:null};ctx.events=[];
 const source={code:'a'.repeat(24),expires:Date.now()+86400000};
 assert.equal((await sendLoginCode('new@example.invalid','192.0.2.1',source)).ok,true);
 assert.deepEqual(ctx.events,['reserve_auth_email','referral_stage','send']);
 ctx.stageError=true;ctx.events=[];assert.equal((await sendLoginCode('new@example.invalid','192.0.2.1',source)).ok,false);assert.ok(!ctx.events.includes('send'));
 ctx.stageError=false;ctx.user.email_confirmed_at=new Date().toISOString();ctx.events=[];
 assert.equal((await sendLoginCode('old@example.invalid','192.0.2.1',source)).ok,true);assert.ok(!ctx.events.includes('referral_stage'));
 ctx.events=[];ctx.sent=[];
});
test('with BREVO_API_KEY the code goes over the HTTPS API, never SMTP',async()=>{
 Object.assign(ctx,{quota:{allowed:true},dbError:false,mailError:true,stageError:false,user:null,events:[],sent:[],apiSent:[],apiAccept:true});
 process.env.BREVO_API_KEY='xkeysib-test';
 const ok=await sendLoginCode('test@example.com','192.0.2.1');
 assert.equal(ok.ok,true);assert.equal(ctx.sent.length,0);assert.equal(ctx.apiSent.length,1);
 const m=ctx.apiSent[0];assert.equal(m.apiKey,'xkeysib-test');assert.equal(m.to,'test@example.com');assert.equal(m.sender.email,'login@auth.cngptplus.shop');
 assert.ok(m.text.includes('123456'));assert.ok(m.html.includes('123456'));assert.equal(JSON.stringify(ok).includes('123456'),false);
 ctx.apiAccept=false;const rejected=await sendLoginCode('test@example.com','192.0.2.1');assert.equal(rejected.ok,false);
 delete process.env.BREVO_SMTP_USER;delete process.env.BREVO_SMTP_PASSWORD;ctx.apiAccept=true;
 assert.equal((await sendLoginCode('test@example.com','192.0.2.1')).ok,true,'API key alone is enough');
 delete process.env.BREVO_API_KEY;
 assert.equal((await sendLoginCode('test@example.com','192.0.2.1')).ok,false,'no sender configured');
 hook.deregister();delete globalThis.__authEmailTest;
});
