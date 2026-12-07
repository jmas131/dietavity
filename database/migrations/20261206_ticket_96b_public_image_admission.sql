BEGIN;

-- A reservation is made before any provider request. The canonical inbound
-- ledger remains the only durable admission/rate-limit store. `admitted_at`
-- is a JSON timestamp and cannot be used in a btree expression index because
-- PostgreSQL's text-to-timestamptz cast is not immutable. The bounded limits
-- keep these small admission scans safe without a misleading timestamp index.

CREATE OR REPLACE FUNCTION public.admit_media_image_enrichment(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE inbound public.messages%ROWTYPE; existing jsonb; sender_count integer; day_count integer; active_count integer;
BEGIN
  IF jsonb_typeof(p) <> 'object' OR p->>'inbound_message_id' !~ '^[0-9a-fA-F-]{36}$'
    OR coalesce(nullif(p->>'processing_owner',''),'') = '' OR length(p->>'processing_owner') > 160
    OR p->>'sender' !~ '^\+[1-9][0-9]{7,14}$' OR jsonb_typeof(p->'attachment') <> 'object' THEN
    RAISE EXCEPTION 'TICKET_96B_MEDIA_ADMISSION_INVALID';
  END IF;
  PERFORM pg_advisory_xact_lock(91796);
  SELECT * INTO inbound FROM public.messages WHERE id=(p->>'inbound_message_id')::uuid
    AND direction='inbound' AND session_id=p->>'sender' AND processing_owner=p->>'processing_owner'
    AND processing_completed_at IS NULL AND processing_lease_until > now() FOR UPDATE;
  IF NOT FOUND OR jsonb_array_length(coalesce(inbound.metadata->'attachments','[]'::jsonb)) <> 1
    OR inbound.metadata->'attachments'->0 IS DISTINCT FROM p->'attachment' THEN
    RAISE EXCEPTION 'TICKET_96B_MEDIA_ADMISSION_STALE';
  END IF;
  existing := inbound.metadata->'media_enrichment';
  IF existing->>'status' = 'complete' THEN RETURN jsonb_build_object('outcome','complete','enrichment',existing - 'status' - 'completed_at'); END IF;
  IF existing->>'status' = 'reserved' AND coalesce((existing->>'lease_until')::timestamptz, now()) > now() THEN
    RETURN jsonb_build_object('outcome','busy','code','media_capacity_limited');
  END IF;
  SELECT count(*) INTO sender_count FROM public.messages m WHERE m.direction='inbound' AND m.session_id=inbound.session_id
    AND (m.metadata->'media_enrichment'->>'admitted_at')::timestamptz >= now()-interval '24 hours';
  IF sender_count >= 5 THEN RETURN jsonb_build_object('outcome','limited','code','media_sender_limit'); END IF;
  SELECT count(*) INTO day_count FROM public.messages m WHERE m.direction='inbound'
    AND (m.metadata->'media_enrichment'->>'admitted_at')::timestamptz >= (date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC');
  IF day_count >= 100 THEN RETURN jsonb_build_object('outcome','limited','code','media_daily_limit'); END IF;
  SELECT count(*) INTO active_count FROM public.messages m WHERE m.direction='inbound'
    AND m.metadata->'media_enrichment'->>'status'='reserved' AND (m.metadata->'media_enrichment'->>'lease_until')::timestamptz > now();
  IF active_count >= 2 THEN RETURN jsonb_build_object('outcome','busy','code','media_capacity_limited'); END IF;
  UPDATE public.messages SET metadata=metadata||jsonb_build_object('media_enrichment',jsonb_build_object('status','reserved','admitted_at',now(),'lease_until',now()+interval '90 seconds','owner',p->>'processing_owner')) WHERE id=inbound.id;
  RETURN jsonb_build_object('outcome','admitted');
END $$;

CREATE OR REPLACE FUNCTION public.persist_media_enrichment(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result jsonb;
BEGIN
  IF jsonb_typeof(p)<>'object' OR p->>'inbound_message_id' !~ '^[0-9a-fA-F-]{36}$' OR length(coalesce(p->>'processing_owner',''))>160
    OR jsonb_typeof(p->'enrichment')<>'object' OR p->'enrichment' ?| ARRAY['url','base64','bytes']
    OR p->'enrichment'->>'kind' NOT IN ('image','audio') OR length(trim(coalesce(p->'enrichment'->>'text',''))) NOT BETWEEN 1 AND 1200 THEN RAISE EXCEPTION 'TICKET_96B_ENRICHMENT_INVALID'; END IF;
  SELECT metadata->'media_enrichment' INTO result FROM public.messages WHERE id=(p->>'inbound_message_id')::uuid FOR UPDATE;
  IF result->>'status'='complete' AND result->>'kind' IN ('image','audio') THEN RETURN result; END IF;
  UPDATE public.messages SET metadata=metadata||jsonb_build_object('media_enrichment',jsonb_build_object('status','complete','kind',p->'enrichment'->>'kind','text',p->'enrichment'->>'text','admitted_at',metadata->'media_enrichment'->>'admitted_at','completed_at',now()))
    WHERE id=(p->>'inbound_message_id')::uuid AND direction='inbound' AND processing_owner=p->>'processing_owner' AND processing_completed_at IS NULL AND processing_lease_until>now()
      AND (metadata->'media_enrichment'->>'status'='reserved') AND metadata->'media_enrichment'->>'owner'=p->>'processing_owner';
  IF NOT FOUND THEN RAISE EXCEPTION 'TICKET_96B_ENRICHMENT_STALE_OR_CONFLICT'; END IF;
  SELECT metadata->'media_enrichment' INTO result FROM public.messages WHERE id=(p->>'inbound_message_id')::uuid; RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.finalize_media_image_admission(p jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF jsonb_typeof(p)<>'object' OR p->>'inbound_message_id' !~ '^[0-9a-fA-F-]{36}$'
    OR coalesce(nullif(p->>'processing_owner',''),'')='' OR p->>'outcome' NOT IN ('failed','retryable') THEN
    RAISE EXCEPTION 'TICKET_96B_MEDIA_FINALIZE_INVALID';
  END IF;
  UPDATE public.messages SET metadata=metadata||jsonb_build_object('media_enrichment',
    jsonb_build_object('status',p->>'outcome','admitted_at',metadata->'media_enrichment'->>'admitted_at','finished_at',now()))
  WHERE id=(p->>'inbound_message_id')::uuid AND direction='inbound' AND processing_owner=p->>'processing_owner'
    AND processing_completed_at IS NULL AND processing_lease_until>now()
    AND metadata->'media_enrichment'->>'status'='reserved' AND metadata->'media_enrichment'->>'owner'=p->>'processing_owner';
  IF NOT FOUND THEN RAISE EXCEPTION 'TICKET_96B_MEDIA_FINALIZE_STALE'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.admit_media_image_enrichment(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admit_media_image_enrichment(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.persist_media_enrichment(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.persist_media_enrichment(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.finalize_media_image_admission(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_media_image_admission(jsonb) TO service_role;
COMMIT;
