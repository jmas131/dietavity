BEGIN;

-- Access is durable, backend-only and identity-scoped. It is deliberately
-- separate from legacy purchases and from conversational/dietary memory.
CREATE TABLE public.conversation_commercial_access (
  session_id text PRIMARY KEY,
  user_id uuid NULL REFERENCES public.users(id) ON DELETE SET NULL,
  free_episode_inbound_id uuid NULL REFERENCES public.messages(id) ON DELETE RESTRICT,
  free_consumed_at timestamptz NULL,
  initial_offer_inbound_id uuid NULL REFERENCES public.messages(id) ON DELETE RESTRICT,
  initial_offer_outbound_id uuid NULL REFERENCES public.messages(id) ON DELETE RESTRICT,
  initial_offer_state text NOT NULL DEFAULT 'none',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conversation_commercial_access_consumption_check CHECK ((free_episode_inbound_id IS NULL) = (free_consumed_at IS NULL)),
  CONSTRAINT conversation_commercial_access_offer_check CHECK (initial_offer_state IN ('none','obligated','reserved','accepted','failed','reconciliation_required','deferred'))
);

CREATE TABLE public.commercial_entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL,
  user_id uuid NULL REFERENCES public.users(id) ON DELETE SET NULL,
  kind text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  source_reference text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz NULL,
  CONSTRAINT commercial_entitlements_kind_check CHECK (kind IN ('promised_trial','paid_90_day')),
  CONSTRAINT commercial_entitlements_status_check CHECK (status IN ('active','revoked','expired')),
  CONSTRAINT commercial_entitlements_window_check CHECK (ends_at > starts_at),
  CONSTRAINT commercial_entitlements_source_uq UNIQUE (kind, source_reference)
);

CREATE INDEX conversation_commercial_access_user_idx ON public.conversation_commercial_access(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX commercial_entitlements_active_session_idx ON public.commercial_entitlements(session_id, starts_at, ends_at) WHERE status = 'active';
CREATE INDEX commercial_entitlements_active_user_idx ON public.commercial_entitlements(user_id, starts_at, ends_at) WHERE status = 'active' AND user_id IS NOT NULL;

ALTER TABLE public.conversation_commercial_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_commercial_access FORCE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_entitlements FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.conversation_commercial_access, public.commercial_entitlements FROM PUBLIC, anon, authenticated, service_role;

-- The setting is intentionally false unless a future reviewed deployment sets
-- it for the service role. Repository installation alone cannot turn on a paywall.
CREATE FUNCTION public.commercial_episode_feature_enabled()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT COALESCE(current_setting('app.dietavity_commercial_episode_enabled', true), 'off') = 'on';
$$;

-- Project only the consumed episode's canonical group and accepted V4 reply.
-- Missing, incomplete, oversized, or ambiguous evidence returns NULL.
CREATE FUNCTION public.read_original_free_episode_context(target_session_id text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE anchor public.messages%ROWTYPE; group_count integer; expected_count integer; group_valid boolean; request_text text; reply_count integer; reply_valid boolean; guidance text; reply_key text;
BEGIN
  SELECT m.* INTO anchor FROM public.conversation_commercial_access a JOIN public.messages m ON m.id=a.free_episode_inbound_id AND m.session_id=a.session_id AND m.direction='inbound'
  WHERE a.session_id=target_session_id AND a.free_consumed_at IS NOT NULL;
  IF NOT FOUND OR anchor.processing_outcome IS DISTINCT FROM 'completed' OR anchor.processing_completed_at IS NULL OR anchor.provider_message_sid !~ '^(SM|MM)[0-9a-fA-F]{32}$' THEN RETURN NULL; END IF;
  expected_count:=CASE WHEN jsonb_typeof(anchor.metadata->'turn_member_count')='number' AND anchor.metadata->>'turn_member_count' ~ '^[1-9][0-9]?$' THEN (anchor.metadata->>'turn_member_count')::integer END;
  IF expected_count IS NULL OR expected_count>16 OR anchor.metadata->>'turn_position' IS DISTINCT FROM '1' THEN RETURN NULL; END IF;
  SELECT count(*), bool_and(COALESCE(m.processing_outcome='completed' AND m.processing_completed_at IS NOT NULL AND m.metadata->'turn_member_count'=to_jsonb(expected_count) AND jsonb_typeof(m.metadata->'turn_position')='number' AND m.metadata->>'turn_position' ~ '^[1-9][0-9]?$',false))
      AND count(DISTINCT m.metadata->>'turn_position')=expected_count
      AND count(DISTINCT m.processing_order)=expected_count AND min(m.processing_order)=anchor.processing_order
      AND bool_and(COALESCE((NOT (m.metadata ? 'attachments') OR m.metadata->'attachments'='[]'::jsonb) OR (m.metadata->'media_enrichment'->>'status'='complete' AND m.metadata->'media_enrichment'->>'kind' IN ('image','audio') AND NULLIF(btrim(m.metadata->'media_enrichment'->>'text'),'') IS NOT NULL),false))
      AND min(CASE WHEN m.metadata->>'turn_position' ~ '^[1-9][0-9]?$' THEN (m.metadata->>'turn_position')::integer END)=1
      AND max(CASE WHEN m.metadata->>'turn_position' ~ '^[1-9][0-9]?$' THEN (m.metadata->>'turn_position')::integer END)=expected_count,
    string_agg(concat_ws(E'\n',NULLIF(btrim(m.body),''),CASE WHEN m.metadata->'media_enrichment'->>'status'='complete' AND m.metadata->'media_enrichment'->>'kind' IN ('image','audio') THEN NULLIF(btrim(m.metadata->'media_enrichment'->>'text'),'') END),E'\n' ORDER BY m.processing_order,m.id)
    INTO group_count,group_valid,request_text
  FROM public.messages m WHERE m.session_id=anchor.session_id AND m.direction='inbound' AND COALESCE(NULLIF(m.metadata->>'turn_anchor_id',''),m.id::text)=anchor.id::text;
  IF group_count<>expected_count OR group_valid IS NOT TRUE OR NULLIF(btrim(request_text),'') IS NULL OR char_length(request_text)>6000 THEN RETURN NULL; END IF;
  reply_key:='reply:'||anchor.provider_message_sid||':v4';
  SELECT count(*), bool_and(COALESCE(m.session_id=anchor.session_id AND m.delivery_status IN ('accepted','sent','delivered') AND (m.provider_message_sid ~ '^(SM|MM)[0-9a-fA-F]{32}$' OR m.metadata->>'provider_acceptance_evidence'='message_sid') AND m.metadata->>'logical_reply_key'=reply_key AND jsonb_typeof(m.metadata->'part_index')='number' AND jsonb_typeof(m.metadata->'part_count')='number' AND m.metadata->>'part_index' ~ '^[1-8]$' AND m.metadata->>'part_count' ~ '^[1-8]$' AND m.idempotency_key=CASE WHEN m.metadata->>'part_index'='1' THEN reply_key ELSE reply_key||':part:'||lpad(m.metadata->>'part_index',3,'0') END AND NULLIF(btrim(m.body),'') IS NOT NULL AND NULLIF(btrim(m.assistant_response),'') IS NOT NULL,false))
      AND count(DISTINCT m.metadata->>'part_count')=1 AND count(DISTINCT m.metadata->>'part_index')=count(*)
      AND min(CASE WHEN m.metadata->>'part_index' ~ '^[1-8]$' THEN (m.metadata->>'part_index')::integer END)=1
      AND max(CASE WHEN m.metadata->>'part_index' ~ '^[1-8]$' THEN (m.metadata->>'part_index')::integer END)=count(*)
      AND min(CASE WHEN m.metadata->>'part_count' ~ '^[1-8]$' THEN (m.metadata->>'part_count')::integer END)=count(*)
      AND count(DISTINCT m.assistant_response)=1,
    min(m.assistant_response) INTO reply_count,reply_valid,guidance
  FROM public.messages m WHERE m.in_reply_to_id=anchor.id AND m.direction='outbound' AND m.message_kind='sales_ai' AND m.metadata->>'logical_reply_key'=reply_key;
  IF reply_count=0 OR reply_valid IS NOT TRUE OR guidance IS NULL OR char_length(guidance)>4000 THEN RETURN NULL; END IF;
  -- Contact details are not needed to classify a food-decision relationship.
  request_text:=regexp_replace(regexp_replace(request_text,'[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}','[email removed]','gi'),'\+?[0-9][0-9 ()-]{7,}[0-9]','[phone removed]','g');
  guidance:=regexp_replace(regexp_replace(guidance,'[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}','[email removed]','gi'),'\+?[0-9][0-9 ()-]{7,}[0-9]','[phone removed]','g');
  IF char_length(request_text)>6000 OR char_length(guidance)>4000 THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('episode_inbound_id',anchor.id,'inbound_text',request_text,'guidance_text',guidance);
END;
$$;

CREATE FUNCTION public.read_conversation_commercial_episode(target_session_id text, target_user_id uuid DEFAULT NULL)
RETURNS TABLE(feature_enabled boolean, free_consumed boolean, free_episode_inbound_id uuid, grandfathered_trial_active boolean, paid_active boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH instant AS (
    SELECT clock_timestamp() AS checked_at
  ), access AS (
    SELECT * FROM public.conversation_commercial_access WHERE session_id = target_session_id
  ), grants AS (
    SELECT kind
    FROM public.commercial_entitlements CROSS JOIN instant
    WHERE status = 'active' AND starts_at <= instant.checked_at AND ends_at > instant.checked_at
      AND (session_id = target_session_id OR (target_user_id IS NOT NULL AND user_id = target_user_id))
  ) SELECT public.commercial_episode_feature_enabled(),
    COALESCE((SELECT free_consumed_at IS NOT NULL FROM access), false),
    (SELECT free_episode_inbound_id FROM access),
    EXISTS (SELECT 1 FROM grants WHERE kind = 'promised_trial'),
    EXISTS (SELECT 1 FROM grants WHERE kind = 'paid_90_day');
$$;

-- This finalizer is invoked only after the normal V4 multipart delivery gate
-- has durable provider acceptance for every guidance part. It completes the
-- inbound turn and consumes the free allowance in one transaction, then records
-- one offer obligation. Offer dispatch is intentionally independent: a failed
-- offer never reopens or blocks the completed food-decision turn.
CREATE FUNCTION public.finalize_commercial_free_episode(p jsonb)
RETURNS TABLE(state text, offer_obligation_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE inbound public.messages%ROWTYPE; access public.conversation_commercial_access%ROWTYPE; accepted boolean; exempt boolean; offer_id uuid; can_offer boolean; required_members integer; completed_members integer;
BEGIN
  IF jsonb_typeof(p) <> 'object' OR NOT (p ?& ARRAY['inbound_message_id','session_id','processing_owner'])
    OR EXISTS (SELECT 1 FROM jsonb_object_keys(p) k WHERE k NOT IN ('inbound_message_id','session_id','processing_owner')) THEN RAISE EXCEPTION 'COMMERCIAL_FINALIZE_INVALID'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p->>'session_id', 17));
  SELECT * INTO inbound FROM public.messages WHERE id=(p->>'inbound_message_id')::uuid AND session_id=p->>'session_id' AND direction='inbound' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_FINALIZE_INBOUND_INVALID'; END IF;
  IF inbound.processing_outcome='completed' AND inbound.processing_completed_at IS NOT NULL AND inbound.metadata->>'commercial_finalization'='completed_exempt' THEN RETURN QUERY SELECT 'completed_exempt'::text, NULL::uuid; RETURN; END IF;
  INSERT INTO public.conversation_commercial_access(session_id,user_id) VALUES(inbound.session_id,inbound.user_id) ON CONFLICT (session_id) DO NOTHING;
  SELECT * INTO access FROM public.conversation_commercial_access WHERE session_id=inbound.session_id FOR UPDATE;
  IF access.free_episode_inbound_id IS NOT NULL THEN
    IF access.free_episode_inbound_id = inbound.id THEN RETURN QUERY SELECT 'already_finalized'::text, access.initial_offer_outbound_id; RETURN; END IF;
    RAISE EXCEPTION 'COMMERCIAL_FINALIZE_EPISODE_MISMATCH';
  END IF;
  IF inbound.processing_completed_at IS NOT NULL OR inbound.processing_owner IS DISTINCT FROM p->>'processing_owner' OR inbound.processing_lease_until IS NULL OR inbound.processing_lease_until<=now() THEN RAISE EXCEPTION 'COMMERCIAL_FINALIZE_NOT_OWNED'; END IF;
  IF inbound.metadata->'commercial_candidate' IS DISTINCT FROM '{"version":"97b2b-v1","kind":"first_free_food_episode"}'::jsonb THEN
    RETURN QUERY SELECT 'not_free_candidate'::text, NULL::uuid; RETURN;
  END IF;
  SELECT NOT public.commercial_episode_feature_enabled() OR EXISTS (
    SELECT 1 FROM public.commercial_entitlements e
    WHERE e.status='active' AND e.starts_at<=now() AND e.ends_at>now()
      AND (e.session_id=inbound.session_id OR (inbound.user_id IS NOT NULL AND e.user_id=inbound.user_id))
  ) INTO exempt;
  SELECT EXISTS (SELECT 1 FROM public.messages lr_any WHERE lr_any.in_reply_to_id=inbound.id AND lr_any.direction='outbound') AND NOT EXISTS (SELECT 1 FROM (SELECT COALESCE(NULLIF(lr.metadata->>'logical_reply_key',''),lr.idempotency_key) logical_key,COUNT(*) row_count,COUNT(DISTINCT lr.part_index) index_count,MIN(lr.part_index) min_index,MAX(lr.part_index) max_index,MIN(lr.part_count) min_count,MAX(lr.part_count) max_count,BOOL_AND(COALESCE(lr.delivery_status IN ('accepted','scheduled','sent','delivered') AND (lr.provider_message_sid ~ '^(SM|MM)[0-9a-fA-F]{32}$' OR lr.metadata->>'provider_acceptance_evidence'='message_sid') AND lr.session_id=(SELECT session_id FROM public.messages WHERE id=inbound.id) AND lr.part_index BETWEEN 1 AND lr.part_count AND lr.part_count BETWEEN 1 AND 999 AND lr.idempotency_key=CASE WHEN lr.part_index=1 THEN COALESCE(NULLIF(lr.metadata->>'logical_reply_key',''),lr.idempotency_key) ELSE (lr.metadata->>'logical_reply_key')||':part:'||LPAD(lr.part_index::text,3,'0') END AND (NOT lr.declared OR NULLIF(lr.metadata->>'logical_reply_key','') IS NOT NULL) AND (NOT lr.declared OR jsonb_typeof(lr.metadata->'logical_reply_key')='string') AND (lr.declared OR lr.idempotency_key NOT LIKE '%:part:%'),FALSE)) all_accepted FROM (SELECT source.*,source.metadata ?| ARRAY['logical_reply_key','part_index','part_count'] declared,CASE WHEN NOT(source.metadata ?| ARRAY['logical_reply_key','part_index','part_count']) THEN 1 WHEN jsonb_typeof(source.metadata->'part_index')='number' AND source.metadata->>'part_index' ~ '^[1-9][0-9]{0,2}$' THEN (source.metadata->>'part_index')::integer END part_index,CASE WHEN NOT(source.metadata ?| ARRAY['logical_reply_key','part_index','part_count']) THEN 1 WHEN jsonb_typeof(source.metadata->'part_count')='number' AND source.metadata->>'part_count' ~ '^[1-9][0-9]{0,2}$' THEN (source.metadata->>'part_count')::integer END part_count FROM public.messages source) lr WHERE lr.in_reply_to_id=inbound.id AND lr.direction='outbound' GROUP BY COALESCE(NULLIF(lr.metadata->>'logical_reply_key',''),lr.idempotency_key)) logical_reply WHERE logical_reply.logical_key IS NULL OR logical_reply.min_count<1 OR logical_reply.min_count<>logical_reply.max_count OR logical_reply.row_count<>logical_reply.min_count OR logical_reply.index_count<>logical_reply.min_count OR logical_reply.min_index<>1 OR logical_reply.max_index<>logical_reply.min_count OR logical_reply.all_accepted IS NOT TRUE) INTO accepted;
  IF accepted IS NOT TRUE THEN RETURN QUERY SELECT 'guidance_not_accepted'::text, NULL::uuid; RETURN; END IF;
  SELECT count(*) INTO required_members FROM public.messages WHERE direction='inbound' AND session_id=inbound.session_id AND COALESCE(metadata->>'turn_anchor_id',id::text)=inbound.id::text;
  UPDATE public.messages SET processing_owner=NULL, processing_lease_until=NULL, processing_completed_at=now(), processing_outcome='completed', metadata=metadata||jsonb_build_object('session_ordering_state','completed','commercial_finalization',CASE WHEN exempt THEN 'completed_exempt' ELSE 'consumed' END)||CASE WHEN exempt THEN '{}'::jsonb ELSE jsonb_build_object('commercial_free_episode_consumed_at',now()) END
  WHERE direction='inbound' AND session_id=inbound.session_id AND COALESCE(metadata->>'turn_anchor_id',id::text)=inbound.id::text AND processing_completed_at IS NULL AND processing_owner=p->>'processing_owner' AND processing_lease_until>now();
  GET DIAGNOSTICS completed_members=ROW_COUNT;
  IF completed_members<>required_members THEN RAISE EXCEPTION 'COMMERCIAL_FINALIZE_PARTIAL_COMPLETION'; END IF;
  IF exempt THEN RETURN QUERY SELECT 'completed_exempt'::text, NULL::uuid; RETURN; END IF;
  SELECT NOT EXISTS (SELECT 1 FROM public.messages newer WHERE newer.session_id=inbound.session_id AND newer.direction='inbound' AND newer.processing_order>inbound.processing_order AND COALESCE(NULLIF(newer.metadata->>'turn_anchor_id',''),newer.id::text)<>inbound.id::text)
    AND NOT EXISTS (SELECT 1 FROM public.whatsapp_proactive_suppressions s WHERE s.whatsapp_identity=inbound.session_id) INTO can_offer;
  IF can_offer THEN
    INSERT INTO public.messages(user_id,session_id,direction,body,message_kind,provider,idempotency_key,in_reply_to_id,delivery_status,metadata,assistant_response)
    VALUES(inbound.user_id,inbound.session_id,'outbound','Ya usaste tu episodio gratuito. Puedes activar 90 días por $499 MXN con pago único, sin renovación automática. ¿Quieres que te explique cómo activarlo?','sales_deterministic','twilio','commercial-initial-offer:'||inbound.id::text,inbound.id,'pending',jsonb_build_object('logical_reply_key','commercial-initial-offer:'||inbound.id::text,'part_index',1,'part_count',1,'commercial_offer_obligation',true),'Ya usaste tu episodio gratuito. Puedes activar 90 días por $499 MXN con pago único, sin renovación automática. ¿Quieres que te explique cómo activarlo?')
    ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL DO UPDATE SET idempotency_key=EXCLUDED.idempotency_key
    RETURNING id INTO offer_id;
    UPDATE public.conversation_commercial_access SET free_episode_inbound_id=inbound.id, free_consumed_at=now(), initial_offer_inbound_id=inbound.id, initial_offer_outbound_id=offer_id, initial_offer_state='obligated', updated_at=now() WHERE session_id=inbound.session_id;
    RETURN QUERY SELECT 'consumed_offer_obligated'::text, offer_id;
  ELSE
    UPDATE public.conversation_commercial_access SET free_episode_inbound_id=inbound.id, free_consumed_at=now(), initial_offer_inbound_id=inbound.id, initial_offer_state='deferred', updated_at=now() WHERE session_id=inbound.session_id;
    RETURN QUERY SELECT 'consumed_offer_deferred'::text, NULL::uuid;
  END IF;
END;
$$;

-- This claim is independent from the completed inbound turn. It is the only
-- dispatch admission point for an initial commercial offer and rechecks the
-- current opt-out, newer-inbound, feature, and entitlement state immediately
-- before a provider request.
CREATE FUNCTION public.claim_commercial_offer_dispatch(p jsonb)
RETURNS TABLE(dispatch_state text, outbound_id uuid, session_id text, body text, idempotency_key text, dispatch_token text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE offer public.messages%ROWTYPE; access public.conversation_commercial_access%ROWTYPE; token text; identity text;
BEGIN
  IF jsonb_typeof(p) <> 'object' OR NOT (p ?& ARRAY['outbound_id','processing_owner'])
    OR EXISTS (SELECT 1 FROM jsonb_object_keys(p) k WHERE k NOT IN ('outbound_id','processing_owner'))
    OR NULLIF(btrim(p->>'processing_owner'),'') IS NULL THEN RAISE EXCEPTION 'COMMERCIAL_OFFER_CLAIM_INVALID'; END IF;
  SELECT m.session_id INTO identity FROM public.messages m WHERE m.id=(p->>'outbound_id')::uuid AND m.direction='outbound' AND m.metadata->>'commercial_offer_obligation'='true';
  IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_OFFER_UNKNOWN'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(identity,17));
  SELECT m.* INTO offer FROM public.messages m WHERE m.id=(p->>'outbound_id')::uuid AND m.session_id=identity AND m.direction='outbound' AND m.metadata->>'commercial_offer_obligation'='true' FOR UPDATE;
  SELECT a.* INTO access FROM public.conversation_commercial_access a WHERE a.session_id=identity AND a.initial_offer_outbound_id=offer.id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_OFFER_STATE_INVALID'; END IF;
  IF offer.delivery_status IN ('accepted','scheduled','sent','delivered') AND (offer.provider_message_sid ~ '^(SM|MM)[0-9a-fA-F]{32}$' OR offer.metadata->>'provider_acceptance_evidence'='message_sid') THEN
    UPDATE public.conversation_commercial_access a SET initial_offer_state='accepted',updated_at=now() WHERE a.session_id=identity;
    RETURN QUERY SELECT 'accepted'::text,offer.id,offer.session_id,offer.body,offer.idempotency_key,NULL::text; RETURN;
  END IF;
  IF access.initial_offer_state='reserved' AND offer.delivery_status='pending' THEN
    IF COALESCE((offer.metadata->>'commercial_offer_claimed_at')::timestamptz, '-infinity'::timestamptz) > now()-interval '15 minutes' THEN
      RETURN QUERY SELECT 'busy'::text,offer.id,offer.session_id,NULL::text,offer.idempotency_key,NULL::text; RETURN;
    END IF;
    UPDATE public.conversation_commercial_access a SET initial_offer_state='reconciliation_required',updated_at=now() WHERE a.session_id=identity;
    RETURN QUERY SELECT 'reconciliation_required'::text,offer.id,offer.session_id,NULL::text,offer.idempotency_key,NULL::text; RETURN;
  END IF;
  IF NOT public.commercial_episode_feature_enabled() OR EXISTS(SELECT 1 FROM public.whatsapp_proactive_suppressions s WHERE s.whatsapp_identity=offer.session_id)
    OR EXISTS(SELECT 1 FROM public.messages newer WHERE newer.session_id=offer.session_id AND newer.direction='inbound' AND newer.processing_order>(SELECT source.processing_order FROM public.messages source WHERE source.id=offer.in_reply_to_id) AND COALESCE(NULLIF(newer.metadata->>'turn_anchor_id',''),newer.id::text)<>offer.in_reply_to_id::text)
    OR EXISTS(SELECT 1 FROM public.commercial_entitlements e WHERE e.status='active' AND e.starts_at<=now() AND e.ends_at>now() AND (e.session_id=offer.session_id OR (offer.user_id IS NOT NULL AND e.user_id=offer.user_id))) THEN
    UPDATE public.messages SET delivery_status='failed',metadata=metadata||jsonb_build_object('commercial_offer_suppressed_at',now(),'commercial_offer_suppression','authorization_changed') WHERE id=offer.id AND delivery_status='pending';
    UPDATE public.conversation_commercial_access a SET initial_offer_state='deferred',updated_at=now() WHERE a.session_id=identity;
    RETURN QUERY SELECT 'suppressed'::text,offer.id,offer.session_id,offer.body,offer.idempotency_key,NULL::text; RETURN;
  END IF;
  IF access.initial_offer_state='failed' AND offer.delivery_status='failed' AND offer.metadata->>'provider_error_code'='21617' AND offer.metadata->>'provider_acceptance_evidence'='definitive_failure' AND NOT(offer.metadata ? 'commercial_offer_redispatch_token') THEN
    token:=gen_random_uuid()::text; UPDATE public.messages m SET delivery_status='pending',metadata=m.metadata||jsonb_build_object('commercial_offer_redispatch_token',token,'commercial_offer_dispatch_token',token,'commercial_offer_claimed_at',now()) WHERE m.id=offer.id;
  ELSIF access.initial_offer_state='obligated' AND offer.delivery_status='pending' AND offer.provider_message_sid IS NULL AND NOT(offer.metadata ? 'commercial_offer_dispatch_token') THEN
    token:=gen_random_uuid()::text; UPDATE public.messages m SET metadata=m.metadata||jsonb_build_object('commercial_offer_dispatch_token',token,'commercial_offer_claimed_at',now()) WHERE m.id=offer.id;
  ELSE
    UPDATE public.conversation_commercial_access a SET initial_offer_state='reconciliation_required',updated_at=now() WHERE a.session_id=identity AND a.initial_offer_state NOT IN ('failed','deferred','accepted');
    RETURN QUERY SELECT 'reconciliation_required'::text,offer.id,offer.session_id,offer.body,offer.idempotency_key,NULL::text; RETURN;
  END IF;
  UPDATE public.conversation_commercial_access a SET initial_offer_state='reserved',updated_at=now() WHERE a.session_id=identity;
  RETURN QUERY SELECT 'dispatch'::text,offer.id,offer.session_id,offer.body,offer.idempotency_key,token;
END;
$$;

-- Persist provider evidence once for the currently claimed attempt. An expired
-- or ambiguous submission is never automatically retried without evidence.
CREATE FUNCTION public.persist_commercial_offer_result(p jsonb)
RETURNS TABLE(result_state text, outbound_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE identity text; offer public.messages%ROWTYPE; access public.conversation_commercial_access%ROWTYPE; final_state text; code text; sid text; provider_status text; http_status integer;
BEGIN
  IF jsonb_typeof(p)<>'object' OR NOT(p ?& ARRAY['outbound_id','dispatch_token']) OR EXISTS (SELECT 1 FROM jsonb_object_keys(p) k WHERE k NOT IN ('outbound_id','dispatch_token','provider_message_sid','provider_status','status_code','error_code')) OR COALESCE(p->>'dispatch_token','') !~ '^[0-9a-fA-F-]{36}$' THEN RAISE EXCEPTION 'COMMERCIAL_OFFER_RESULT_INVALID'; END IF;
  SELECT m.session_id INTO identity FROM public.messages m WHERE m.id=(p->>'outbound_id')::uuid AND m.direction='outbound' AND m.metadata->>'commercial_offer_obligation'='true';
  IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_OFFER_UNKNOWN'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(identity,17));
  SELECT m.* INTO offer FROM public.messages m WHERE m.id=(p->>'outbound_id')::uuid AND m.session_id=identity FOR UPDATE;
  SELECT a.* INTO access FROM public.conversation_commercial_access a WHERE a.session_id=identity AND a.initial_offer_outbound_id=offer.id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_OFFER_STATE_INVALID'; END IF;
  IF offer.metadata->>'commercial_offer_dispatch_token' IS DISTINCT FROM p->>'dispatch_token' THEN RAISE EXCEPTION 'COMMERCIAL_OFFER_STALE_TOKEN'; END IF;
  IF offer.metadata->>'commercial_offer_result_token'=p->>'dispatch_token' THEN RETURN QUERY SELECT access.initial_offer_state,offer.id; RETURN; END IF;
  IF access.initial_offer_state NOT IN ('reserved','reconciliation_required') OR offer.delivery_status <> 'pending' OR offer.provider_message_sid IS NOT NULL THEN RAISE EXCEPTION 'COMMERCIAL_OFFER_RESULT_CONFLICT'; END IF;
  code:=NULLIF(p->>'error_code',''); sid:=NULLIF(p->>'provider_message_sid',''); provider_status:=NULLIF(lower(p->>'provider_status'),'');
  IF code IS NOT NULL AND code !~ '^[A-Za-z0-9._:-]{1,80}$' THEN RAISE EXCEPTION 'COMMERCIAL_OFFER_RESULT_INVALID'; END IF;
  IF provider_status IS NOT NULL AND provider_status !~ '^[a-z_]{1,40}$' THEN RAISE EXCEPTION 'COMMERCIAL_OFFER_RESULT_INVALID'; END IF;
  IF COALESCE(p->>'status_code','') <> '' AND p->>'status_code' !~ '^[1-5][0-9]{2}$' THEN RAISE EXCEPTION 'COMMERCIAL_OFFER_RESULT_INVALID'; END IF;
  http_status:=NULLIF(p->>'status_code','')::integer;
  final_state:=CASE WHEN sid ~ '^(SM|MM)[0-9a-fA-F]{32}$' THEN 'accepted' WHEN code='21617' OR http_status BETWEEN 400 AND 499 OR provider_status IN ('failed','canceled','undelivered') THEN 'failed' ELSE 'reconciliation_required' END;
  UPDATE public.messages m SET provider_message_sid=CASE WHEN final_state='accepted' THEN sid ELSE NULL END,
    delivery_status=CASE WHEN final_state='reconciliation_required' THEN 'unknown' ELSE final_state END,
    metadata=m.metadata||jsonb_strip_nulls(jsonb_build_object('commercial_offer_result_token',p->>'dispatch_token','provider_error_code',code,'provider_status',provider_status,'provider_http_status',http_status,'provider_acceptance_evidence',CASE WHEN final_state='accepted' THEN 'message_sid' WHEN final_state='failed' THEN 'definitive_failure' ELSE 'reconciliation_required' END,'commercial_offer_result_at',now())) WHERE m.id=offer.id;
  UPDATE public.conversation_commercial_access a SET initial_offer_state=final_state,updated_at=now() WHERE a.session_id=identity;
  RETURN QUERY SELECT final_state,offer.id;
END;
$$;

CREATE FUNCTION public.find_commercial_offer_recovery()
RETURNS TABLE(outbound_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT m.id FROM public.messages m JOIN public.conversation_commercial_access a ON a.initial_offer_outbound_id=m.id
  WHERE m.direction='outbound' AND m.metadata->>'commercial_offer_obligation'='true'
    AND m.provider_message_sid IS NULL
    AND (
      (a.initial_offer_state='obligated' AND m.delivery_status='pending' AND NOT (m.metadata ? 'commercial_offer_dispatch_token'))
      OR (a.initial_offer_state='reserved' AND m.delivery_status='pending' AND COALESCE((m.metadata->>'commercial_offer_claimed_at')::timestamptz,'-infinity'::timestamptz)<=now()-interval '15 minutes')
      OR (a.initial_offer_state='failed' AND m.delivery_status='failed' AND m.metadata->>'provider_error_code'='21617' AND m.metadata->>'provider_acceptance_evidence'='definitive_failure' AND NOT (m.metadata ? 'commercial_offer_redispatch_token'))
    )
  ORDER BY m.timestamp,m.id;
$$;

-- The candidate is durable ledger state, not an execution-local model result.
-- The existing reservation remains the sole owner/lease and multipart gate.
CREATE FUNCTION public.reserve_conversation_v4_reply_with_commercial_candidate(p jsonb)
RETURNS SETOF public.messages LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE candidate boolean; inbound_id uuid; inbound public.messages%ROWTYPE; observed jsonb; current_access jsonb; reservation_payload jsonb; has_outbound boolean;
BEGIN
  IF jsonb_typeof(p)<>'object' OR NOT(p ?& ARRAY['commercial_candidate','commercial_access_snapshot']) OR jsonb_typeof(p->'commercial_candidate')<>'boolean'
    OR EXISTS(SELECT 1 FROM jsonb_object_keys(p) k WHERE k NOT IN ('in_reply_to_id','session_id','processing_owner','base_idempotency_key','logical_body','message_kind','parts','memory_updates','user_id','proactive_outcome','proactive_outcome_status','commercial_candidate','commercial_access_snapshot')) THEN RAISE EXCEPTION 'COMMERCIAL_RESERVATION_INVALID'; END IF;
  observed:=p->'commercial_access_snapshot';
  IF jsonb_typeof(observed)<>'object' OR NOT(observed ?& ARRAY['feature_enabled','free_consumed','free_episode_inbound_id','grandfathered_trial_active','paid_active'])
    OR EXISTS(SELECT 1 FROM jsonb_object_keys(observed) k WHERE k NOT IN ('feature_enabled','free_consumed','free_episode_inbound_id','grandfathered_trial_active','paid_active'))
    OR jsonb_typeof(observed->'feature_enabled')<>'boolean' OR jsonb_typeof(observed->'free_consumed')<>'boolean' OR jsonb_typeof(observed->'paid_active')<>'boolean' OR jsonb_typeof(observed->'grandfathered_trial_active')<>'boolean'
    OR NOT(jsonb_typeof(observed->'free_episode_inbound_id')='null' OR (jsonb_typeof(observed->'free_episode_inbound_id')='string' AND observed->>'free_episode_inbound_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')) THEN RAISE EXCEPTION 'COMMERCIAL_RESERVATION_SNAPSHOT_INVALID'; END IF;
  candidate:= (p->>'commercial_candidate')::boolean; inbound_id:=(p->>'in_reply_to_id')::uuid;
  PERFORM pg_advisory_xact_lock(hashtextextended(p->>'session_id',17));
  SELECT m.* INTO inbound FROM public.messages m WHERE m.id=inbound_id AND m.session_id=p->>'session_id' AND m.direction='inbound' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_RESERVATION_INBOUND_INVALID'; END IF;
  SELECT EXISTS(SELECT 1 FROM public.messages m WHERE m.in_reply_to_id=inbound_id AND m.direction='outbound') INTO has_outbound;
  reservation_payload:=p-'commercial_candidate'-'commercial_access_snapshot';
  IF NOT has_outbound THEN
    -- Entitlement writers must take this same session advisory lock; row locks
    -- additionally serialize changes to existing linked grants during reservation.
    PERFORM 1 FROM public.commercial_entitlements e WHERE e.session_id=inbound.session_id OR (inbound.user_id IS NOT NULL AND e.user_id=inbound.user_id) FOR SHARE;
    SELECT to_jsonb(state) INTO current_access FROM public.read_conversation_commercial_episode(inbound.session_id,inbound.user_id) state;
    IF current_access IS NULL THEN RAISE EXCEPTION 'COMMERCIAL_RESERVATION_ACCESS_UNAVAILABLE'; END IF;
    IF observed->'feature_enabled' IS DISTINCT FROM current_access->'feature_enabled'
      OR ((current_access->>'feature_enabled')::boolean AND observed IS DISTINCT FROM current_access) THEN
      -- A single deterministic response avoids reserving stale generated food,
      -- resets candidate/memory updates, and invites a fresh user-initiated turn.
      reservation_payload:=reservation_payload||jsonb_build_object('logical_body','Tu acceso cambió mientras preparaba la respuesta. Si tienes una urgencia médica, busca atención de inmediato; para dudas sobre medicamentos, consulta a tu profesional de salud. ¿Puedes repetir tu solicitud?', 'parts',jsonb_build_array('Tu acceso cambió mientras preparaba la respuesta. Si tienes una urgencia médica, busca atención de inmediato; para dudas sobre medicamentos, consulta a tu profesional de salud. ¿Puedes repetir tu solicitud?'), 'memory_updates','[]'::jsonb);
      candidate:=false;
    END IF;
  END IF;
  PERFORM public.reserve_conversation_v4_reply_with_proactive_eligibility(reservation_payload);
  IF NOT has_outbound AND candidate AND public.commercial_episode_feature_enabled() THEN
    UPDATE public.messages SET metadata=metadata||jsonb_build_object('commercial_candidate',jsonb_build_object('version','97b2b-v1','kind','first_free_food_episode'))
    WHERE id=inbound_id AND direction='inbound' AND session_id=p->>'session_id' AND processing_owner=p->>'processing_owner' AND processing_completed_at IS NULL AND processing_lease_until>now();
    IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_RESERVATION_NOT_OWNED'; END IF;
  END IF;
  RETURN QUERY SELECT * FROM public.messages WHERE in_reply_to_id=inbound_id AND direction='outbound' ORDER BY (metadata->>'part_index')::integer;
END;
$$;

REVOKE ALL ON FUNCTION public.commercial_episode_feature_enabled(), public.read_conversation_commercial_episode(text,uuid), public.read_original_free_episode_context(text), public.finalize_commercial_free_episode(jsonb), public.claim_commercial_offer_dispatch(jsonb), public.persist_commercial_offer_result(jsonb), public.find_commercial_offer_recovery(), public.reserve_conversation_v4_reply_with_commercial_candidate(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_conversation_commercial_episode(text,uuid), public.read_original_free_episode_context(text), public.finalize_commercial_free_episode(jsonb), public.claim_commercial_offer_dispatch(jsonb), public.persist_commercial_offer_result(jsonb), public.find_commercial_offer_recovery(), public.reserve_conversation_v4_reply_with_commercial_candidate(jsonb) TO service_role;
COMMENT ON TABLE public.conversation_commercial_access IS 'Authoritative session-scoped free-episode and initial-offer state; never inferred from conversation text.';
COMMENT ON TABLE public.commercial_entitlements IS 'Backend-only verified paid or grandfathered access grants; payment processing remains separate.';
COMMIT;
