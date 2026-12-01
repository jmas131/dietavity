BEGIN;

-- Ticket 98: staff-gated, identity-scoped, non-commercial follow-ups.
ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_message_kind_check;
ALTER TABLE public.messages ADD CONSTRAINT messages_message_kind_check CHECK (message_kind IS NULL OR message_kind IN (
  'user','sales_ai','sales_deterministic','checkout','paid_ai','paid_deterministic','fallback','customer_error','setup_link','welcome','reminder_confirmation','reminder_scheduled','media_clarification','legacy_cancellation','portal_recovery','identity_verification','proactive_followup'
));

CREATE TABLE public.whatsapp_proactive_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  whatsapp_identity text NOT NULL,
  sequence_no integer NOT NULL CHECK (sequence_no > 0),
  source_last_inbound_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE RESTRICT,
  source_last_inbound_at timestamptz NOT NULL,
  state text NOT NULL CHECK (state IN ('drafting','skipped','reserved','dispatching','accepted','failed','reconciliation_required','canceled')),
  body text CHECK (body IS NULL OR (btrim(body) <> '' AND char_length(body) <= 600)),
  outbound_message_id uuid REFERENCES public.messages(id) ON DELETE SET NULL,
  owner text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT whatsapp_proactive_followups_identity_sequence_uq UNIQUE (whatsapp_identity, sequence_no),
  CONSTRAINT whatsapp_proactive_followups_identity_inbound_uq UNIQUE (whatsapp_identity, source_last_inbound_id)
);
CREATE TABLE public.whatsapp_proactive_suppressions (
  whatsapp_identity text PRIMARY KEY,
  source_inbound_message_id uuid REFERENCES public.messages(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX whatsapp_proactive_followups_pending_idx ON public.whatsapp_proactive_followups (state) WHERE state IN ('drafting','reserved','dispatching');
ALTER TABLE public.whatsapp_proactive_followups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_proactive_followups FORCE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_proactive_suppressions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_proactive_suppressions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_proactive_followups, public.whatsapp_proactive_suppressions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.whatsapp_proactive_followups, public.whatsapp_proactive_suppressions TO service_role;

CREATE FUNCTION public.proactive_followup_dispatchable(p_identity text, p_inbound_id uuid, p_inbound_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT (now() AT TIME ZONE 'America/Mexico_City')::time >= time '08:00'
    AND (now() AT TIME ZONE 'America/Mexico_City')::time < time '21:00'
    AND now() <= p_inbound_at + interval '24 hours'
    AND NOT EXISTS (SELECT 1 FROM public.whatsapp_proactive_suppressions s WHERE s.whatsapp_identity=p_identity)
    AND NOT EXISTS (SELECT 1 FROM public.messages i WHERE i.session_id=p_identity AND i.direction='inbound' AND i.id<>p_inbound_id AND i."timestamp">=p_inbound_at)
    AND NOT EXISTS (SELECT 1 FROM public.messages i WHERE i.session_id=p_identity AND i.direction='inbound' AND i.processing_completed_at IS NULL)
    AND NOT EXISTS (SELECT 1 FROM public.messages i WHERE i.session_id=p_identity AND i.direction='inbound' AND (i.metadata->>'reconciliation_state' IN ('operator_required','reconciliation_required') OR i.processing_outcome='reconciliation'));
$$;

CREATE FUNCTION public.claim_whatsapp_proactive_followups(p jsonb)
RETURNS SETOF public.whatsapp_proactive_followups LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE candidate record; result public.whatsapp_proactive_followups%ROWTYPE;
BEGIN
  IF jsonb_typeof(p)<>'object' OR coalesce(nullif(p->>'owner',''),'')='' OR jsonb_typeof(p->'staff_identities')<>'array' OR coalesce((p->>'staff_only')::boolean,true) IS DISTINCT FROM true THEN RAISE EXCEPTION 'PROACTIVE_FOLLOWUP_INVALID'; END IF;
  FOR candidate IN
    SELECT i.session_id, i.id, i."timestamp" FROM public.messages i
    WHERE i.direction='inbound' AND i.provider='twilio' AND i.provider_message_sid ~ '^(SM|MM)[0-9a-fA-F]{32}$'
      AND i."timestamp" BETWEEN now()-interval '18 hours' AND now()-interval '12 hours'
      AND i."timestamp"=(SELECT max(x."timestamp") FROM public.messages x WHERE x.session_id=i.session_id AND x.direction='inbound')
      AND (SELECT count(*) FROM public.messages x WHERE x.session_id=i.session_id AND x.direction='inbound' AND x.provider='twilio' AND x.provider_message_sid ~ '^(SM|MM)[0-9a-fA-F]{32}$')>=3
      AND i.session_id=ANY(ARRAY(SELECT jsonb_array_elements_text(p->'staff_identities')))
      AND public.proactive_followup_dispatchable(i.session_id,i.id,i."timestamp")
      AND NOT EXISTS (SELECT 1 FROM public.whatsapp_proactive_followups f WHERE f.whatsapp_identity=i.session_id AND f.state IN ('drafting','reserved','dispatching','accepted','reconciliation_required'))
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

CREATE FUNCTION public.finalize_whatsapp_proactive_followup(p jsonb)
RETURNS SETOF public.messages LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE f public.whatsapp_proactive_followups%ROWTYPE; out_row public.messages%ROWTYPE; body_text text;
BEGIN
  IF jsonb_typeof(p)<>'object' OR p->>'result' NOT IN ('SEND','SKIP') OR p->>'followup_id' IS NULL THEN RAISE EXCEPTION 'PROACTIVE_FOLLOWUP_INVALID'; END IF;
  SELECT * INTO f FROM public.whatsapp_proactive_followups WHERE id=(p->>'followup_id')::uuid FOR UPDATE; IF NOT FOUND OR f.state<>'drafting' THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(f.whatsapp_identity,17));
  IF p->>'result'='SKIP' THEN UPDATE public.whatsapp_proactive_followups SET state='skipped',updated_at=now() WHERE id=f.id; RETURN; END IF;
  body_text:=btrim(p->>'body');
  IF body_text IS NULL OR body_text='' OR char_length(body_text)>600 OR body_text~*'(https?://|\m(pago|pagar|precio|descuento|oferta|checkout)\M)' THEN RAISE EXCEPTION 'PROACTIVE_FOLLOWUP_BODY_INVALID'; END IF;
  IF NOT public.proactive_followup_dispatchable(f.whatsapp_identity,f.source_last_inbound_id,f.source_last_inbound_at) THEN UPDATE public.whatsapp_proactive_followups SET state='canceled',updated_at=now() WHERE id=f.id; RETURN; END IF;
  INSERT INTO public.messages(session_id,direction,body,message_kind,provider,idempotency_key,delivery_status,metadata)
  VALUES(f.whatsapp_identity,'outbound',body_text,'proactive_followup','twilio','proactive:'||f.id,'pending',jsonb_build_object('proactive_followup_id',f.id,'proactive_source_inbound_id',f.source_last_inbound_id,'logical_reply_key','proactive:'||f.id)) RETURNING * INTO out_row;
  UPDATE public.whatsapp_proactive_followups SET state='reserved',body=body_text,outbound_message_id=out_row.id,updated_at=now() WHERE id=f.id; RETURN NEXT out_row;
END $$;

CREATE FUNCTION public.begin_whatsapp_proactive_dispatch(p_id uuid)
RETURNS SETOF public.messages LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE f public.whatsapp_proactive_followups%ROWTYPE;
BEGIN
  SELECT * INTO f FROM public.whatsapp_proactive_followups WHERE id=p_id FOR UPDATE; IF NOT FOUND OR f.state<>'reserved' THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(f.whatsapp_identity,17));
  IF NOT public.proactive_followup_dispatchable(f.whatsapp_identity,f.source_last_inbound_id,f.source_last_inbound_at) THEN UPDATE public.whatsapp_proactive_followups SET state='canceled',updated_at=now() WHERE id=f.id; RETURN; END IF;
  UPDATE public.whatsapp_proactive_followups SET state='dispatching',updated_at=now() WHERE id=f.id;
  RETURN QUERY SELECT * FROM public.messages WHERE id=f.outbound_message_id AND delivery_status='pending';
END $$;

CREATE FUNCTION public.suppress_whatsapp_proactive_followups(p_identity text,p_inbound uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF nullif(btrim(p_identity),'') IS NULL THEN RAISE EXCEPTION 'PROACTIVE_SUPPRESSION_INVALID'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_identity,17)); INSERT INTO public.whatsapp_proactive_suppressions(whatsapp_identity,source_inbound_message_id) VALUES(p_identity,p_inbound) ON CONFLICT DO NOTHING;
  UPDATE public.whatsapp_proactive_followups SET state='canceled',updated_at=now() WHERE whatsapp_identity=p_identity AND state IN('drafting','reserved');
END $$;

CREATE FUNCTION public.record_whatsapp_proactive_delivery(p jsonb) RETURNS SETOF public.messages LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE m public.messages%ROWTYPE; final_state text;
BEGIN
  IF jsonb_typeof(p)<>'object' OR p->>'idempotency_key' IS NULL THEN RAISE EXCEPTION 'PROACTIVE_DELIVERY_INVALID'; END IF;
  final_state:=CASE WHEN p->>'provider_message_sid' ~ '^(SM|MM)[0-9a-fA-F]{32}$' THEN 'accepted' WHEN coalesce(nullif(p->>'status_code','')::integer,0) BETWEEN 400 AND 499 OR lower(coalesce(p->>'provider_status','')) IN('failed','undelivered','canceled') THEN 'failed' ELSE 'unknown' END;
  UPDATE public.messages SET provider_message_sid=CASE WHEN p->>'provider_message_sid' ~ '^(SM|MM)[0-9a-fA-F]{32}$' THEN p->>'provider_message_sid' ELSE provider_message_sid END,delivery_status=final_state,metadata=metadata||jsonb_build_object('provider_acceptance_evidence',CASE final_state WHEN 'accepted' THEN 'message_sid' WHEN 'failed' THEN 'definitive_failure' ELSE 'reconciliation_required' END) WHERE idempotency_key=p->>'idempotency_key' AND delivery_status='pending' RETURNING * INTO m;
  IF NOT FOUND THEN RETURN; END IF; UPDATE public.whatsapp_proactive_followups SET state=CASE final_state WHEN 'accepted' THEN 'accepted' WHEN 'failed' THEN 'failed' ELSE 'reconciliation_required' END,updated_at=now() WHERE outbound_message_id=m.id AND state='dispatching'; RETURN NEXT m;
END $$;

REVOKE ALL ON FUNCTION public.proactive_followup_dispatchable(text,uuid,timestamptz),public.claim_whatsapp_proactive_followups(jsonb),public.finalize_whatsapp_proactive_followup(jsonb),public.begin_whatsapp_proactive_dispatch(uuid),public.suppress_whatsapp_proactive_followups(text,uuid),public.record_whatsapp_proactive_delivery(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_proactive_followups(jsonb),public.finalize_whatsapp_proactive_followup(jsonb),public.begin_whatsapp_proactive_dispatch(uuid),public.suppress_whatsapp_proactive_followups(text,uuid),public.record_whatsapp_proactive_delivery(jsonb) TO service_role;
COMMIT;
