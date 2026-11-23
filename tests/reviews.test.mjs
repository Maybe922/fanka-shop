import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reviewInput,reviewPage} from '../src/lib/reviews/policy.ts';
test('review validation accepts criticism, trims fields and rejects malformed/oversized input',()=>{
 assert.deepEqual(reviewInput(' 用户 ',' 希望客服回复更快一点 '),{nickname:'用户',body:'希望客服回复更快一点'});
 for(const pair of [[null,'hello'],['x','  '],['a'.repeat(21),'hello'],['x','a'.repeat(501)],['x','hello\0']])assert.throws(()=>reviewInput(...pair));
 assert.equal(reviewInput('😀','😀'.repeat(500)).body.length,1000);
 assert.equal(reviewPage('2'),2);for(const p of ['NaN','0','-1','1.2','100001'])assert.equal(reviewPage(p),1);
});
test('database enforces unique accounts, cutoff boundary, isolated visibility, and private permissions',{skip:!process.env.PGLITE_MODULE},async()=>{
 const {PGlite}=await import(process.env.PGLITE_MODULE);const db=new PGlite();
 try {
 await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);');
 await db.exec(await readFile(new URL('../supabase/migrations/20261029_reviews.sql',import.meta.url),'utf8'));
 const ids=[1,2,3].map(i=>`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`);
 for(const id of ids)await db.query('insert into auth.users values ($1)',[id]);
 const insert=(id,time)=>db.query("insert into shop_reviews(user_id,nickname,body,created_at) values ($1,'测试','希望网站更加好用',$2) returning eligible",[id,time]);
 assert.equal((await insert(ids[0],'2026-11-27T23:59:59.999+08:00')).rows[0].eligible,true);
 assert.equal((await insert(ids[1],'2026-11-28T00:00:00+08:00')).rows[0].eligible,false);
 await assert.rejects(insert(ids[0],'2026-10-29T00:00:00+08:00'),{code:'23505'});
 await db.query('update shop_reviews set hidden=true where user_id=$1',[ids[0]]);
 assert.equal((await db.query('select count(*)::int as n from shop_reviews where eligible')).rows[0].n,1);
 assert.equal((await db.query('select count(*)::int as n from shop_reviews where not hidden')).rows[0].n,1);
 const r=await Promise.allSettled([insert(ids[2],'2026-10-29T00:00:00+08:00'),insert(ids[2],'2026-10-29T00:00:00+08:00')]);
 assert.equal(r.filter(x=>x.status==='fulfilled').length,1);
 for(const role of ['anon','authenticated']){
 await db.exec(`set role ${role}`);
 await assert.rejects(db.query('select * from public.shop_reviews'),{code:'42501'});
 await assert.rejects(db.query("insert into public.shop_reviews(user_id,nickname,body) values ($1,'伪造','伪造时间和资格')",[ids[0]]),{code:'42501'});
 await db.exec('reset role');
 }
 } finally {await db.close();}
});
