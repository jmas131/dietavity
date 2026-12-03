BEGIN;
CREATE TABLE public.conversation_proactive_eligibility (
  source_inbound_message_id uuid PRIMARY KEY REFERENCES public.messages(id) ON DELETE RESTRICT,
  session_id text NOT NULL, source_processing_order bigint NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('open','closed','opt_out')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX conversation_proactive_eligibility_session_order_idx ON public.conversation_proactive_eligibility (session_id, source_processing_order DESC);
ALTER TABLE public.conversation_proactive_eligibility ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_proactive_eligibility FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.conversation_proactive_eligibility FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE public.conversation_proactive_eligibility_failures (
  source_inbound_message_id uuid PRIMARY KEY REFERENCES public.messages(id) ON DELETE RESTRICT,
  session_id text NOT NULL,
  failure_code text NOT NULL CHECK (failure_code IN ('invalid_or_missing','persistence_failure')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.conversation_proactive_eligibility_failures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_proactive_eligibility_failures FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.conversation_proactive_eligibility_failures FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.reserve_conversation_v4_reply_with_proactive_eligibility(p jsonb) RETURNS SETOF public.messages
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE inbound public.messages%ROWTYPE; decision text;
BEGIN
  IF jsonb_typeof(p) <> 'object' THEN RAISE EXCEPTION 'CONVERSATION_V4_PROACTIVE_INPUT_INVALID'; END IF;
  decision := CASE WHEN p->>'proactive_outcome' IN ('open','closed','opt_out') THEN p->>'proactive_outcome' ELSE NULL END;
  PERFORM public.reserve_conversation_v4_reply_with_memory(p - 'proactive_outcome' - 'proactive_outcome_status');
  SELECT * INTO inbound FROM public.messages WHERE id=(p->>'in_reply_to_id')::uuid AND session_id=p->>'session_id' AND direction='inbound' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CONVERSATION_V4_PROACTIVE_INBOUND_INVALID'; END IF;
  IF decision IS NULL THEN
    BEGIN INSERT INTO public.conversation_proactive_eligibility_failures(source_inbound_message_id,session_id,failure_code) VALUES(inbound.id,inbound.session_id,'invalid_or_missing') ON CONFLICT DO NOTHING;
    EXCEPTION WHEN OTHERS THEN NULL; END;
  ELSE
    BEGIN
      INSERT INTO public.conversation_proactive_eligibility(source_inbound_message_id,session_id,source_processing_order,outcome) VALUES(inbound.id,inbound.session_id,inbound.processing_order,decision) ON CONFLICT (source_inbound_message_id) DO NOTHING;
      IF EXISTS (SELECT 1 FROM public.conversation_proactive_eligibility WHERE source_inbound_message_id=inbound.id AND outcome<>decision) THEN RAISE EXCEPTION 'CONVERSATION_V4_PROACTIVE_OUTCOME_REPLAY_CHANGED'; END IF;
      IF decision='opt_out' THEN PERFORM public.suppress_whatsapp_proactive_followups(inbound.session_id,inbound.id); END IF;
    EXCEPTION WHEN OTHERS THEN
      IF SQLERRM = 'CONVERSATION_V4_PROACTIVE_OUTCOME_REPLAY_CHANGED' THEN RAISE; END IF;
      BEGIN INSERT INTO public.conversation_proactive_eligibility_failures(source_inbound_message_id,session_id,failure_code) VALUES(inbound.id,inbound.session_id,'persistence_failure') ON CONFLICT DO NOTHING;
      EXCEPTION WHEN OTHERS THEN NULL; END;
    END;
  END IF;
  RETURN QUERY SELECT * FROM public.messages WHERE in_reply_to_id=inbound.id AND direction='outbound' ORDER BY (metadata->>'part_index')::integer;
END $$;
CREATE OR REPLACE FUNCTION public.proactive_followup_dispatchable(p_identity text,p_inbound_id uuid,p_inbound_at timestamptz) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT (now() AT TIME ZONE 'America/Mexico_City')::time >= time '08:00' AND (now() AT TIME ZONE 'America/Mexico_City')::time < time '21:00' AND now() <= p_inbound_at + interval '24 hours'
    AND EXISTS (SELECT 1 FROM public.conversation_proactive_eligibility e WHERE e.source_inbound_message_id=p_inbound_id AND e.session_id=p_identity AND e.outcome='open')
    AND NOT EXISTS (SELECT 1 FROM public.whatsapp_proactive_suppressions s WHERE s.whatsapp_identity=p_identity)
    AND NOT EXISTS (SELECT 1 FROM public.messages i WHERE i.session_id=p_identity AND i.direction='inbound' AND i.id<>p_inbound_id AND i."timestamp">=p_inbound_at)
    AND NOT EXISTS (SELECT 1 FROM public.messages i WHERE i.session_id=p_identity AND i.direction='inbound' AND i.processing_completed_at IS NULL)
    AND NOT EXISTS (SELECT 1 FROM public.messages i WHERE i.session_id=p_identity AND i.direction='inbound' AND (i.metadata->>'reconciliation_state' IN ('operator_required','reconciliation_required') OR i.processing_outcome='reconciliation'));
$$;
REVOKE ALL ON FUNCTION public.reserve_conversation_v4_reply_with_proactive_eligibility(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_conversation_v4_reply_with_proactive_eligibility(jsonb) TO service_role;
COMMIT;
