'use strict';
// LOCAL_SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:55432/postgres \
//   node --test test/ticket-97b2b-commercial.postgres.integration.test.js
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const url = process.env.LOCAL_SUPABASE_DB_URL;
const psql = process.env.PSQL_BIN || '/opt/homebrew/opt/libpq/bin/psql';
const migration = path.join(__dirname, '..', 'database/migrations/20261223_ticket_97b2b_commercial_episode.sql');
const local = value => /^postgres(?:ql)?:\/\/[^@]+@(?:127\.0\.0\.1|localhost):55439\/dietavity_97b2b_test(?:\?|$)/.test(value || '');
function run(sql) { const r = spawnSync(psql, [url, '-X', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; }

test('Ticket 97B.2B commercial finalization and offer claims are transactional', { skip: !url ? 'LOCAL_SUPABASE_DB_URL is required' : false }, () => {
  assert.equal(local(url), true, 'requires dedicated dietavity_97b2b_test container on 127.0.0.1:55439');
  const sql = fs.readFileSync(migration, 'utf8').replace(/^BEGIN;|COMMIT;$/gm, '');
  run(`CREATE EXTENSION IF NOT EXISTS pgcrypto; DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename IN ('messages','users','conversation_commercial_access')) THEN RAISE EXCEPTION 'requires fresh dedicated database'; END IF; IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF; IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF; IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF; END $$;
    CREATE TABLE public.users(id uuid PRIMARY KEY); CREATE TABLE public.messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,session_id text,direction text,body text,message_kind text,provider text,idempotency_key text UNIQUE,in_reply_to_id uuid,delivery_status text,metadata jsonb NOT NULL DEFAULT '{}'::jsonb,assistant_response text,provider_message_sid text, timestamp timestamptz NOT NULL DEFAULT now(),processing_order bigint,processing_outcome text,processing_completed_at timestamptz,processing_owner text,processing_lease_until timestamptz); CREATE TABLE public.whatsapp_proactive_suppressions(whatsapp_identity text PRIMARY KEY); ${sql}`);
  const output = run(`SET app.dietavity_commercial_episode_enabled='on'; INSERT INTO public.messages(id,session_id,direction,processing_order,processing_owner,processing_lease_until,metadata) VALUES('00000000-0000-4000-8000-000000000001','s','inbound',1,'o',now()+interval '1 hour','{"commercial_candidate":{"version":"97b2b-v1","kind":"first_free_food_episode"}}'); INSERT INTO public.messages(session_id,direction,in_reply_to_id,delivery_status,provider_message_sid,metadata,idempotency_key) VALUES('s','outbound','00000000-0000-4000-8000-000000000001','accepted','SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','{"logical_reply_key":"reply:s:v4","part_index":1,"part_count":1}','reply:s:v4'); SELECT state FROM public.finalize_commercial_free_episode('{"inbound_message_id":"00000000-0000-4000-8000-000000000001","session_id":"s","processing_owner":"o"}'); SELECT state FROM public.finalize_commercial_free_episode('{"inbound_message_id":"00000000-0000-4000-8000-000000000001","session_id":"s","processing_owner":"o"}');`);
  assert.match(output, /consumed_offer_obligated/); assert.match(output, /already_finalized/);
  const persisted = run(`SELECT count(*) FROM public.conversation_commercial_access WHERE free_episode_inbound_id='00000000-0000-4000-8000-000000000001'; SELECT count(*) FROM public.messages WHERE metadata->>'commercial_offer_obligation'='true';`);
  const counts = persisted.trim().split('\n');
  assert.equal(counts.length, 2, 'expected both persisted counts');
  assert.equal(counts[0], '1', 'exactly one allowance consumption');
  assert.equal(counts[1], '1', 'exactly one offer obligation');
});
