BEGIN;

-- Dedicated test-mode catalog. No legacy purchase, onboarding or subscription writes.
CREATE TABLE public.wa_checkout_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inbound_id uuid NOT NULL UNIQUE REFERENCES public.messages(id),
  session_id text NOT NULL,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  price_id text NOT NULL CHECK (price_id ~ '^price_[A-Za-z0-9]+$'),
  product_id text NOT NULL CHECK (product_id ~ '^prod_[A-Za-z0-9]+$'),
  success_url text NOT NULL CHECK (success_url ~ '^https://[a-zA-Z0-9.-]+/'),
  live boolean NOT NULL CHECK (live IS FALSE),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  checkout_id text UNIQUE,
  phase text NOT NULL DEFAULT 'creating' CHECK (phase IN ('creating','waiting','expired','paid','review')),
  tries integer NOT NULL DEFAULT 0,
  due_at timestamptz DEFAULT now(),
  lease uuid,
  review_reason text,
  intent_id text UNIQUE,
  charge_id text UNIQUE,
  method text CHECK (method IN ('card','oxxo')),
  success_event text UNIQUE,
  stripe_succeeded_at timestamptz,
  activated_at timestamptz,
  confirmation_state text CHECK (confirmation_state IN ('due','reserved','accepted','review')),
  refund_reference text UNIQUE,
  refunded_at timestamptz,
  CHECK ((phase='paid') = (activated_at IS NOT NULL)),
  CHECK (phase <> 'paid' OR (checkout_id IS NOT NULL AND intent_id IS NOT NULL AND charge_id IS NOT NULL
    AND method IS NOT NULL AND success_event IS NOT NULL AND stripe_succeeded_at IS NOT NULL AND confirmation_state IS NOT NULL))
);
CREATE UNIQUE INDEX wa_one_unresolved_attempt ON public.wa_checkout_attempts(session_id)
  WHERE phase IN ('creating','waiting','review');
CREATE INDEX wa_due_attempts ON public.wa_checkout_attempts(due_at) WHERE due_at IS NOT NULL;
ALTER TABLE public.wa_checkout_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wa_checkout_attempts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.wa_checkout_attempts FROM PUBLIC,anon,authenticated,service_role;

-- Accept only a standalone current text request. A request for an explanation
-- or a short acknowledgement of the initial offer cannot authorize a charge.
CREATE FUNCTION public.reserve_wa_checkout(inbound uuid, identity text, owner_id text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE m public.messages%ROWTYPE; access record;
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
    AND lower(trim(body)) ~ '^((env[ií]ame|m[aá]ndame|p[aá]same) el (link|enlace) de pago|quiero (pagar|comprar) (los 90 días( por \$?499 mxn)?|dietavity por 90 días))[.!]?$'
    FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM public.messages WHERE session_id=identity AND
    (in_reply_to_id=inbound OR (direction='inbound' AND (processing_order>m.processing_order OR
      (id<>inbound AND metadata->>'turn_anchor_id'=inbound::text))))) THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM public.whatsapp_proactive_suppressions WHERE whatsapp_identity=identity) THEN RETURN false; END IF;
  -- A generic link request needs a recent, accepted offer for this product.
  IF lower(trim(m.body)) !~ '^quiero ' AND NOT EXISTS (
    SELECT 1 FROM public.conversation_commercial_access c
    JOIN public.messages offer ON offer.id=c.initial_offer_outbound_id
    WHERE c.session_id=identity AND c.initial_offer_state='accepted' AND offer.session_id=identity
      AND offer.direction='outbound' AND offer.metadata->>'commercial_offer_obligation'='true'
      AND offer.delivery_status IN ('accepted','sent','delivered')
      AND offer.timestamp BETWEEN m.timestamp-interval '23 hours 50 minutes' AND m.timestamp
      AND NOT EXISTS (SELECT 1 FROM public.messages later WHERE later.session_id=identity
        AND later.direction='outbound' AND later.timestamp>offer.timestamp)
  ) THEN RETURN false; END IF;
  SELECT * INTO access FROM public.read_conversation_commercial_episode(identity,m.user_id);
  IF NOT access.free_consumed OR access.paid_active OR access.grandfathered_trial_active
    OR EXISTS (SELECT 1 FROM public.wa_checkout_attempts WHERE session_id=identity AND phase IN ('creating','waiting','review')) THEN RETURN false; END IF;
  INSERT INTO public.wa_checkout_attempts(inbound_id,session_id,user_id,price_id,product_id,success_url,live)
    VALUES(inbound,identity,m.user_id,price,product,destination,false);
  UPDATE public.messages SET processing_owner=NULL,processing_lease_until=NULL,processing_completed_at=now(),
    processing_outcome='completed',metadata=metadata||'{"session_ordering_state":"completed","wa_checkout_reserved":true}'
    WHERE id=inbound;
  RETURN true;
END;
$$;

-- Trigger notifications only accelerate a scheduled authoritative read.
CREATE FUNCTION public.wake_wa_checkout(stripe_id text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  UPDATE public.wa_checkout_attempts SET due_at=now()
    WHERE checkout_id=stripe_id AND phase='waiting' AND lease IS NULL AND due_at>now();
$$;

CREATE FUNCTION public.claim_wa_checkout() RETURNS TABLE(attempt uuid,token uuid,operation text,checkout text,price text,destination text,since bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a public.wa_checkout_attempts%ROWTYPE;
BEGIN
  IF current_setting('app.wa_test_payments',true) IS DISTINCT FROM 'on' THEN RETURN; END IF;
  SELECT * INTO a FROM public.wa_checkout_attempts WHERE due_at<=clock_timestamp()
    ORDER BY due_at LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN; END IF;
  IF (a.phase='creating' AND (a.tries>=4 OR a.created_at<now()-interval '20 hours'))
    OR (a.phase='waiting' AND (a.tries>=480 OR a.created_at<now()-interval '6 days'))
    OR (a.phase='paid' AND a.tries>=4) THEN
    UPDATE public.wa_checkout_attempts SET phase=CASE WHEN phase='paid' THEN 'paid' ELSE 'review' END,review_reason='retry_limit',due_at=NULL,lease=NULL WHERE id=a.id;
    RETURN;
  END IF;
  UPDATE public.wa_checkout_attempts SET tries=tries+1,lease=gen_random_uuid(),due_at=clock_timestamp()+
    CASE WHEN a.phase='creating' THEN interval '2 minutes' ELSE interval '20 minutes' END
    WHERE id=a.id RETURNING * INTO a;
  RETURN QUERY SELECT a.id,a.lease,CASE WHEN a.phase='creating' THEN 'create' ELSE 'retrieve' END,
    a.checkout_id,a.price_id,a.success_url,floor(extract(epoch FROM a.created_at))::bigint-300;
END;
$$;

CREATE FUNCTION public.record_wa_checkout(attempt uuid,token uuid,e jsonb) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a public.wa_checkout_attempts%ROWTYPE; instant timestamptz; link text;
BEGIN
  SELECT session_id INTO a.session_id FROM public.wa_checkout_attempts WHERE id=attempt;
  IF NOT FOUND THEN RETURN 'stale'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(a.session_id,17));
  SELECT * INTO a FROM public.wa_checkout_attempts WHERE id=attempt AND lease=token FOR UPDATE;
  IF NOT FOUND THEN RETURN 'stale'; END IF;
  IF (e->>'id' ~ '^cs_test_[A-Za-z0-9]+$' AND e->'livemode'='false'::jsonb AND e->>'mode'='payment'
    AND e->>'reference'='wa90:'||a.id AND e->>'attempt'=a.id::text AND e->>'product'='wa90'
    AND e->'amount'='49900'::jsonb AND e->>'currency'='mxn' AND a.live=false
    AND (a.checkout_id IS NULL OR e->>'id'=a.checkout_id)) IS NOT TRUE THEN
    RAISE EXCEPTION 'WA_SESSION_MISMATCH';
  END IF;
  IF a.phase='creating' THEN
    IF (e->>'status'='open' AND e->>'url' ~ '^https://checkout\.stripe\.com/c/pay/cs_test_[^[:space:]]+$'
      AND split_part(e->>'url','#',1)='https://checkout.stripe.com/c/pay/'|| (e->>'id')) IS NOT TRUE THEN
      RAISE EXCEPTION 'WA_CHECKOUT_INVALID';
    END IF;
    UPDATE public.wa_checkout_attempts SET checkout_id=e->>'id',phase='waiting',tries=0,lease=NULL,due_at=now() WHERE id=a.id;
    link:='Activa 90 días por $499 MXN con un solo pago con tarjeta u OXXO, sin renovación automática. '||(e->>'url');
    INSERT INTO public.messages(session_id,user_id,direction,provider,body,assistant_response,message_kind,idempotency_key,in_reply_to_id,delivery_status,metadata)
      VALUES(a.session_id,a.user_id,'outbound','twilio',link,link,'checkout','wa90:link:'||a.id,a.inbound_id,'pending',jsonb_build_object('wa_attempt',a.id,'wa_notice','link'));
    RETURN 'created';
  END IF;
  IF a.phase='paid' THEN
    IF (a.method='card' AND e->>'intent'=a.intent_id AND e->>'charge'=a.charge_id
      AND e->>'charge_intent'=a.intent_id AND e->'intent_live'='false'::jsonb AND e->'charge_live'='false'::jsonb
      AND e->>'method'='card' AND e->'disputed'='false'::jsonb AND e->>'refund' ~ '^re_[A-Za-z0-9]+$'
      AND e->'amount_refunded'='49900'::jsonb AND e->>'refund_status'='succeeded' AND e->>'refund_charge'=a.charge_id
      AND e->>'refund_currency'='mxn' AND e->'refund_amount'='49900'::jsonb AND e->'refund_live'='false'::jsonb) IS NOT TRUE THEN
      RAISE EXCEPTION 'WA_REFUND_UNVERIFIED';
    END IF;
    UPDATE public.wa_checkout_attempts SET refund_reference=e->>'refund',refunded_at=clock_timestamp(),lease=NULL,due_at=NULL WHERE id=a.id;
    RETURN 'refund_verified';
  END IF;
  IF e->>'status'='expired' AND e->>'payment_status'='unpaid' THEN
    UPDATE public.wa_checkout_attempts SET phase='expired',lease=NULL,due_at=NULL WHERE id=a.id;
    RETURN 'expired';
  END IF;
  IF e->>'payment_status'='unpaid' THEN
    UPDATE public.wa_checkout_attempts SET lease=NULL WHERE id=a.id;
    RETURN 'pending';
  END IF;
  IF (e->>'status'='complete' AND e->>'payment_status'='paid' AND e->>'price'=a.price_id AND e->>'stripe_product'=a.product_id
    AND e->'single_item'='true'::jsonb AND e->'quantity'='1'::jsonb AND e->>'intent' ~ '^pi_[A-Za-z0-9]+$'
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
  UPDATE public.wa_checkout_attempts SET phase='paid',activated_at=instant,stripe_succeeded_at=to_timestamp((e->>'succeeded')::bigint),
    intent_id=e->>'intent',charge_id=e->>'charge',method=e->>'method',success_event=e->>'event',
    confirmation_state='due',lease=NULL,due_at=NULL WHERE id=a.id;
  RETURN 'activated';
END;
$$;

-- A single-use dispatch marker survives both provider timeouts and lost writes.
-- Window-closed confirmations are deferred for operator review.
CREATE FUNCTION public.claim_wa_notice() RETURNS TABLE(outbound uuid,session_id text,body text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a public.wa_checkout_attempts%ROWTYPE; notice public.messages%ROWTYPE; copy text; identity text;
BEGIN
  IF current_setting('app.wa_test_payments',true) IS DISTINCT FROM 'on' THEN RETURN; END IF;
  SELECT t.session_id INTO identity FROM public.wa_checkout_attempts t
    WHERE t.confirmation_state='due' OR EXISTS (SELECT 1 FROM public.messages m
      WHERE m.idempotency_key='wa90:link:'||t.id AND m.delivery_status='pending' AND NOT m.metadata ? 'wa_claimed')
    ORDER BY t.created_at LIMIT 1;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(identity,17));
  SELECT t.* INTO a FROM public.wa_checkout_attempts t WHERE t.session_id=identity AND
    (t.confirmation_state='due' OR EXISTS (SELECT 1 FROM public.messages m WHERE m.idempotency_key='wa90:link:'||t.id
      AND m.delivery_status='pending' AND NOT m.metadata ? 'wa_claimed')) ORDER BY t.created_at LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF a.confirmation_state='due' THEN
    copy:='Recibimos tu pago de $499 MXN. Tu acceso a Dietavity por 90 días ya está activo.';
    INSERT INTO public.messages(session_id,user_id,direction,provider,body,assistant_response,message_kind,idempotency_key,delivery_status,metadata)
      VALUES(identity,a.user_id,'outbound','twilio',copy,copy,'paid_deterministic','wa90:confirmation:'||a.id,'pending',
      jsonb_build_object('wa_attempt',a.id,'wa_notice','confirmation')) RETURNING * INTO notice;
    UPDATE public.wa_checkout_attempts SET confirmation_state='reserved' WHERE id=a.id;
  ELSE
    SELECT * INTO notice FROM public.messages m WHERE m.idempotency_key='wa90:link:'||a.id FOR UPDATE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.session_id=identity AND m.direction='inbound'
      AND m.provider='twilio' AND m.provider_message_sid ~ '^(SM|MM)[0-9A-Fa-f]{32}$'
      AND m.timestamp BETWEEN clock_timestamp()-interval '23 hours 50 minutes' AND clock_timestamp())
    OR EXISTS (SELECT 1 FROM public.whatsapp_proactive_suppressions s WHERE s.whatsapp_identity=identity)
    OR a.refund_reference IS NOT NULL OR a.review_reason IS NOT NULL
    OR (a.activated_at IS NOT NULL AND a.activated_at+interval '2160 hours'<=clock_timestamp())
    OR (notice.message_kind='checkout' AND (a.phase<>'waiting' OR a.created_at<now()-interval '15 minutes'
      OR EXISTS (SELECT 1 FROM public.messages newer JOIN public.messages original ON original.id=a.inbound_id
        WHERE newer.session_id=identity AND newer.direction='inbound' AND newer.processing_order>original.processing_order))) THEN
    UPDATE public.messages SET delivery_status='failed',metadata=metadata||'{"wa_delivery":"deferred"}' WHERE id=notice.id;
    IF notice.message_kind='paid_deterministic' THEN UPDATE public.wa_checkout_attempts SET confirmation_state='review' WHERE id=a.id; END IF;
    RETURN;
  END IF;
  UPDATE public.messages SET delivery_status='unknown',metadata=metadata||jsonb_build_object('wa_claimed',clock_timestamp()) WHERE id=notice.id;
  RETURN QUERY SELECT notice.id,identity,notice.body;
END;
$$;

CREATE FUNCTION public.finish_wa_notice(outbound uuid,sid text) RETURNS void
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
CREATE FUNCTION public.owner_wa_refund(attempt uuid,external_receipt uuid DEFAULT NULL)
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
    UPDATE public.wa_checkout_attempts SET refund_reference='external:'||external_receipt,refunded_at=clock_timestamp() WHERE id=a.id;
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
