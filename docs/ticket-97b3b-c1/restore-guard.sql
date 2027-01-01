-- psql -X -1 -v ON_ERROR_STOP=1 on the dedicated C1 cluster only.
SELECT pg_catalog.set_config('wa97c1.expected', :'marker', true) IS NOT NULL;
DO $c1$
BEGIN
  IF current_database() <> 'wa97c_sandbox' OR current_user <> 'supabase_admin'
     OR session_user <> current_user OR NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user)
     OR current_setting('wa97c1.expected') !~ '^[0-9a-f]{48}$'
     OR current_setting('app.wa97c_run',true) IS DISTINCT FROM current_setting('wa97c1.expected')
     OR current_setting('app.wa97c_disposable',true) IS DISTINCT FROM 'wa97c'
     OR current_setting('app.wa97c1_stage',true) IS DISTINCT FROM 'C1'
     OR current_setting('app.wa_test_payments',true) IS DISTINCT FROM 'off'
     OR current_setting('app.dietavity_commercial_episode_enabled',true) IS DISTINCT FROM 'off'
     OR NOT pg_try_advisory_xact_lock(97331)
     OR EXISTS (SELECT FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type='client backend')
     OR EXISTS (SELECT FROM pg_roles WHERE rolname IN ('wa97c1_worker','wa97c1_sales'))
     OR EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace)
  THEN RAISE EXCEPTION 'wrong C1 marker, gates, owner, isolation or empty target'; END IF;
END $c1$;
