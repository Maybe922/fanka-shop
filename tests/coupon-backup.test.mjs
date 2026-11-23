import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
test('backup exports coupon rules and order snapshots with valid deterministic pagination',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'fanka-coupon-backup-'));const seen=[];
 const server=createServer((req,res)=>{
  const url=new URL(req.url,'http://test.invalid'),table=url.pathname.split('/').at(-1);seen.push([table,url.searchParams.get('order')]);
  res.setHeader('content-type','application/json');
  res.end(JSON.stringify(table==='discount_codes'?[{id:'fixture-coupon',code:'BACKUP10'}]:table==='order_discounts'?[{order_id:'fixture-order',discount_cents:1000}]:[]));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try {
  const envFile=join(dir,'env');await writeFile(envFile,`NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:${server.address().port}\nSUPABASE_SERVICE_ROLE_KEY=isolated-test-key\n`);
  const child=spawn(process.execPath,[resolve('scripts/backup-supabase.mjs')],{env:{...process.env,ENV_FILE:envFile,BACKUP_ROOT:join(dir,'backup')},stdio:['ignore','pipe','pipe']});
  let output='';child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
  const code=await new Promise((r,j)=>{child.on('error',j);child.on('exit',r)});assert.equal(code,0,output);
  const day=new Date().toISOString().slice(0,10);
  assert.deepEqual(seen.find(r=>r[0]==='order_discounts'),['order_discounts','created_at.asc,order_id.asc']);
  assert.deepEqual(seen.find(r=>r[0]==='discount_codes'),['discount_codes','created_at.asc,id.asc']);
  const rows=JSON.parse(gunzipSync(await readFile(join(dir,'backup',day,'order_discounts.json.gz'))));assert.equal(rows[0].discount_cents,1000);
 } finally {await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});}
});
