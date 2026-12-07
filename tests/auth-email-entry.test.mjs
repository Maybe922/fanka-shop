import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const state={ip:'192.0.2.1',human:false,enabled:true,sends:0,checks:0};globalThis.__otpEntryTest=state;
const mod=s=>({url:'data:text/javascript,'+encodeURIComponent(s),shortCircuit:true});
const hook=registerHooks({resolve(s,c,next){
 const bind='const c=globalThis.__otpEntryTest;';
 if(s==='next/navigation')return mod('export const redirect=()=>{};');
 if(s==='next/headers')return mod(bind+'export const headers=async()=>new Headers(c.ip?{"x-fanka-client-ip":c.ip}:{"x-forwarded-for":"192.0.2.2"});');
 if(s==='@/lib/supabase/auth-server')return mod('export const createAuthClient=()=>{throw Error("unexpected auth call")};');
 if(s==='@/lib/turnstile')return mod(bind+'export const isTurnstileEnabled=()=>c.enabled;export const verifyTurnstile=async()=>{c.checks++;return c.human;};');
 if(s==='@/lib/referrals/server')return mod('export const referralForLogin=async()=>null;');
 if(s==='@/lib/auth-email')return mod(bind+'export const sendLoginCode=async()=>{c.sends++;return {ok:true,error:null};};');
 if(s==='@/lib/auth-email-policy')return {url:new URL('../src/lib/auth-email-policy.ts',import.meta.url).href,shortCircuit:true};
 return next(s,c);
}});
const {requestOtp}=await import('../src/app/(store)/login/actions.ts');
test('production entry cannot fail open on missing IP, captcha config or invalid challenge',async()=>{
 const old=process.env.NODE_ENV;process.env.NODE_ENV='production';
 assert.equal((await requestOtp('bad')).ok,false);
 assert.equal((await requestOtp('test@example.com','bad')).ok,false);
 state.human=true;state.ip=null;assert.equal((await requestOtp('test@example.com','valid')).ok,false);
 state.ip='192.0.2.1';state.enabled=false;assert.equal((await requestOtp('test@example.com','valid')).ok,false);
 assert.equal(state.sends,0);
 state.enabled=true;assert.equal((await requestOtp('test@example.com','valid')).ok,true);assert.equal(state.sends,1);
 process.env.NODE_ENV=old;hook.deregister();delete globalThis.__otpEntryTest;
});
