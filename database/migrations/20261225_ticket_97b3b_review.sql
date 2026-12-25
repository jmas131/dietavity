BEGIN;

ALTER TABLE public.wa_checkout_attempts
  ADD COLUMN link_request uuid REFERENCES public.messages(id),
  ADD COLUMN event_cursor text CHECK (event_cursor ~ '^evt_[A-Za-z0-9]+$'),
  ADD COLUMN payment_deadline timestamptz;
CREATE INDEX wa_pending_notice ON public.messages ((metadata->>'wa_attempt'))
  WHERE delivery_status='pending' AND metadata->>'wa_notice'='link';
UPDATE public.wa_checkout_attempts SET link_request=inbound_id WHERE phase='creating';

-- Only newly reserved offers ask for link consent. Keep historical bodies intact.
CREATE OR REPLACE FUNCTION public.finalize_commercial_free_episode(p jsonb)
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
    VALUES(inbound.user_id,inbound.session_id,'outbound','Ya usaste tu episodio gratuito. Puedes activar 90 días por $499 MXN con pago único, sin renovación automática. ¿Quieres que te envíe el enlace de pago?','sales_deterministic','twilio','commercial-initial-offer:'||inbound.id::text,inbound.id,'pending',jsonb_build_object('wa_checkout_cta','wa90-v1','logical_reply_key','commercial-initial-offer:'||inbound.id::text,'part_index',1,'part_count',1,'commercial_offer_obligation',true),'Ya usaste tu episodio gratuito. Puedes activar 90 días por $499 MXN con pago único, sin renovación automática. ¿Quieres que te envíe el enlace de pago?')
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

CREATE OR REPLACE FUNCTION public.reserve_wa_checkout(inbound uuid, identity text, owner_id text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE m public.messages%ROWTYPE; access record; existing public.wa_checkout_attempts%ROWTYPE;
  request text; explicit_order boolean; wants_link boolean;
  prior_link uuid;
  price text:=current_setting('app.wa_test_price',true);
  product text:=current_setting('app.wa_test_product',true);
  destination text:=current_setting('app.wa_test_success_url',true);
BEGIN
  IF NOT public.commercial_episode_feature_enabled() OR current_setting('app.wa_test_payments',true) IS DISTINCT FROM 'on'
    OR nullif(price,'') IS NULL OR nullif(product,'') IS NULL OR nullif(destination,'') IS NULL THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(identity,17));
  SELECT * INTO m FROM public.messages WHERE id=inbound AND session_id=identity AND direction='inbound'
    AND provider='twilio' AND identity ~ '^\+[1-9][0-9]{7,14}$' AND provider_message_sid ~ '^(SM|MM)[0-9A-Fa-f]{32}$'
    AND processing_order IS NOT NULL AND processing_owner=owner_id AND processing_lease_until>clock_timestamp()
    AND processing_completed_at IS NULL AND timestamp>clock_timestamp()-interval '23 hours 50 minutes'
    AND timestamp<=clock_timestamp() AND coalesce(metadata->>'num_media','0')='0'
    AND coalesce(metadata->>'turn_member_count','1')='1'
    AND coalesce(metadata->>'turn_media_count','0')='0'
    AND coalesce(metadata->>'turn_anchor_id',id::text)=id::text
    FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM public.messages WHERE session_id=identity AND
    (in_reply_to_id=inbound OR (direction='inbound' AND (processing_order>m.processing_order OR
      (id<>inbound AND metadata->>'turn_anchor_id'=inbound::text))))) THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM public.whatsapp_proactive_suppressions WHERE whatsapp_identity=identity) THEN RETURN false; END IF;
  request:=regexp_replace(lower(trim(m.body)), '[[:space:]]+', ' ', 'g');
  request:=translate(request,'áéíóú','aeiou');
  explicit_order:=request ~ '^(yo )?(quiero|deseo|voy a) (pagar|comprar|contratar) (el acceso (de|por) |los )?90 dias( (de|con) dietavity)?( por [$]?499( mxn| pesos)?)?[.!]?$'
    OR request ~ '^quiero (pagar|comprar) dietavity por 90 dias[.!]?$';
  wants_link:=request ~ '^(por favor,? )?(enviame|mandame|pasame|reenviame|comparteme|quiero|necesito) (el )?(link|enlace)( de pago| para pagar)?( otra vez| de nuevo)?(,? por favor)?[.!]?$';
  SELECT * INTO existing FROM public.wa_checkout_attempts
    WHERE session_id=identity AND phase IN ('creating','waiting','review') FOR UPDATE;
  IF existing.phase='review' OR existing.inbound_id=inbound OR EXISTS (
    SELECT 1 FROM public.messages WHERE session_id=identity AND metadata->>'wa_attempt'=existing.id::text
      AND metadata->>'wa_notice'='link' AND delivery_status='unknown'
  ) THEN RETURN false; END IF;

  prior_link:=existing.id;
  IF wants_link AND existing.id IS NULL THEN
    SELECT id INTO prior_link FROM public.wa_checkout_attempts WHERE session_id=identity
      AND phase='expired' AND user_id IS NOT DISTINCT FROM m.user_id ORDER BY created_at DESC LIMIT 1;
  END IF;

  -- A short affirmative is scoped to the exact accepted CTA and the immediate
  -- next turn. A request for another link may instead refer to our last link.
  IF explicit_order IS NOT TRUE AND NOT EXISTS (
    SELECT 1 FROM public.messages offer
    LEFT JOIN public.conversation_commercial_access c ON c.initial_offer_outbound_id=offer.id AND c.session_id=identity
    WHERE offer.session_id=identity AND offer.direction='outbound' AND offer.provider='twilio'
      AND offer.timestamp BETWEEN m.timestamp-interval '23 hours 50 minutes' AND m.timestamp
      AND NOT EXISTS (SELECT 1 FROM public.messages later WHERE later.session_id=identity
        AND later.id NOT IN (inbound,offer.id)
        AND (later.direction='outbound' OR (wants_link AND offer.metadata->>'wa_notice'='link') IS NOT TRUE)
        AND later.timestamp BETWEEN offer.timestamp AND m.timestamp)
      AND (
        (c.initial_offer_state='accepted' AND offer.metadata->>'commercial_offer_obligation'='true'
          AND offer.delivery_status IN ('accepted','scheduled','sent','delivered')
          AND offer.provider_message_sid ~ '^(SM|MM)[0-9A-Fa-f]{32}$'
          AND ((wants_link AND request ~ '( de pago| para pagar)' ) OR (offer.metadata->>'wa_checkout_cta'='wa90-v1'
            AND offer.body='Ya usaste tu episodio gratuito. Puedes activar 90 días por $499 MXN con pago único, sin renovación automática. ¿Quieres que te envíe el enlace de pago?'
            AND c.updated_at<=m.timestamp
            AND (wants_link OR request ~ '^(si|claro que si|si claro|si,? por favor|si,? (mandamelo|enviamelo|pasamelo)|si,? (mandame|enviame|pasame) el (link|enlace)( de pago)?|por favor enviamelo|enviamelo|mandamelo)[.!]?$'))))
        OR (wants_link AND request ~ '( de pago| para pagar)' AND offer.metadata->>'wa_attempt'=prior_link::text
          AND offer.metadata->>'wa_notice'='link' AND offer.delivery_status IN ('accepted','sent','delivered','failed','undelivered'))
      )
  ) THEN RETURN false; END IF;
  SELECT * INTO access FROM public.read_conversation_commercial_episode(identity,m.user_id);
  IF NOT access.free_consumed OR access.paid_active OR access.grandfathered_trial_active THEN RETURN false; END IF;
  IF existing.id IS NULL THEN
    INSERT INTO public.wa_checkout_attempts(inbound_id,link_request,session_id,user_id,price_id,product_id,success_url,live)
      VALUES(inbound,inbound,identity,m.user_id,price,product,destination,false);
  ELSE
    IF existing.user_id IS DISTINCT FROM m.user_id OR existing.price_id<>price OR existing.product_id<>product
      OR existing.link_request IS NOT NULL THEN RETURN false; END IF;
    -- Never reuse cached URLs. A fresh GET must match the reserved product.
    UPDATE public.wa_checkout_attempts SET link_request=inbound,due_at=now(),lease=NULL WHERE id=existing.id;
  END IF;
  UPDATE public.messages SET processing_owner=NULL,processing_lease_until=NULL,processing_completed_at=now(),
    processing_outcome='completed',metadata=metadata||'{"session_ordering_state":"completed","wa_checkout_reserved":true}'
    WHERE id=inbound;
  RETURN true;
END;
$$;

-- Trigger notifications only accelerate a scheduled authoritative read.
CREATE OR REPLACE FUNCTION public.wake_wa_checkout(stripe_id text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  UPDATE public.wa_checkout_attempts SET due_at=now()
    WHERE checkout_id=stripe_id AND phase='waiting' AND lease IS NULL AND due_at>now();
$$;

-- Preserve the idempotent create payload. Pagination belongs to reads only.
DROP FUNCTION public.claim_wa_checkout();
CREATE FUNCTION public.claim_wa_checkout() RETURNS TABLE(attempt uuid,token uuid,operation text,checkout text,price text,destination text,since bigint,after_event text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a public.wa_checkout_attempts%ROWTYPE;
BEGIN
  IF current_setting('app.wa_test_payments',true) IS DISTINCT FROM 'on' THEN RETURN; END IF;
  SELECT * INTO a FROM public.wa_checkout_attempts WHERE due_at<=clock_timestamp()
    ORDER BY due_at LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN; END IF;
  IF (a.phase='creating' AND (a.tries>=4 OR a.created_at<now()-interval '20 hours'))
    OR (a.phase='waiting' AND (a.tries>=1800 OR coalesce(a.payment_deadline,a.created_at+interval '21 days')<now()))
    OR (a.phase='paid' AND a.tries>=4) THEN
    UPDATE public.wa_checkout_attempts SET phase=CASE WHEN phase='paid' THEN 'paid' ELSE 'review' END,review_reason='retry_limit',due_at=NULL,lease=NULL WHERE id=a.id;
    RETURN;
  END IF;
  UPDATE public.wa_checkout_attempts SET tries=tries+1,lease=gen_random_uuid(),due_at=clock_timestamp()+
    CASE WHEN a.phase='creating' THEN interval '2 minutes' ELSE interval '20 minutes' END
    WHERE id=a.id RETURNING * INTO a;
  RETURN QUERY SELECT a.id,a.lease,CASE WHEN a.phase='creating' THEN 'create' ELSE 'retrieve' END,
    a.checkout_id,a.price_id,a.success_url,floor(extract(epoch FROM a.created_at))::bigint-300,a.event_cursor;
END;
$$;

-- Both refund paths hold the same session advisory lock and attempt row.
-- Fail the entire transaction if the original grant cannot be identified.
CREATE FUNCTION public.apply_wa_full_refund(a public.wa_checkout_attempts, receipt text)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE instant timestamptz:=clock_timestamp();
BEGIN
  UPDATE public.commercial_entitlements SET status='revoked',revoked_at=instant
    WHERE kind='paid_90_day' AND source_reference='wa90:'||a.id AND session_id=a.session_id
      AND status IN ('active','expired');
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_REFUND_GRANT_MISMATCH'; END IF;
  UPDATE public.wa_checkout_attempts SET refund_reference=receipt,refunded_at=instant,lease=NULL,due_at=NULL
    WHERE id=a.id AND phase='paid' AND refund_reference IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_REFUND_CONFLICT'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.apply_wa_full_refund(public.wa_checkout_attempts,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.record_wa_checkout(attempt uuid,token uuid,e jsonb) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a public.wa_checkout_attempts%ROWTYPE; instant timestamptz; link text;
BEGIN
  SELECT session_id INTO a.session_id FROM public.wa_checkout_attempts WHERE id=attempt;
  IF NOT FOUND THEN RETURN 'stale'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(a.session_id,17));
  SELECT * INTO a FROM public.wa_checkout_attempts WHERE id=attempt AND lease=token FOR UPDATE;
  IF NOT FOUND THEN RETURN 'stale'; END IF;
  IF current_setting('app.wa_test_payments',true) IS DISTINCT FROM 'on' THEN RETURN 'disabled'; END IF;
  IF (e->>'id' ~ '^cs_test_[A-Za-z0-9]+$' AND e->'livemode'='false'::jsonb AND e->>'mode'='payment'
    AND e->>'reference'='wa90:'||a.id AND e->>'attempt'=a.id::text AND e->>'product'='wa90'
    AND e->'amount'='49900'::jsonb AND e->>'currency'='mxn' AND a.live=false
    AND (a.checkout_id IS NULL OR e->>'id'=a.checkout_id)) IS NOT TRUE THEN
    RAISE EXCEPTION 'WA_SESSION_MISMATCH';
  END IF;
  -- Require the actual expanded line on both POST and GET before a URL can
  -- enter the outbound ledger. A Session total alone cannot identify a SKU.
  IF (e->>'price'=a.price_id AND e->>'stripe_product'=a.product_id
    AND e->'single_item'='true'::jsonb AND e->'quantity'='1'::jsonb) IS NOT TRUE THEN
    RAISE EXCEPTION 'WA_SESSION_CATALOG_MISMATCH';
  END IF;

  IF e->>'status'='expired' AND e->>'payment_status'='unpaid' AND a.payment_deadline IS NULL
    AND (e->'no_intent'='true'::jsonb OR (e->>'intent_status'='canceled' AND e->'received'='0'::jsonb
      AND e->'intent_live'='false'::jsonb AND e->>'intent_attempt'=a.id::text)) THEN
    UPDATE public.wa_checkout_attempts SET phase='expired',link_request=NULL,lease=NULL,due_at=NULL WHERE id=a.id;
    -- A newer explicit request was already authorized under this session lock.
    IF a.link_request IS NOT NULL AND a.link_request<>a.inbound_id AND EXISTS (
      SELECT 1 FROM public.messages original WHERE original.id=a.link_request
        AND original.timestamp>clock_timestamp()-interval '15 minutes'
        AND NOT EXISTS (SELECT 1 FROM public.messages newer WHERE newer.session_id=a.session_id
          AND newer.direction='inbound' AND newer.processing_order>original.processing_order)
    ) AND public.commercial_episode_feature_enabled()
      AND current_setting('app.wa_test_payments',true)='on'
      AND NOT EXISTS (SELECT 1 FROM public.read_conversation_commercial_episode(a.session_id,a.user_id)
        WHERE paid_active OR grandfathered_trial_active)
      AND NOT EXISTS (SELECT 1 FROM public.whatsapp_proactive_suppressions WHERE whatsapp_identity=a.session_id) THEN
      INSERT INTO public.wa_checkout_attempts(inbound_id,link_request,session_id,user_id,price_id,product_id,success_url,live)
        VALUES(a.link_request,a.link_request,a.session_id,a.user_id,a.price_id,a.product_id,a.success_url,false);
      RETURN 'replaced';
    END IF;
    RETURN 'expired';
  END IF;
  IF a.link_request IS NOT NULL AND a.payment_deadline IS NULL AND e->>'status'='open' AND e->>'payment_status'='unpaid' THEN
    IF (e->'no_intent'='true'::jsonb AND to_timestamp((e->>'expires')::bigint)>clock_timestamp()+interval '2 minutes' AND e->>'url' ~ '^https://checkout\.stripe\.com/c/pay/cs_test_[^[:space:]]+$'
      AND split_part(e->>'url','#',1)='https://checkout.stripe.com/c/pay/'|| (e->>'id')) IS NOT TRUE THEN
      RAISE EXCEPTION 'WA_CHECKOUT_INVALID';
    END IF;
    UPDATE public.wa_checkout_attempts SET checkout_id=e->>'id',phase='waiting',link_request=NULL,
      tries=CASE WHEN phase='creating' THEN 0 ELSE tries END,lease=NULL,due_at=now() WHERE id=a.id;
    link:='Activa 90 días por $499 MXN con un solo pago con tarjeta u OXXO, sin renovación automática. '||(e->>'url');
    INSERT INTO public.messages(session_id,user_id,direction,provider,body,assistant_response,message_kind,idempotency_key,in_reply_to_id,delivery_status,metadata)
      VALUES(a.session_id,a.user_id,'outbound','twilio',link,link,'checkout','wa90:link:'||a.id||':'||a.link_request,a.link_request,'pending',jsonb_build_object('wa_attempt',a.id,'wa_notice','link','wa_expires',e->>'expires'));
    RETURN CASE WHEN a.phase='creating' THEN 'created' ELSE 'recovered' END;
  END IF;
  IF a.phase='paid' THEN
    IF (a.method='card' AND e->>'intent'=a.intent_id AND e->>'charge'=a.charge_id
      AND e->>'charge_intent'=a.intent_id AND e->'intent_live'='false'::jsonb AND e->'charge_live'='false'::jsonb
      AND e->>'method'='card' AND e->'disputed'='false'::jsonb AND e->>'refund' ~ '^re_[A-Za-z0-9]+$'
      AND e->'amount_refunded'='49900'::jsonb AND e->>'refund_status'='succeeded' AND e->>'refund_charge'=a.charge_id
      AND e->>'refund_currency'='mxn' AND e->'refund_amount'='49900'::jsonb AND e->'refund_live'='false'::jsonb) IS NOT TRUE THEN
      RAISE EXCEPTION 'WA_REFUND_UNVERIFIED';
    END IF;
    PERFORM public.apply_wa_full_refund(a,e->>'refund');
    RETURN 'refund_verified';
  END IF;
  IF a.phase='creating' THEN RAISE EXCEPTION 'WA_CHECKOUT_INVALID'; END IF;
  IF e->>'payment_status'='unpaid' THEN
    -- Complete/unpaid may be a payable OXXO voucher. Never replace it on
    -- local expiry. Allow 21 days from first observation, including settlement.
    UPDATE public.wa_checkout_attempts SET lease=NULL,link_request=NULL,
      payment_deadline=CASE WHEN e->>'status'='complete' THEN coalesce(payment_deadline,now()+interval '21 days')
        ELSE payment_deadline END WHERE id=a.id;
    RETURN 'pending';
  END IF;
  -- One Events page per lease. Save only a provider cursor, never event payloads.
  IF e->>'event' IS NULL AND e->>'next_event' ~ '^evt_[A-Za-z0-9]+$' AND e->>'next_event' IS DISTINCT FROM a.event_cursor
    AND e->>'payment_status'='paid' AND e->>'status'='complete' AND e->>'intent_status'='succeeded'
    AND e->>'intent_attempt'=a.id::text AND e->'intent_live'='false'::jsonb THEN
    UPDATE public.wa_checkout_attempts SET event_cursor=e->>'next_event',lease=NULL,due_at=now(),link_request=NULL WHERE id=a.id;
    RETURN 'next_page';
  END IF;
  IF e->>'event' IS NULL AND a.event_cursor IS NOT NULL AND e->'end_of_events'='true'::jsonb THEN
    UPDATE public.wa_checkout_attempts SET event_cursor=NULL,lease=NULL WHERE id=a.id;
    RETURN 'rescan';
  END IF;
  IF (e->>'status'='complete' AND e->>'payment_status'='paid' AND e->>'intent' ~ '^pi_[A-Za-z0-9]+$'
    AND e->>'intent_attempt'=a.id::text AND e->>'intent_status'='succeeded' AND e->'received'='49900'::jsonb
    AND e->>'intent_currency'='mxn' AND e->'intent_live'='false'::jsonb
    AND e->>'charge' ~ '^ch_[A-Za-z0-9]+$' AND e->>'charge_intent'=e->>'intent'
    AND e->'charge_live'='false'::jsonb AND e->>'charge_status'='succeeded' AND e->'captured'='49900'::jsonb
    AND e->>'charge_currency'='mxn' AND e->'amount_refunded'='0'::jsonb AND e->'disputed'='false'::jsonb
    AND e->>'method' IN ('card','oxxo') AND e->>'event' ~ '^evt_[A-Za-z0-9]+$'
    AND e->>'event_intent'=e->>'intent' AND e->'event_live'='false'::jsonb
    AND to_timestamp((e->>'succeeded')::bigint) BETWEEN a.created_at-interval '5 minutes' AND clock_timestamp()) IS NOT TRUE THEN
    RAISE EXCEPTION 'WA_PAYMENT_UNVERIFIED';
  END IF;
  instant:=clock_timestamp();
  INSERT INTO public.commercial_entitlements(session_id,user_id,kind,starts_at,ends_at,source_reference)
    VALUES(a.session_id,a.user_id,'paid_90_day',instant,instant+interval '2160 hours','wa90:'||a.id);
  UPDATE public.wa_checkout_attempts SET phase='paid',link_request=NULL,event_cursor=NULL,activated_at=instant,stripe_succeeded_at=to_timestamp((e->>'succeeded')::bigint),
    intent_id=e->>'intent',charge_id=e->>'charge',method=e->>'method',success_event=e->>'event',
    confirmation_state='due',lease=NULL,due_at=NULL WHERE id=a.id;
  RETURN 'activated';
END;
$$;

-- A single-use dispatch marker survives both provider timeouts and lost writes.
-- Window-closed confirmations are deferred for operator review.
CREATE OR REPLACE FUNCTION public.claim_wa_notice() RETURNS TABLE(outbound uuid,session_id text,body text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a public.wa_checkout_attempts%ROWTYPE; notice public.messages%ROWTYPE; copy text; identity text;
BEGIN
  IF current_setting('app.wa_test_payments',true) IS DISTINCT FROM 'on' THEN RETURN; END IF;
  SELECT t.session_id INTO identity FROM public.wa_checkout_attempts t
    WHERE t.confirmation_state='due' OR EXISTS (SELECT 1 FROM public.messages m
      WHERE m.metadata->>'wa_attempt'=t.id::text AND m.metadata->>'wa_notice'='link' AND m.delivery_status='pending' AND NOT m.metadata ? 'wa_claimed')
    ORDER BY t.created_at LIMIT 1;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(identity,17));
  SELECT t.* INTO a FROM public.wa_checkout_attempts t WHERE t.session_id=identity AND
    (t.confirmation_state='due' OR EXISTS (SELECT 1 FROM public.messages m WHERE m.metadata->>'wa_attempt'=t.id::text AND m.metadata->>'wa_notice'='link'
      AND m.delivery_status='pending' AND NOT m.metadata ? 'wa_claimed')) ORDER BY t.created_at LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF a.confirmation_state='due' THEN
    copy:='Recibimos tu pago de $499 MXN. Tu acceso a Dietavity por 90 días ya está activo.';
    INSERT INTO public.messages(session_id,user_id,direction,provider,body,assistant_response,message_kind,idempotency_key,delivery_status,metadata)
      VALUES(identity,a.user_id,'outbound','twilio',copy,copy,'paid_deterministic','wa90:confirmation:'||a.id,'pending',
      jsonb_build_object('wa_attempt',a.id,'wa_notice','confirmation')) RETURNING * INTO notice;
    UPDATE public.wa_checkout_attempts SET confirmation_state='reserved' WHERE id=a.id;
  ELSE
    SELECT * INTO notice FROM public.messages m WHERE m.metadata->>'wa_attempt'=a.id::text AND m.metadata->>'wa_notice'='link'
      AND m.delivery_status='pending' AND NOT m.metadata ? 'wa_claimed' ORDER BY m.timestamp LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN RETURN; END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.session_id=identity AND m.direction='inbound'
      AND m.provider='twilio' AND m.provider_message_sid ~ '^(SM|MM)[0-9A-Fa-f]{32}$'
      AND m.timestamp BETWEEN clock_timestamp()-interval '23 hours 50 minutes' AND clock_timestamp())
    OR EXISTS (SELECT 1 FROM public.whatsapp_proactive_suppressions s WHERE s.whatsapp_identity=identity)
    OR a.refund_reference IS NOT NULL OR a.review_reason IS NOT NULL
    OR (a.phase='paid' AND a.due_at IS NOT NULL)
    OR (a.activated_at IS NOT NULL AND a.activated_at+interval '2160 hours'<=clock_timestamp())
    OR (notice.message_kind='checkout' AND (a.phase<>'waiting' OR notice.timestamp<now()-interval '15 minutes'
      OR a.payment_deadline IS NOT NULL OR a.link_request IS NOT NULL OR coalesce(to_timestamp((notice.metadata->>'wa_expires')::bigint),'-infinity')<=clock_timestamp()+interval '1 minute'
      OR EXISTS (SELECT 1 FROM public.messages newer JOIN public.messages original ON original.id=notice.in_reply_to_id
        WHERE newer.session_id=identity AND newer.direction='inbound' AND newer.processing_order>original.processing_order))) THEN
    UPDATE public.messages SET delivery_status='failed',metadata=metadata||'{"wa_delivery":"deferred"}' WHERE id=notice.id;
    IF notice.message_kind='paid_deterministic' THEN UPDATE public.wa_checkout_attempts SET confirmation_state='review' WHERE id=a.id; END IF;
    RETURN;
  END IF;
  UPDATE public.messages SET delivery_status='unknown',metadata=metadata||jsonb_build_object('wa_claimed',clock_timestamp()) WHERE id=notice.id;
  RETURN QUERY SELECT notice.id,identity,notice.body;
END;
$$;

CREATE OR REPLACE FUNCTION public.finish_wa_notice(outbound uuid,sid text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE notice public.messages%ROWTYPE;
BEGIN
  UPDATE public.messages SET delivery_status='accepted',provider_message_sid=sid
    WHERE id=outbound AND direction='outbound' AND metadata ? 'wa_claimed' AND delivery_status='unknown'
    AND sid ~ '^(SM|MM)[0-9A-Fa-f]{32}$' RETURNING * INTO notice;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOTICE_RECONCILIATION_REQUIRED'; END IF;
  IF notice.metadata->>'wa_notice'='confirmation' THEN
    UPDATE public.wa_checkout_attempts SET confirmation_state='accepted' WHERE id=(notice.metadata->>'wa_attempt')::uuid;
  END IF;
END;
$$;

-- Database owner only. The owner initiates an approved card refund in Stripe,
-- then requests an authenticated verification. OXXO settlement is external.
CREATE OR REPLACE FUNCTION public.owner_wa_refund(attempt uuid,external_receipt uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a public.wa_checkout_attempts%ROWTYPE;
BEGIN
  SELECT session_id INTO STRICT a.session_id FROM public.wa_checkout_attempts WHERE id=attempt;
  PERFORM pg_advisory_xact_lock(hashtextextended(a.session_id,17));
  SELECT * INTO STRICT a FROM public.wa_checkout_attempts WHERE id=attempt AND phase='paid' FOR UPDATE;
  IF a.refund_reference IS NOT NULL THEN
    IF (a.method='card' AND external_receipt IS NULL) OR a.refund_reference='external:'||external_receipt THEN RETURN; END IF;
    RAISE EXCEPTION 'WA_REFUND_CONFLICT';
  END IF;
  IF a.method='card' AND external_receipt IS NULL THEN
    UPDATE public.wa_checkout_attempts SET due_at=now(),tries=0 WHERE id=a.id AND due_at IS NULL;
  ELSIF a.method='oxxo' AND external_receipt IS NOT NULL THEN
    PERFORM public.apply_wa_full_refund(a,'external:'||external_receipt);
  ELSE RAISE EXCEPTION 'WA_REFUND_METHOD_MISMATCH'; END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_wa_refund(uuid,uuid),public.reserve_wa_checkout(uuid,text,text),
  public.wake_wa_checkout(text),public.claim_wa_checkout(),public.record_wa_checkout(uuid,uuid,jsonb),
  public.claim_wa_notice(),public.finish_wa_notice(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reserve_wa_checkout(uuid,text,text),public.wake_wa_checkout(text),
  public.claim_wa_checkout(),public.record_wa_checkout(uuid,uuid,jsonb),public.claim_wa_notice(),
  public.finish_wa_notice(uuid,text) TO service_role;
COMMIT;
