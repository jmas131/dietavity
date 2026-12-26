BEGIN;

ALTER TABLE public.wa_checkout_attempts
  ADD COLUMN failure_session_event text UNIQUE,
  ADD COLUMN failure_intent_event text UNIQUE,
  ADD COLUMN oxxo_closed_at timestamptz,
  ADD CONSTRAINT wa_oxxo_closure_shape CHECK (oxxo_closed_at IS NULL OR
    (phase='expired' AND method='oxxo' AND intent_id IS NOT NULL AND checkout_id IS NOT NULL
      AND failure_session_event IS NOT NULL AND failure_intent_event IS NOT NULL));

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
  -- Only a new turn after the authoritative decision can authorize replacement.
  IF EXISTS (SELECT 1 FROM public.wa_checkout_attempts previous WHERE previous.session_id=identity
    AND previous.oxxo_closed_at IS NOT NULL
    AND (previous.oxxo_closed_at>=m.timestamp OR previous.review_reason IS NOT NULL
      OR previous.due_at IS NOT NULL)) THEN RETURN false; END IF;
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

CREATE OR REPLACE FUNCTION public.wake_wa_checkout(stripe_id text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  UPDATE public.wa_checkout_attempts SET due_at=now()
    WHERE checkout_id=stripe_id AND lease IS NULL AND (
      (phase='waiting' AND due_at>now()) OR
      (phase='expired' AND oxxo_closed_at IS NOT NULL AND review_reason IS NULL AND due_at IS NULL));
$$;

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

  -- A redelivery can wake a closed voucher for an authenticated read only.
  -- Never feed it into the Checkout replacement or activation paths.
  IF a.oxxo_closed_at IS NOT NULL THEN
    IF (e->>'intent'=a.intent_id AND e->>'payment_status'='unpaid' AND e->>'status'='complete'
        AND e->>'intent_status'='requires_payment_method' AND e->'received'='0'::jsonb
        AND e->'zero_exposure'='true'::jsonb AND e->'conflict'='false'::jsonb) IS TRUE THEN
      UPDATE public.wa_checkout_attempts SET lease=NULL,due_at=NULL WHERE id=a.id;
      RETURN 'already_expired';
    END IF;
    UPDATE public.wa_checkout_attempts SET lease=NULL,due_at=NULL,review_reason='late_oxxo_conflict',
      phase=CASE WHEN phase IN ('creating','waiting') THEN 'review' ELSE phase END
      WHERE session_id=a.session_id AND (id=a.id OR phase IN ('creating','waiting'));
    RETURN 'conflict';
  END IF;
  IF a.intent_id IS NOT NULL AND a.intent_id IS DISTINCT FROM e->>'intent' THEN
    RAISE EXCEPTION 'WA_PAYMENT_INTENT_CHANGED';
  END IF;
  -- No local timestamp or Session expiry proves a submitted voucher failed.
  IF (a.phase='waiting' AND a.checkout_id=e->>'id' AND e->>'status'='complete'
    AND e->>'payment_status'='unpaid' AND e->>'intent' ~ '^pi_[A-Za-z0-9]+$'
    AND e->>'intent_attempt'=a.id::text AND e->>'intent_currency'='mxn'
    AND e->'intent_live'='false'::jsonb AND e->>'intent_status'='requires_payment_method'
    AND e->>'error_code'='payment_intent_payment_attempt_expired'
    AND e->'zero_exposure'='true'::jsonb AND e->'received'='0'::jsonb
    AND e->'conflict'='false'::jsonb AND e->'oxxo_voucher'='true'::jsonb
    AND e->>'failed_session'=a.checkout_id AND e->>'failed_intent'=e->>'intent'
    AND e->>'failure_session_event' ~ '^evt_[A-Za-z0-9]+$'
    AND e->>'failure_intent_event' ~ '^evt_[A-Za-z0-9]+$'
    AND e->>'failure_session_event'<>e->>'failure_intent_event'
    AND e->'failure_test'='true'::jsonb AND e->'complete_history'='true'::jsonb
    AND to_timestamp((e->>'intent_failed_at')::bigint) BETWEEN a.created_at-interval '5 minutes' AND clock_timestamp()
    AND to_timestamp((e->>'session_failed_at')::bigint) BETWEEN a.created_at-interval '5 minutes' AND clock_timestamp()
  ) IS TRUE THEN
    UPDATE public.wa_checkout_attempts SET phase='expired',method='oxxo',intent_id=e->>'intent',
      failure_session_event=e->>'failure_session_event',failure_intent_event=e->>'failure_intent_event',
      oxxo_closed_at=clock_timestamp(),link_request=NULL,event_cursor=NULL,lease=NULL,due_at=NULL
      WHERE id=a.id;
    RETURN 'oxxo_expired';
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
      intent_id=CASE WHEN e->>'status'='complete' AND e->'voucher_present'='true'::jsonb AND e->>'intent' ~ '^pi_[A-Za-z0-9]+$'
        AND e->>'intent_attempt'=a.id::text AND e->'intent_live'='false'::jsonb
        THEN e->>'intent' ELSE intent_id END,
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

COMMIT;
