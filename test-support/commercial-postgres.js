'use strict';

// Both commercial suites require a fresh database on their dedicated loopback port.
module.exports = function initialize(run, migration, database) {
  if (!['dietavity_97b2b_test', 'dietavity_97b3b_test'].includes(database)) throw Error('Invalid test database');
  run(`DO $$ BEGIN
    IF current_database() <> '${database}' OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S')) OR EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public') THEN RAISE EXCEPTION 'requires fresh dedicated database'; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
  END $$;
  CREATE EXTENSION IF NOT EXISTS pgcrypto;
  CREATE TABLE public.users(id uuid PRIMARY KEY);
  CREATE TABLE public.messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES public.users(id), direction text NOT NULL, user_message text, timestamp timestamptz NOT NULL DEFAULT now(), audio_url text, transcript text, intent text, assistant_response text, session_id text NOT NULL, body text, message_kind text, provider text, provider_message_sid text, idempotency_key text, in_reply_to_id uuid REFERENCES public.messages(id), delivery_status text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb, processing_order bigint, processing_owner text, processing_lease_until timestamptz, processing_completed_at timestamptz, processing_outcome text);
  CREATE UNIQUE INDEX messages_idempotency_key_uidx ON public.messages(idempotency_key) WHERE idempotency_key IS NOT NULL;
  CREATE TABLE public.onboarding_sessions(session_id text, last_question_type text, last_question_at timestamptz, commercial_context_expires_at timestamptz, checkout_authorization_type text, checkout_authorized_at timestamptz, updated_at timestamptz);
  CREATE TABLE public.logs(event text, severity text, error_message text, error_context jsonb);
  CREATE TABLE public.whatsapp_proactive_suppressions(whatsapp_identity text PRIMARY KEY, source_inbound_message_id uuid);
  CREATE FUNCTION public.suppress_whatsapp_proactive_followups(p_identity text,p_inbound uuid) RETURNS void LANGUAGE plpgsql AS $$ BEGIN INSERT INTO public.whatsapp_proactive_suppressions VALUES(p_identity,p_inbound) ON CONFLICT DO NOTHING; END $$;
  ${migration('20261024_v4_authority_and_durable_memory.sql')}
  ${migration('20261202_ticket_98b_context_aware_closure.sql')}
  ${migration('20261206_ticket_98h_mixed_media_proactive_eligibility.sql')}
  ${migration('20261030_v4_outbound_reservation_reconciliation.sql')}
  ${migration('20261223_ticket_97b2b_commercial_episode.sql')}`);
};
