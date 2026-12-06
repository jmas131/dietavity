'use strict';

// Run only against a disposable loopback database:
// LOCAL_SUPABASE_DB_URL=postgresql://... node --test test/ticket-98h-mixed-media-proactive.postgres.integration.test.js
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');
const ordering = require('../lib/session-ordering');

const url = process.env.LOCAL_SUPABASE_DB_URL;
const psql = process.env.PSQL_BIN || '/opt/homebrew/opt/libpq/bin/psql';
const root = path.join(__dirname, '..');
const v4 = path.join(root, 'database/migrations/20261024_v4_authority_and_durable_memory.sql');
const closure = path.join(root, 'database/migrations/20261202_ticket_98b_context_aware_closure.sql');
const ticket98h = path.join(root, 'database/migrations/20261206_ticket_98h_mixed_media_proactive_eligibility.sql');
const local = value => /^postgres(?:ql)?:\/\/[^@]+@(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(value || '');
const payload = value => `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;

function run(sql) {
  const result = spawnSync(psql, [url, '-X', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
}

function reserve(id, session, outcome) {
  return {
    in_reply_to_id: id,
    session_id: session,
    processing_owner: 'ticket-98h-owner',
    base_idempotency_key: `reply:${id}:v4`,
    logical_body: 'Respuesta segura',
    message_kind: 'sales_ai',
    parts: ['Respuesta segura'],
    memory_updates: [],
    ...(outcome == null ? {} : { proactive_outcome: outcome }),
  };
}

test('Ticket 98H persists outcomes on the latest claimed turn member and preserves replay/completion safety',
  { skip: !url ? 'LOCAL_SUPABASE_DB_URL is required' : false }, () => {
    assert.equal(local(url), true, 'refuses non-loopback database URL');
    run(`
      CREATE EXTENSION IF NOT EXISTS pgcrypto;
      DROP TABLE IF EXISTS public.conversation_proactive_eligibility_failures CASCADE;
      DROP TABLE IF EXISTS public.conversation_proactive_eligibility CASCADE;
      DROP TABLE IF EXISTS public.whatsapp_proactive_suppressions CASCADE;
      DROP FUNCTION IF EXISTS public.reserve_conversation_v4_reply_with_proactive_eligibility(jsonb) CASCADE;
      DROP FUNCTION IF EXISTS public.reserve_conversation_v4_reply_with_memory(jsonb) CASCADE;
      DROP FUNCTION IF EXISTS public.suppress_whatsapp_proactive_followups(text,uuid) CASCADE;
      DROP TABLE IF EXISTS public.conversation_durable_memory_updates CASCADE;
      DROP TABLE IF EXISTS public.conversation_durable_memory CASCADE;
      DROP TABLE IF EXISTS public.messages CASCADE;
      DROP TABLE IF EXISTS public.users CASCADE;
      CREATE TABLE public.users (id uuid PRIMARY KEY);
      CREATE TABLE public.messages (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES public.users(id),
        session_id text NOT NULL, direction text NOT NULL, body text, message_kind text, provider text,
        idempotency_key text, in_reply_to_id uuid REFERENCES public.messages(id), delivery_status text,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb, assistant_response text, provider_message_sid text,
        timestamp timestamptz NOT NULL DEFAULT now(), processing_order bigint, processing_outcome text,
        processing_completed_at timestamptz, processing_owner text, processing_lease_until timestamptz
      );
      CREATE UNIQUE INDEX messages_idempotency_key_uidx ON public.messages(idempotency_key) WHERE idempotency_key IS NOT NULL;
      CREATE TABLE public.whatsapp_proactive_suppressions (whatsapp_identity text PRIMARY KEY, source_inbound_message_id uuid);
      CREATE OR REPLACE FUNCTION public.suppress_whatsapp_proactive_followups(p_identity text,p_inbound uuid)
      RETURNS void LANGUAGE plpgsql AS $$ BEGIN
        INSERT INTO public.whatsapp_proactive_suppressions VALUES(p_identity,p_inbound) ON CONFLICT DO NOTHING;
      END $$;
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
      END $$;
      \\i ${v4}
      \\i ${closure}
      \\i ${ticket98h}
      INSERT INTO public.messages(id,session_id,direction,body,provider,delivery_status,processing_order,processing_owner,processing_lease_until,metadata)
      VALUES
        ('00000000-0000-4000-8000-000000000101','turn-open','inbound','foto','twilio','received',1,'ticket-98h-owner',now()+interval '1 hour','{}'),
        ('00000000-0000-4000-8000-000000000102','turn-open','inbound','audio','twilio','received',2,'ticket-98h-owner',now()+interval '1 hour','{"turn_anchor_id":"00000000-0000-4000-8000-000000000101"}'),
        ('00000000-0000-4000-8000-000000000103','turn-open','inbound','Vine a comer a un restaurante','twilio','received',3,'ticket-98h-owner',now()+interval '1 hour','{"turn_anchor_id":"00000000-0000-4000-8000-000000000101"}'),
        ('00000000-0000-4000-8000-000000000201','turn-closed','inbound','No, gracias','twilio','received',4,'ticket-98h-owner',now()+interval '1 hour','{}'),
        ('00000000-0000-4000-8000-000000000301','turn-optout','inbound','No más mensajes','twilio','received',5,'ticket-98h-owner',now()+interval '1 hour','{}'),
        ('00000000-0000-4000-8000-000000000401','turn-invalid','inbound','Hola','twilio','received',6,'ticket-98h-owner',now()+interval '1 hour','{}');
    `);

    const open = reserve('00000000-0000-4000-8000-000000000101', 'turn-open', 'open');
    const closed = reserve('00000000-0000-4000-8000-000000000201', 'turn-closed', 'closed');
    const optout = reserve('00000000-0000-4000-8000-000000000301', 'turn-optout', 'opt_out');
    const invalid = reserve('00000000-0000-4000-8000-000000000401', 'turn-invalid', null);
    const complete = ordering.COMPLETE_INBOUND_SQL.replace('$1::jsonb', payload({
      inbound_message_id: open.in_reply_to_id, processing_owner: 'ticket-98h-owner', session_id: 'turn-open',
    }));
    run(`
      SELECT * FROM public.reserve_conversation_v4_reply_with_proactive_eligibility(${payload(open)});
      SELECT * FROM public.reserve_conversation_v4_reply_with_proactive_eligibility(${payload(open)});
      SELECT * FROM public.reserve_conversation_v4_reply_with_proactive_eligibility(${payload(closed)});
      SELECT * FROM public.reserve_conversation_v4_reply_with_proactive_eligibility(${payload(optout)});
      SELECT * FROM public.reserve_conversation_v4_reply_with_proactive_eligibility(${payload(invalid)});
      UPDATE public.messages SET delivery_status='accepted', provider_message_sid='SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
      WHERE in_reply_to_id='00000000-0000-4000-8000-000000000101';
      ${complete};
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM public.conversation_proactive_eligibility WHERE source_inbound_message_id='00000000-0000-4000-8000-000000000101') THEN RAISE EXCEPTION 'anchor received eligibility'; END IF;
        IF NOT EXISTS (SELECT 1 FROM public.conversation_proactive_eligibility WHERE source_inbound_message_id='00000000-0000-4000-8000-000000000103' AND outcome='open') THEN RAISE EXCEPTION 'latest member missing open eligibility'; END IF;
        IF (SELECT count(*) FROM public.messages WHERE in_reply_to_id='00000000-0000-4000-8000-000000000101' AND direction='outbound') <> 1 THEN RAISE EXCEPTION 'replay duplicated outbound'; END IF;
        IF (SELECT count(*) FROM public.messages WHERE session_id='turn-open' AND processing_outcome='completed') <> 3 THEN RAISE EXCEPTION 'accepted completion did not finish claimed turn'; END IF;
        IF NOT EXISTS (SELECT 1 FROM public.conversation_proactive_eligibility WHERE source_inbound_message_id='00000000-0000-4000-8000-000000000201' AND outcome='closed') THEN RAISE EXCEPTION 'closed outcome missing'; END IF;
        IF NOT EXISTS (SELECT 1 FROM public.conversation_proactive_eligibility WHERE source_inbound_message_id='00000000-0000-4000-8000-000000000301' AND outcome='opt_out') THEN RAISE EXCEPTION 'opt-out outcome missing'; END IF;
        IF NOT EXISTS (SELECT 1 FROM public.whatsapp_proactive_suppressions WHERE whatsapp_identity='turn-optout') THEN RAISE EXCEPTION 'opt-out suppression missing'; END IF;
        IF NOT EXISTS (SELECT 1 FROM public.conversation_proactive_eligibility_failures WHERE source_inbound_message_id='00000000-0000-4000-8000-000000000401' AND failure_code='invalid_or_missing') THEN RAISE EXCEPTION 'invalid outcome was not recorded'; END IF;
      END $$;
    `);
  });
