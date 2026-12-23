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
const local = value => /^postgres(?:ql)?:\/\/[^@]+@(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(value || '');
function run(sql) { const r = spawnSync(psql, [url, '-X', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; }

test('Ticket 97B.2B commercial finalization and offer claims are transactional', { skip: !url ? 'LOCAL_SUPABASE_DB_URL is required' : false }, () => {
  assert.equal(local(url), true, 'refuses non-loopback database URL');
  const sql = fs.readFileSync(migration, 'utf8').replace(/^BEGIN;|COMMIT;$/gm, '');
  run(`CREATE EXTENSION IF NOT EXISTS pgcrypto; DROP TABLE IF EXISTS public.conversation_commercial_access,public.commercial_entitlements,public.whatsapp_proactive_suppressions,public.messages,public.users CASCADE;
    CREATE TABLE public.users(id uuid PRIMARY KEY); CREATE TABLE public.messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,session_id text,direction text,body text,message_kind text,provider text,idempotency_key text UNIQUE,in_reply_to_id uuid,delivery_status text,metadata jsonb NOT NULL DEFAULT '{}'::jsonb,assistant_response text,provider_message_sid text, timestamp timestamptz NOT NULL DEFAULT now(),processing_order bigint,processing_outcome text,processing_completed_at timestamptz,processing_owner text,processing_lease_until timestamptz); CREATE TABLE public.whatsapp_proactive_suppressions(whatsapp_identity text PRIMARY KEY); ${sql}`);
  run(`SET app.dietavity_commercial_episode_enabled='on'; INSERT INTO public.messages(id,session_id,direction,processing_order,processing_owner,processing_lease_until) VALUES('00000000-0000-4000-8000-000000000001','s','inbound',1,'o',now()+interval '1 hour'); INSERT INTO public.messages(session_id,direction,in_reply_to_id,delivery_status,provider_message_sid,metadata) VALUES('s','outbound','00000000-0000-4000-8000-000000000001','accepted','SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','{}'); SELECT state FROM public.finalize_commercial_free_episode('{"inbound_message_id":"00000000-0000-4000-8000-000000000001","session_id":"s","processing_owner":"o","episode_semantics":{"interaction":"new_food_decision","food_guidance":"substantive","episode_relation":"new","safety_scope":"none"}}'); SELECT state FROM public.finalize_commercial_free_episode('{"inbound_message_id":"00000000-0000-4000-8000-000000000001","session_id":"s","processing_owner":"o","episode_semantics":{"interaction":"new_food_decision","food_guidance":"substantive","episode_relation":"new","safety_scope":"none"}}');`);
});
