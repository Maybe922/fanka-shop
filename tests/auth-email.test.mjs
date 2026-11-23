import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { emailQuotaIdentity, ipQuotaIdentity, trustedClientIp, quotaKey } from '../src/lib/auth-email-policy.ts';

test('quota identity groups Gmail aliases without changing other domains', () => {
 assert.equal(emailQuotaIdentity(' A.B+sale@googlemail.com '),'ab@gmail.com');
 assert.equal(emailQuotaIdentity('a.b+sale@example.com'),'a.b@example.com');
 assert.equal(ipQuotaIdentity('2001:db8:1234:5678::1'),ipQuotaIdentity('2001:0db8:1234:5678:abcd::2'));
 assert.equal(ipQuotaIdentity('::ffff:192.0.2.1'),'192.0.2.1');
 assert.equal(ipQuotaIdentity('bad'),null);
 assert.equal(trustedClientIp(new Headers({'x-forwarded-for':'192.0.2.1','x-real-ip':'192.0.2.1'})),null);
 assert.equal(trustedClientIp(new Headers({'x-fanka-client-ip':'192.0.2.2','x-forwarded-for':'192.0.2.1'})),'192.0.2.2');
 process.env.AUTH_RATE_LIMIT_SECRET='isolated-test-secret-32-characters';
 assert.equal(quotaKey('email','test@example.com').length,64);
 assert.notEqual(quotaKey('email','a'),quotaKey('ip','a'));
});

test('email quota is atomic, persistent, private and fails closed', {skip:!process.env.PGLITE_MODULE}, async t => {
 const {PGlite}=await import(process.env.PGLITE_MODULE); const db=new PGlite();
 await db.exec('create role anon;create role authenticated;create role service_role;create role supabase_auth_admin;');
 const migration=await readFile(new URL('../supabase/migrations/20261017_auth_email_limits.sql',import.meta.url),'utf8');
 await db.exec(migration);await db.exec(migration);
 const key=n=>n.toString(16).padStart(64,'0');
 const reserve=async(e,i)=>(await db.query('select reserve_auth_email($1,$2) result',[key(e),key(i)])).rows[0].result;
 const reset=()=>db.exec('truncate auth_email_requests');
 await t.test('parallel duplicates consume one slot, with server-enforced cooldown',async()=>{
  const results=await Promise.all(Array.from({length:30},()=>reserve(1,2)));
  assert.equal(results.filter(r=>r.allowed).length,1);
  assert.ok(results.filter(r=>!r.allowed).every(r=>r.reason==='cooldown'));
  assert.equal((await db.query('select count(*)::int n from auth_email_requests')).rows[0].n,1);
 });
 await t.test('sixth email request is rejected even across changing IPs',async()=>{
  await reset();
  for(let i=0;i<5;i++){assert.equal((await reserve(1,10+i)).allowed,true);await db.exec("update auth_email_requests set created_at=created_at-interval '61 seconds'");}
  assert.equal((await reserve(1,99)).reason,'email_daily');
 });
 await t.test('same IP burst and daily ceilings survive different email identities',async()=>{
  await reset(); for(let i=0;i<5;i++)assert.equal((await reserve(i,100)).allowed,true);
  assert.equal((await reserve(6,100)).reason,'ip_burst');
  await db.exec("update auth_email_requests set created_at=created_at-interval '16 minutes'");
  for(let i=5;i<20;i++){assert.equal((await reserve(i,100)).allowed,true);await db.exec("update auth_email_requests set created_at=created_at-interval '16 minutes'");}
  assert.equal((await reserve(21,100)).reason,'ip_daily');
 });
 await t.test('site-wide hard budget catches distributed requests',async()=>{
  await reset();
  await db.query("insert into auth_email_requests(email_key,ip_key,created_at) select lpad(to_hex(n),64,'0'),lpad(to_hex(n),64,'0'),now()-interval '1 hour' from generate_series(1,199) n");
  const results=await Promise.all(Array.from({length:10},(_,i)=>reserve(1000+i,2000+i)));
  assert.equal(results.filter(r=>r.allowed).length,1);
  assert.ok(results.filter(r=>!r.allowed).every(r=>r.reason==='site_daily'));
  await db.exec("update auth_email_requests set created_at=created_at-interval '25 hours'");
  assert.equal((await reserve(1,1)).allowed,true);
 });
 await t.test('only trusted server may reserve; direct sender hook always denies',async()=>{
  for(const role of ['anon','authenticated']){
   const {rows}=await db.query("select has_function_privilege($1,'reserve_auth_email(text,text)','EXECUTE') reserve,has_function_privilege($1,'block_direct_auth_email(jsonb)','EXECUTE') hook,has_table_privilege($1,'auth_email_requests','SELECT') read",[role]);
   assert.deepEqual(rows[0],{reserve:false,hook:false,read:false});
  }
  const {rows}=await db.query("select block_direct_auth_email('{}') result");assert.equal(rows[0].result.error.http_code,429);
  await assert.rejects(db.query("select reserve_auth_email(null,null)"));
 });
 await db.close();
});
