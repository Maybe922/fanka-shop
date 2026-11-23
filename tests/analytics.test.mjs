import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { analyticsPage, analyticsDay, shiftAnalyticsDay, validAnalyticsRange, isAnalyticsBot } from '../src/lib/analytics-policy.ts';
import { analyticsIdentity } from '../src/lib/analytics-identity.ts';

test('coarse pages never retain order IDs, queries or admin/auth paths',()=>{
  assert.equal(analyticsPage('/order/private-order/pay'),'payment');
  assert.equal(analyticsPage('/checkout/private-product'),'checkout');
  for(const p of ['/admin','/admin/login','/login','/api/orders','/help?email=private']) assert.equal(analyticsPage(p),null);
  for(const ua of ['curl/8','Googlebot','HeadlessChrome','python-requests','']) assert.equal(isAnalyticsBot(ua),true);
  assert.equal(isAnalyticsBot('Mozilla/5.0 Chrome/130.0 Safari/537.36'),false);
});
test('calendar boundaries use UTC+8 and limit valid ranges to last 90 days',()=>{
  const now=new Date('2026-10-17T16:00:00Z');
  assert.equal(analyticsDay(now),'2026-10-18');
  assert.equal(analyticsDay(new Date('2026-10-17T15:59:59Z')),'2026-10-17');
  assert.equal(shiftAnalyticsDay('2026-03-01',-1),'2026-02-28');
  assert.equal(validAnalyticsRange('2026-10-12','2026-10-18',now),true);
  assert.equal(validAnalyticsRange(shiftAnalyticsDay('2026-10-18',-89),'2026-10-18',now),true);
  for(const r of [['2026-02-30','2026-10-17'],['2026-10-18','2026-10-17'],['2026-10-17','2026-10-19'],['bad','bad'],[shiftAnalyticsDay('2026-10-18',-90),'2026-10-18']]) assert.equal(validAnalyticsRange(...r,now),false);
});
test('visitor cookies are signed, stable, non-identifying and reject tampering',()=>{
  const secret='test-only-'.repeat(8), a=analyticsIdentity(undefined,secret);
  assert.deepEqual(analyticsIdentity(a.cookie,secret),a);
  assert.match(a.key,/^[a-f0-9]{64}$/); assert.ok(!a.cookie.includes(a.key));
  assert.notEqual(analyticsIdentity(a.cookie+'a',secret).key,a.key);
  assert.notEqual(analyticsIdentity(a.cookie,'different-'.repeat(8)).key,a.key);
  assert.throws(()=>analyticsIdentity(undefined,'short'));
});
const modulePath=process.env.PGLITE_MODULE;
test('analytics aggregation and quotas (isolated PostgreSQL)',{skip:!modulePath},async t=>{
  const { PGlite }=await import(modulePath); const db=new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz);`);
  const sql=await readFile(new URL('../supabase/migrations/20261017_site_analytics.sql',import.meta.url),'utf8');
  await db.exec(sql); await db.exec(sql);
  const key=n=>n.toString(16).padStart(64,'0');
  const record=(id=randomUUID(),visitor=1,page='home')=>db.query('select record_site_visit($1,$2,$3) ok',[id,key(visitor),page]);
  await t.test('public roles cannot read raw events, members or invoke either RPC',async()=>{
    for(const role of ['anon','authenticated']) {
      const {rows}=await db.query("select has_table_privilege($1,'site_visit_events','SELECT') events,has_table_privilege($1,'site_analytics_meta','SELECT') meta,has_function_privilege($1,'record_site_visit(uuid,text,text)','EXECUTE') record,has_function_privilege($1,'get_site_analytics(date,date,text[])','EXECUTE') stats",[role]);
      assert.deepEqual(rows[0],{events:false,meta:false,record:false,stats:false});
    }
  });
  await t.test('duplicate IDs are idempotent even when submitted in parallel',async()=>{
    const id=randomUUID();const r=await Promise.all(Array.from({length:10},()=>record(id)));
    assert.equal(r.filter(r=>r.rows[0].ok).length,1);
    assert.equal((await db.query('select count(*)::int n from site_visit_events')).rows[0].n,1);
  });
  await t.test('per visitor burst cap and cleanup; untrusted page values rejected',async()=>{
    await db.exec('truncate site_visit_events');
    for(let i=0;i<30;i++)assert.equal((await record()).rows[0].ok,true);
    assert.equal((await record()).rows[0].ok,false);
    assert.equal((await record(randomUUID(),2)).rows[0].ok,true);
    await assert.rejects(record(randomUUID(),2,'admin'));
    await db.exec("update site_visit_events set created_at=now()-interval '101 days'");
    assert.equal((await record()).rows[0].ok,true);
    assert.equal((await db.query('select count(*)::int n from site_visit_events')).rows[0].n,1);
  });
  await t.test('global cap limits rotation of browser identities',async()=>{
    await db.exec('truncate site_visit_events');
    await db.query("insert into site_visit_events select gen_random_uuid(),lpad(to_hex(i),64,'0'),'home',clock_timestamp() from generate_series(1,600) i");
    assert.equal((await record(randomUUID(),999)).rows[0].ok,false);
  });
  await t.test('range unique visitors are not summed across days, first verified signup excludes admins, pending and deleted accounts',async()=>{
    await db.exec('truncate site_visit_events');
    const today=(await db.query("select ((now() at time zone 'Asia/Shanghai')::date)::text today")).rows[0].today;
    const yesterday=shiftAnalyticsDay(today,-1);
    await db.query("insert into site_visit_events(event_id,visitor_key,page,created_at) values ($1,$2,'home',$3),($4,$2,'checkout',$5),($6,$7,'help',$8)",[randomUUID(),key(1),yesterday+'T23:59:59+08:00',randomUUID(),today+'T00:00:00+08:00',randomUUID(),key(2),today+'T00:00:01+08:00']);
    await db.query("insert into auth.users values ($1,'buyer@example.invalid',$2,null),($3,'admin@example.invalid',$2,null),($4,'pending@example.invalid',null,null),($5,'deleted@example.invalid',$2,$2),($6,'yesterday@example.invalid',$7,null)",[randomUUID(),today+'T00:00:00+08:00',randomUUID(),randomUUID(),randomUUID(),randomUUID(),yesterday+'T23:59:59+08:00']);
    const r=(await db.query("select get_site_analytics($1,$2,array['admin@example.invalid']) stats",[yesterday,today])).rows[0].stats;
    assert.equal(r.visitors,2);assert.equal(r.views,3);assert.equal(r.todayVisitors,2);assert.equal(r.todayViews,2);
    assert.equal(r.todayRegistrations,1);assert.equal(r.registrations,2);assert.equal(r.totalRegistered,2);
    assert.deepEqual(r.daily,[{day:yesterday,views:1,visitors:1,registrations:1},{day:today,views:2,visitors:2,registrations:1}]);
    const previous=(await db.query("select get_site_analytics($1,$1,array['admin@example.invalid']) stats",[yesterday])).rows[0].stats;
    assert.equal(previous.visitors,1);assert.equal(previous.todayRegistrations,1);
    const empty=(await db.query("select get_site_analytics($1,$1,array['admin@example.invalid']) stats",[shiftAnalyticsDay(today,-2)])).rows[0].stats;
    assert.equal(empty.visitors,0);assert.deepEqual(empty.pages,[]);assert.equal(empty.daily.length,1);
    await assert.rejects(db.query('select get_site_analytics($1,$2)',[today,yesterday]));
  });
  await db.close();
});
