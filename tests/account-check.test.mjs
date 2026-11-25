import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectAccountSession } from '../src/lib/account-check.ts';
const now=Date.parse('2026-10-28T00:00:00Z');
const base={user:{email:'test@example.invalid'},accessToken:'synthetic-secret',account:{planType:'free',structure:'personal'},expires:'2026-11-28T00:00:00Z'};
const check=(changes={})=>inspectAccountSession(JSON.stringify({...base,...changes}),now);
test('explicit free personal snapshot passes; no credentials retained',()=>{const r=check();assert.equal(r.status,'ready');assert.deepEqual(Object.keys(r).sort(),['accountLabel','checkedAt','createdAt','email','name','planLabel','status']);assert.ok(!JSON.stringify(r).includes('synthetic-secret'));assert.ok(!JSON.stringify(r).includes(base.expires));});
for(const planType of ['plus','pro','prolite','go'])test(`${planType} is member`,()=>assert.equal(check({account:{planType,structure:'personal'}}).status,'member'));
for(const structure of ['team','business','enterprise','edu','organization','workspace'])test(`${structure} is workspace`,()=>assert.equal(check({account:{planType:'free',structure}}).status,'workspace'));
test('alternate workspace wins over free field',()=>assert.equal(check({account:{planType:'free',plan_type:'team',structure:'personal'}}).status,'workspace'));
test('active subscription wins over free label',()=>assert.equal(check({account:{...base.account,isPaidSubscriptionActive:true}}).status,'member'));
test('explicit inactive personal subscription can retain the previous paid plan label',()=>{
  for(const account of [
    {structure:'personal',planType:'plus',isPaidSubscriptionActive:false},
    {structure:' PERSONAL ',planType:'free',plan_type:' Pro ',isPaidSubscriptionActive:false},
  ]){
    const result=check({account});
    assert.equal(result.status,'ready');
    assert.equal(result.planLabel,'付费订阅未启用');
  }
  assert.equal(check({account:{structure:'workspace',planType:'plus',isPaidSubscriptionActive:false}}).status,'workspace');
  assert.equal(check({account:{planType:'plus',isPaidSubscriptionActive:false}}).status,'member');
});
test('missing and conflicting fields never pass',()=>{for(const account of [undefined,{}, {planType:'free'}, {planType:'future',structure:'personal'}, {...base.account,plan_type:'future'}, {...base.account,isPaidSubscriptionActive:'false'}, {planType:'__proto__',structure:'personal'}])assert.equal(check({account}).status,'unknown');});
test('aliases normalize',()=>assert.equal(check({account:{plan_type:' FREE ',structure:' PERSONAL '}}).status,'ready'));
test('login expiry only checks freshness',()=>{assert.equal(check({expires:'2026-10-27T00:00:00Z'}).status,'expired');assert.equal(check({expires:'invalid'}).status,'unknown');assert.equal(check({expires:undefined}).status,'ready');});
test('malformed input rejected without echoing credentials',()=>{for(const raw of ['', 'synthetic-secret','null','[]',JSON.stringify({...base,user:{email:'bad'}}),JSON.stringify({...base,accessToken:''}),JSON.stringify({...base,padding:'汉'.repeat(18000)})])assert.throws(()=>inspectAccountSession(raw,now),e=>!e.message.includes('synthetic-secret'));});

test("prolite personal snapshot without paid flag is recognized",()=>{const result=check({account:{planType:"prolite",structure:"personal"}});assert.equal(result.status,"member");assert.equal(result.planLabel,"ChatGPT Pro（prolite）");});
