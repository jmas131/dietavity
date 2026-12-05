BEGIN;

-- One shared timing boundary: follow-ups are never considered before twelve
-- hours of inactivity or after the 30-minute-safe WhatsApp service window.
CREATE OR REPLACE FUNCTION public.proactive_followup_timing_eligible(
  p_inbound_at timestamptz,
  p_checked_at timestamptz DEFAULT now()
) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT p_checked_at >= p_inbound_at + interval '12 hours'
    AND p_checked_at <= p_inbound_at + interval '23 hours 30 minutes'
    AND (p_checked_at AT TIME ZONE 'America/Mexico_City')::time >= time '08:00'
    AND (p_checked_at AT TIME ZONE 'America/Mexico_City')::time < time '21:00';
$$;

CREATE OR REPLACE FUNCTION public.proactive_followup_dispatchable(p_identity text,p_inbound_id uuid,p_inbound_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT public.proactive_followup_timing_eligible(p_inbound_at)
    AND EXISTS (
      SELECT 1 FROM public.messages source
      JOIN public.conversation_proactive_eligibility e ON e.source_inbound_message_id=source.id AND e.session_id=p_identity AND e.outcome='open'
      WHERE source.id=p_inbound_id AND source.session_id=p_identity AND source.direction='inbound' AND source."timestamp"=p_inbound_at
        AND source.processing_completed_at IS NOT NULL AND source.processing_outcome='completed'
    )
    AND NOT EXISTS (SELECT 1 FROM public.whatsapp_proactive_suppressions s WHERE s.whatsapp_identity=p_identity)
    AND NOT EXISTS (SELECT 1 FROM public.messages newer WHERE newer.session_id=p_identity AND newer.direction='inbound' AND newer.id<>p_inbound_id AND newer."timestamp">=p_inbound_at);
$$;

CREATE OR REPLACE FUNCTION public.claim_whatsapp_proactive_followups(p jsonb)
RETURNS SETOF public.whatsapp_proactive_followups LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE candidate record; result public.whatsapp_proactive_followups%ROWTYPE; audience_mode text; staff_identities text[];
BEGIN
  IF jsonb_typeof(p)<>'object' OR coalesce(nullif(p->>'owner',''),'')='' THEN RAISE EXCEPTION 'PROACTIVE_FOLLOWUP_INVALID'; END IF;
  audience_mode:=p->>'audience_mode';
  IF audience_mode NOT IN ('staff_only','all_eligible') THEN RAISE EXCEPTION 'PROACTIVE_FOLLOWUP_AUDIENCE_INVALID'; END IF;
  IF audience_mode='staff_only' THEN
    IF jsonb_typeof(p->'staff_identities')<>'array' THEN RAISE EXCEPTION 'PROACTIVE_FOLLOWUP_AUDIENCE_INVALID'; END IF;
    SELECT array_agg(identity) INTO staff_identities FROM (SELECT NULLIF(btrim(value),'') AS identity FROM jsonb_array_elements_text(p->'staff_identities')) identities WHERE identity IS NOT NULL;
    IF coalesce(cardinality(staff_identities),0)=0 THEN RAISE EXCEPTION 'PROACTIVE_FOLLOWUP_AUDIENCE_INVALID'; END IF;
  END IF;
  FOR candidate IN
    SELECT i.session_id,i.id,i."timestamp" FROM public.messages i
    WHERE i.direction='inbound' AND i.provider='twilio' AND i.provider_message_sid ~ '^(SM|MM)[0-9a-fA-F]{32}$'
      AND i.processing_completed_at IS NOT NULL AND i.processing_outcome='completed'
      AND i."timestamp" BETWEEN now()-interval '23 hours 30 minutes' AND now()-interval '12 hours'
      AND i."timestamp"=(SELECT max(x."timestamp") FROM public.messages x WHERE x.session_id=i.session_id AND x.direction='inbound')
      AND (SELECT count(*) FROM public.messages x WHERE x.session_id=i.session_id AND x.direction='inbound' AND x.provider='twilio' AND x.provider_message_sid ~ '^(SM|MM)[0-9a-fA-F]{32}$')>=3
      AND (audience_mode='all_eligible' OR i.session_id=ANY(staff_identities))
      AND public.proactive_followup_dispatchable(i.session_id,i.id,i."timestamp")
      AND NOT EXISTS (SELECT 1 FROM public.whatsapp_proactive_followups f WHERE f.whatsapp_identity=i.session_id AND f.state IN ('drafting','reserved','dispatching','reconciliation_required'))
      AND NOT EXISTS (SELECT 1 FROM public.whatsapp_proactive_followups f WHERE f.whatsapp_identity=i.session_id AND f.source_last_inbound_id=i.id AND f.state='accepted')
    ORDER BY i."timestamp" LIMIT 30
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(candidate.session_id,17));
    IF NOT public.proactive_followup_dispatchable(candidate.session_id,candidate.id,candidate."timestamp") THEN CONTINUE; END IF;
    INSERT INTO public.whatsapp_proactive_followups(whatsapp_identity,sequence_no,source_last_inbound_id,source_last_inbound_at,state,owner)
    SELECT candidate.session_id,coalesce(max(sequence_no),0)+1,candidate.id,candidate."timestamp",'drafting',p->>'owner' FROM public.whatsapp_proactive_followups WHERE whatsapp_identity=candidate.session_id
    ON CONFLICT (whatsapp_identity,source_last_inbound_id) DO NOTHING RETURNING * INTO result;
    IF FOUND THEN RETURN NEXT result; END IF;
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.proactive_followup_timing_eligible(timestamptz,timestamptz),public.proactive_followup_dispatchable(text,uuid,timestamptz),public.claim_whatsapp_proactive_followups(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_proactive_followups(jsonb) TO service_role;
COMMIT;
