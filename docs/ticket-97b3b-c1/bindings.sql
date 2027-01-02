-- Disposable C1 cluster only. Included after the guarded schema in the same transaction.
SET LOCAL search_path = pg_catalog, public;
CREATE ROLE wa97c1_worker NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE wa97c1_sales NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

-- NOINHERIT does not remove privileges received through PUBLIC.
REVOKE ALL ON DATABASE wa97c_sandbox FROM PUBLIC;
GRANT CONNECT ON DATABASE wa97c_sandbox TO wa97c1_worker, wa97c1_sales;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE EXECUTE ON ALL ROUTINES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO wa97c1_worker, wa97c1_sales;
GRANT EXECUTE ON FUNCTION
  public.claim_wa_checkout(),
  public.record_wa_checkout(uuid,uuid,jsonb),
  public.claim_wa_notice(),
  public.finish_wa_notice(uuid,text)
TO wa97c1_worker;

-- The only direct Sales writer is the existing conversation path.
GRANT SELECT, INSERT, UPDATE ON public.messages TO wa97c1_sales;
GRANT USAGE ON public.messages_inbound_processing_order_seq TO wa97c1_sales;
GRANT SELECT (id,whatsapp_id) ON public.users TO wa97c1_sales;
-- The FIFO statement includes a stale-context UPDATE. Keep default deny RLS
-- on the empty onboarding table. No Sales policy can grant it any row.
GRANT SELECT (session_id), UPDATE (last_question_type,last_question_at,
  commercial_context_expires_at,checkout_authorization_type,checkout_authorized_at,updated_at)
  ON public.onboarding_sessions TO wa97c1_sales;
CREATE POLICY c1_staff_messages ON public.messages FOR ALL TO wa97c1_sales
  USING (session_id = nullif(current_setting('app.wa97c1_staff',true),''))
  WITH CHECK (session_id = nullif(current_setting('app.wa97c1_staff',true),''));
CREATE POLICY c1_staff_lookup ON public.users FOR SELECT TO wa97c1_sales
  USING (whatsapp_id = nullif(current_setting('app.wa97c1_staff',true),''));
GRANT EXECUTE ON FUNCTION
  public.commercial_episode_feature_enabled(),
  public.read_conversation_durable_memory(text,uuid),
  public.read_conversation_commercial_episode(text,uuid),
  public.read_original_free_episode_context(text),
  public.reserve_wa_checkout(uuid,text,text),
  public.reserve_conversation_v4_reply_with_commercial_candidate(jsonb),
  public.finalize_commercial_free_episode(jsonb),
  public.claim_commercial_offer_dispatch(jsonb),
  public.persist_commercial_offer_result(jsonb),
  public.claim_v4_outbound_reconciliation(jsonb)
TO wa97c1_sales;

-- Validate effective privileges, including indirect access. Never call a worker RPC.
DO $acl$
DECLARE
  allowed oid[] := ARRAY[
    'public.claim_wa_checkout()'::regprocedure::oid,
    'public.record_wa_checkout(uuid,uuid,jsonb)'::regprocedure::oid,
    'public.claim_wa_notice()'::regprocedure::oid,
    'public.finish_wa_notice(uuid,text)'::regprocedure::oid
  ];
  worker constant text := 'wa97c1_worker';
BEGIN
  IF (SELECT count(*) FROM pg_roles
      WHERE rolname IN (worker,'wa97c1_sales') AND NOT (rolcanlogin OR rolinherit OR rolsuper
        OR rolbypassrls OR rolreplication OR rolcreatedb OR rolcreaterole)) <> 2
    OR EXISTS (SELECT FROM pg_auth_members WHERE member IN
      (worker::regrole, 'wa97c1_sales'::regrole))
    OR NOT has_database_privilege(worker,current_database(),'CONNECT')
    OR has_database_privilege(worker,current_database(),'CREATE,TEMP')
    OR NOT has_schema_privilege(worker,'public','USAGE')
    OR EXISTS (SELECT FROM pg_namespace n WHERE nspname !~ '^pg_' AND
        (has_schema_privilege(worker,n.oid,'CREATE')
         OR (nspname NOT IN ('public','information_schema') AND has_schema_privilege(worker,n.oid,'USAGE'))))
    OR EXISTS (SELECT FROM pg_proc p WHERE pronamespace='public'::regnamespace AND
        (has_function_privilege(worker,p.oid,'EXECUTE') IS DISTINCT FROM (p.oid=ANY(allowed))
         OR (p.oid=ANY(allowed) AND (NOT p.prosecdef OR p.proconfig IS NULL OR NOT EXISTS (SELECT FROM unnest(p.proconfig) c(value)
               WHERE replace(c.value,' ','')='search_path=pg_catalog,public')
             OR p.proowner <> 'supabase_admin'::regrole
             OR has_function_privilege(worker,p.oid,'EXECUTE WITH GRANT OPTION')))))
    -- The planner may reorder AND terms. Guard kind-specific calls inside CASE.
    OR EXISTS (SELECT FROM pg_class c WHERE relnamespace='public'::regnamespace
      AND CASE WHEN relkind IN ('r','p','v','m','f') THEN
        has_table_privilege(worker,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege(worker,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
      ELSE false END)
    OR EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace
      AND CASE WHEN relkind='S' THEN has_sequence_privilege(worker,oid,'SELECT,USAGE,UPDATE')
      ELSE false END)
    OR has_function_privilege('wa97c1_sales','public.wake_wa_checkout(text)','EXECUTE')
    OR EXISTS (SELECT FROM unnest(allowed) AS r(id)
        WHERE has_function_privilege('wa97c1_sales',r.id,'EXECUTE'))
    OR NOT has_function_privilege('wa97c1_sales','public.reserve_wa_checkout(uuid,text,text)','EXECUTE')
    OR NOT EXISTS (SELECT FROM pg_class WHERE oid='public.onboarding_sessions'::regclass AND relrowsecurity)
    OR EXISTS (SELECT FROM public.onboarding_sessions)
    OR EXISTS (SELECT FROM pg_policy WHERE polrelid='public.onboarding_sessions'::regclass
        AND polroles && ARRAY[0::oid,'wa97c1_sales'::regrole::oid])
    OR EXISTS (SELECT FROM public.wa_checkout_attempts)
    OR EXISTS (SELECT FROM public.commercial_entitlements)
    OR EXISTS (SELECT FROM public.messages)
    OR current_setting('app.wa_test_payments',true) IS DISTINCT FROM 'off'
    OR current_setting('app.dietavity_commercial_episode_enabled',true) IS DISTINCT FROM 'off'
    OR public.commercial_episode_feature_enabled() IS DISTINCT FROM false
  THEN RAISE EXCEPTION 'C1 isolation, privileges or gates failed'; END IF;
END $acl$;
