BEGIN;

-- A V4 reply represents one claimed customer turn.  Ticket 98 claims the
-- latest completed inbound, so persist its contextual outcome on the latest
-- still-owned member of that turn rather than unconditionally on its anchor.
CREATE OR REPLACE FUNCTION public.reserve_conversation_v4_reply_with_proactive_eligibility(p jsonb)
RETURNS SETOF public.messages
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  inbound public.messages%ROWTYPE;
  eligibility_source public.messages%ROWTYPE;
  decision text;
BEGIN
  IF jsonb_typeof(p) <> 'object' THEN
    RAISE EXCEPTION 'CONVERSATION_V4_PROACTIVE_INPUT_INVALID';
  END IF;

  decision := CASE WHEN p->>'proactive_outcome' IN ('open','closed','opt_out')
    THEN p->>'proactive_outcome' ELSE NULL END;

  PERFORM public.reserve_conversation_v4_reply_with_memory(
    p - 'proactive_outcome' - 'proactive_outcome_status'
  );

  SELECT * INTO inbound
  FROM public.messages
  WHERE id = (p->>'in_reply_to_id')::uuid
    AND session_id = p->>'session_id'
    AND direction = 'inbound'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONVERSATION_V4_PROACTIVE_INBOUND_INVALID';
  END IF;

  SELECT * INTO eligibility_source
  FROM public.messages AS member
  WHERE member.session_id = inbound.session_id
    AND member.direction = 'inbound'
    AND COALESCE(member.metadata->>'turn_anchor_id', member.id::text) = inbound.id::text
    AND member.processing_completed_at IS NULL
    AND member.processing_owner = p->>'processing_owner'
    AND member.processing_lease_until > now()
  ORDER BY member.processing_order DESC, member.id DESC
  LIMIT 1
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONVERSATION_V4_PROACTIVE_TURN_NOT_OWNED';
  END IF;

  IF decision IS NULL THEN
    BEGIN
      INSERT INTO public.conversation_proactive_eligibility_failures(
        source_inbound_message_id, session_id, failure_code
      ) VALUES (
        eligibility_source.id, eligibility_source.session_id, 'invalid_or_missing'
      ) ON CONFLICT DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  ELSE
    BEGIN
      INSERT INTO public.conversation_proactive_eligibility(
        source_inbound_message_id, session_id, source_processing_order, outcome
      ) VALUES (
        eligibility_source.id, eligibility_source.session_id,
        eligibility_source.processing_order, decision
      ) ON CONFLICT (source_inbound_message_id) DO NOTHING;

      IF EXISTS (
        SELECT 1 FROM public.conversation_proactive_eligibility
        WHERE source_inbound_message_id = eligibility_source.id
          AND outcome <> decision
      ) THEN
        RAISE EXCEPTION 'CONVERSATION_V4_PROACTIVE_OUTCOME_REPLAY_CHANGED';
      END IF;

      IF decision = 'opt_out' THEN
        PERFORM public.suppress_whatsapp_proactive_followups(
          eligibility_source.session_id, eligibility_source.id
        );
      END IF;
    EXCEPTION WHEN OTHERS THEN
      IF SQLERRM = 'CONVERSATION_V4_PROACTIVE_OUTCOME_REPLAY_CHANGED' THEN
        RAISE;
      END IF;
      BEGIN
        INSERT INTO public.conversation_proactive_eligibility_failures(
          source_inbound_message_id, session_id, failure_code
        ) VALUES (
          eligibility_source.id, eligibility_source.session_id, 'persistence_failure'
        ) ON CONFLICT DO NOTHING;
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    END;
  END IF;

  RETURN QUERY
  SELECT * FROM public.messages
  WHERE in_reply_to_id = inbound.id AND direction = 'outbound'
  ORDER BY (metadata->>'part_index')::integer;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_conversation_v4_reply_with_proactive_eligibility(jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_conversation_v4_reply_with_proactive_eligibility(jsonb)
  TO service_role;

COMMIT;
