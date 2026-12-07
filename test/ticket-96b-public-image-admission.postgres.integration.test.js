'use strict';
const assert=require('node:assert/strict'); const {spawnSync}=require('node:child_process'); const {Client}=require('pg'); const path=require('node:path'); const test=require('node:test');
const {createDisposableDatabase,local}=require('../test-support/disposable-postgres-database');
const baseUrl=process.env.LOCAL_SUPABASE_DB_URL; let url=baseUrl; const migration=path.join(__dirname,'..','database','migrations','20261206_ticket_96b_public_image_admission.sql');
let databasePromise; async function database(){if(!databasePromise) databasePromise=createDisposableDatabase(baseUrl,'admission').then(value=>(url=value.url,value)); return databasePromise;}
test.after(async()=>{if(databasePromise) await (await databasePromise).drop();});
function run(sql){const r=spawnSync('psql',[url,'-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout;}
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`; const sid=n=>`SM${String(n).padStart(32,'a')}`;
const payload=(n,sender='+15550000002')=>JSON.stringify({inbound_message_id:id(n),processing_owner:'owner',sender,attachment:{account_sid:`AC${'a'.repeat(32)}`,provider_message_sid:sid(n),ordinal:0}}).replaceAll("'","''");
function setup(){run(`DO $$BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END$$; DO $$BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END$$; DO $$BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END$$; DROP TABLE IF EXISTS public.messages CASCADE; CREATE TABLE public.messages(id uuid PRIMARY KEY,direction text NOT NULL,session_id text,provider_message_sid text,metadata jsonb NOT NULL DEFAULT '{}'::jsonb,processing_owner text,processing_lease_until timestamptz,processing_completed_at timestamptz,timestamp timestamptz NOT NULL DEFAULT now()); \\i ${migration};`);}
function seed(n,sender='+15550000002',at='now()'){run(`INSERT INTO public.messages(id,direction,session_id,provider_message_sid,metadata,processing_owner,processing_lease_until,timestamp) VALUES('${id(n)}','inbound','${sender}','${sid(n)}',jsonb_build_object('attachments',jsonb_build_array(jsonb_build_object('account_sid','AC${'a'.repeat(32)}','provider_message_sid','${sid(n)}','ordinal',0))),'owner',now()+interval '15 minutes',${at});`);}
function finalize(n,outcome='retryable'){run(`SELECT public.finalize_media_image_admission('{"inbound_message_id":"${id(n)}","processing_owner":"owner","outcome":"${outcome}"}'::jsonb);`);}
function expireReservation(n){run(`UPDATE public.messages SET metadata=metadata||jsonb_build_object('media_enrichment',jsonb_build_object('status','reserved','admitted_at',metadata->'media_enrichment'->>'admitted_at','lease_until',now()-interval '1 second','owner','owner')) WHERE id='${id(n)}';`);}
test('public image admission is atomic, leased, quota-bounded and idempotent',{skip:!baseUrl?'LOCAL_SUPABASE_DB_URL is required':false},async()=>{
 assert.equal(local(baseUrl),true,'refuses non-loopback database URL'); await database();
 setup(); for(let n=1;n<=102;n++)seed(n);
 assert.match(run(`SELECT public.admit_media_image_enrichment('${payload(1)}'::jsonb);`),/admitted/);
 assert.match(run(`SELECT public.admit_media_image_enrichment('${payload(1)}'::jsonb);`),/media_capacity_limited/);
 assert.match(run(`SELECT public.persist_media_enrichment('{"inbound_message_id":"${id(1)}","processing_owner":"owner","enrichment":{"kind":"image","text":"observación"}}'::jsonb);`),/complete/);
 for(let n=2;n<=5;n++)run(`SELECT public.admit_media_image_enrichment('${payload(n)}'::jsonb); UPDATE public.messages SET metadata=metadata||jsonb_build_object('media_enrichment',jsonb_build_object('status','retryable','admitted_at',metadata->'media_enrichment'->>'admitted_at')) WHERE id='${id(n)}';`);
 assert.match(run(`SELECT public.admit_media_image_enrichment('${payload(6)}'::jsonb);`),/media_sender_limit/);
 assert.throws(()=>run(`UPDATE public.messages SET processing_lease_until=now()-interval '1 second' WHERE id='${id(7)}'; SELECT public.admit_media_image_enrichment('${payload(7)}'::jsonb);`));
});
test('admission quotas use admitted_at for delayed, terminal, expired and UTC-boundary work',{skip:!baseUrl?'LOCAL_SUPABASE_DB_URL is required':false},async()=>{
 assert.equal(local(baseUrl),true,'refuses non-loopback database URL'); await database(); setup();
 for(let n=1;n<=6;n++)seed(n,'+15550000002',"now()-interval '2 days'");
 for(let n=1;n<=5;n++){
  assert.match(run(`SELECT public.admit_media_image_enrichment('${payload(n)}'::jsonb);`),/admitted/);
  if(n===1) run(`SELECT public.persist_media_enrichment('{"inbound_message_id":"${id(n)}","processing_owner":"owner","enrichment":{"kind":"image","text":"complete"}}'::jsonb);`);
  else if(n===2) finalize(n,'failed');
  else if(n===3) finalize(n,'retryable');
  else if(n===4) expireReservation(n);
  else finalize(n,'retryable');
 }
 assert.match(run(`SELECT public.admit_media_image_enrichment('${payload(6)}'::jsonb);`),/media_sender_limit/);

 setup(); for(let n=1;n<=5;n++){seed(n,'+15550000003'); run(`UPDATE public.messages SET metadata=metadata||jsonb_build_object('media_enrichment',jsonb_build_object('status','retryable','admitted_at',now()-interval '24 hours 1 second')) WHERE id='${id(n)}';`);}
 seed(6,'+15550000003'); assert.match(run(`SELECT public.admit_media_image_enrichment('${payload(6,'+15550000003')}'::jsonb);`),/admitted/);

 setup(); for(let n=1;n<=100;n++){const sender=`+1555000${String(n).padStart(7,'0')}`; seed(n,sender); run(`UPDATE public.messages SET metadata=metadata||jsonb_build_object('media_enrichment',jsonb_build_object('status','retryable','admitted_at',(date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')-interval '1 second')) WHERE id='${id(n)}';`);}
 seed(101,'+15559999999'); assert.match(run(`SELECT public.admit_media_image_enrichment('${payload(101,'+15559999999')}'::jsonb);`),/admitted/);
});
test('sender and global quotas are atomic at admission boundaries',{skip:!baseUrl?'LOCAL_SUPABASE_DB_URL is required':false},async()=>{
 assert.equal(local(baseUrl),true,'refuses non-loopback database URL'); await database(); setup();
 for(let n=1;n<=98;n++){const sender=`+1555000${String(n).padStart(7,'0')}`; seed(n,sender); run(`UPDATE public.messages SET metadata=metadata||jsonb_build_object('media_enrichment',jsonb_build_object('status','retryable','admitted_at',now())) WHERE id='${id(n)}';`);}
 for(let n=99;n<=101;n++)seed(n,`+1555000${String(n).padStart(7,'0')}`,"now()-interval '2 days'");
 const admit=async n=>{const sender=`+1555000${String(n).padStart(7,'0')}`;const c=new Client({connectionString:url});await c.connect();try{return (await c.query('SELECT public.admit_media_image_enrichment($1::jsonb) AS v',[JSON.stringify({inbound_message_id:id(n),processing_owner:'owner',sender,attachment:{account_sid:`AC${'a'.repeat(32)}`,provider_message_sid:sid(n),ordinal:0}})])).rows[0].v;}finally{await c.end();}};
 const outcomes=await Promise.all([99,100,101].map(admit)); assert.equal(outcomes.filter(v=>v.outcome==='admitted').length,2); assert.equal(outcomes.filter(v=>v.outcome==='limited'&&v.code==='media_daily_limit').length,1);

 setup(); const sender='+15550000004'; for(let n=1;n<=4;n++){seed(n,sender); run(`UPDATE public.messages SET metadata=metadata||jsonb_build_object('media_enrichment',jsonb_build_object('status','retryable','admitted_at',now())) WHERE id='${id(n)}';`);} seed(5,sender,"now()-interval '2 days'"); seed(6,sender,"now()-interval '2 days'");
 const admitSender=async n=>{const c=new Client({connectionString:url});await c.connect();try{return (await c.query('SELECT public.admit_media_image_enrichment($1::jsonb) AS v',[JSON.stringify({inbound_message_id:id(n),processing_owner:'owner',sender,attachment:{account_sid:`AC${'a'.repeat(32)}`,provider_message_sid:sid(n),ordinal:0}})])).rows[0].v;}finally{await c.end();}};
 const senderOutcomes=await Promise.all([5,6].map(admitSender)); assert.equal(senderOutcomes.filter(v=>v.outcome==='admitted').length,1); assert.equal(senderOutcomes.filter(v=>v.outcome==='limited'&&v.code==='media_sender_limit').length,1);
});
test('admission concurrency, capacity recovery, daily and rolling boundaries',{skip:!baseUrl?'LOCAL_SUPABASE_DB_URL is required':false},async()=>{
 assert.equal(local(baseUrl),true,'refuses non-loopback database URL'); await database(); setup(); for(let n=1;n<=110;n++)seed(n,`+1555000${String(n).padStart(7,'0')}`);
 const admit=async n=>{const c=new Client({connectionString:url});await c.connect();try{return (await c.query('SELECT public.admit_media_image_enrichment($1::jsonb) AS v',[JSON.stringify({inbound_message_id:id(n),processing_owner:'owner',sender:`+1555000${String(n).padStart(7,'0')}`,attachment:{account_sid:`AC${'a'.repeat(32)}`,provider_message_sid:sid(n),ordinal:0}})])).rows[0].v;}finally{await c.end();}};
 const ids=[1,2,3]; const first=await Promise.all(ids.map(admit)); assert.equal(first.filter(x=>x.outcome==='admitted').length,2); assert.equal(first.filter(x=>x.outcome==='busy').length,1);
 const held=ids[first.findIndex(x=>x.outcome==='admitted')]; const blocked=ids[first.findIndex(x=>x.outcome==='busy')]; assert.equal((await admit(held)).outcome,'busy'); run(`SELECT public.finalize_media_image_admission('{"inbound_message_id":"${id(held)}","processing_owner":"owner","outcome":"retryable"}'::jsonb);`); assert.equal((await admit(blocked)).outcome,'admitted');
 run(`SELECT public.finalize_media_image_admission('{"inbound_message_id":"${id(blocked)}","processing_owner":"owner","outcome":"retryable"}'::jsonb); UPDATE public.messages SET metadata=metadata||jsonb_build_object('media_enrichment',jsonb_build_object('status','reserved','admitted_at',now(),'lease_until',now()-interval '1 second','owner','owner')) WHERE id='${id(4)}';`); assert.equal((await admit(4)).outcome,'admitted');
 for(let n=5;n<=102;n++){const v=await admit(n); if(v.outcome==='busy') run(`SELECT public.finalize_media_image_admission('{"inbound_message_id":"${id(n-1)}","processing_owner":"owner","outcome":"retryable"}'::jsonb);`);}
 const daily=await admit(103); assert.ok(['limited','busy'].includes(daily.outcome));
});
