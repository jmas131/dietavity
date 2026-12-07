'use strict';
const assert=require('node:assert/strict'); const {spawnSync}=require('node:child_process'); const path=require('node:path'); const test=require('node:test');
const url=process.env.LOCAL_SUPABASE_DB_URL; const migration=path.join(__dirname,'..','database','migrations','20261206_ticket_96b_public_image_admission.sql');
const local=value=>/^postgres(?:ql)?:\/\/[^@/]+@(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(value||'');
function run(sql){const r=spawnSync('psql',[url,'-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout;}
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`; const sid=n=>`SM${String(n).padStart(32,'a')}`;
const payload=n=>JSON.stringify({inbound_message_id:id(n),processing_owner:'owner',sender:'+15550000002',attachment:{account_sid:`AC${'a'.repeat(32)}`,provider_message_sid:sid(n),ordinal:0}}).replaceAll("'","''");
test('public image admission is atomic, leased, quota-bounded and idempotent',{skip:!url?'LOCAL_SUPABASE_DB_URL is required':false},()=>{
 assert.equal(local(url),true,'refuses non-loopback database URL');
 run(`DO $$BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END$$; DO $$BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END$$; DO $$BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END$$; DROP TABLE IF EXISTS public.messages CASCADE; CREATE TABLE public.messages(id uuid PRIMARY KEY,direction text NOT NULL,session_id text,provider_message_sid text,metadata jsonb NOT NULL DEFAULT '{}'::jsonb,processing_owner text,processing_lease_until timestamptz,processing_completed_at timestamptz,timestamp timestamptz NOT NULL DEFAULT now()); \\i ${migration};`);
 for(let n=1;n<=102;n++)run(`INSERT INTO public.messages(id,direction,session_id,provider_message_sid,metadata,processing_owner,processing_lease_until) VALUES('${id(n)}','inbound','+15550000002','${sid(n)}',jsonb_build_object('attachments',jsonb_build_array(jsonb_build_object('account_sid','AC${'a'.repeat(32)}','provider_message_sid','${sid(n)}','ordinal',0))),'owner',now()+interval '15 minutes');`);
 assert.match(run(`SELECT public.admit_media_image_enrichment('${payload(1)}'::jsonb);`),/admitted/);
 assert.match(run(`SELECT public.admit_media_image_enrichment('${payload(1)}'::jsonb);`),/media_capacity_limited/);
 assert.match(run(`SELECT public.persist_media_enrichment('{"inbound_message_id":"${id(1)}","processing_owner":"owner","enrichment":{"kind":"image","text":"observación"}}'::jsonb);`),/complete/);
 for(let n=2;n<=5;n++)run(`SELECT public.admit_media_image_enrichment('${payload(n)}'::jsonb); UPDATE public.messages SET metadata=metadata||jsonb_build_object('media_enrichment',jsonb_build_object('status','retryable','admitted_at',metadata->'media_enrichment'->>'admitted_at')) WHERE id='${id(n)}';`);
 assert.match(run(`SELECT public.admit_media_image_enrichment('${payload(6)}'::jsonb);`),/media_sender_limit/);
 assert.throws(()=>run(`UPDATE public.messages SET processing_lease_until=now()-interval '1 second' WHERE id='${id(7)}'; SELECT public.admit_media_image_enrichment('${payload(7)}'::jsonb);`));
});
