'use strict';

// Run only against a fresh, disposable database on the dedicated loopback port.
// LOCAL_SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:55439/dietavity_97b2b_test node --test test/ticket-97b2b-commercial.postgres.integration.test.js
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { CLAIM_NEXT_INBOUND_SQL } = require('../lib/session-ordering');

const url = process.env.LOCAL_SUPABASE_DB_URL;
const psql = process.env.PSQL_BIN || '/opt/homebrew/opt/libpq/bin/psql';
const root = path.join(__dirname, '..', 'database', 'migrations');
const migration = name => fs.readFileSync(path.join(root, name), 'utf8');
const payload = value => `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;
const local = value => /^postgres(?:ql)?:\/\/[^@]+@(?:127\.0\.0\.1|localhost):55439\/dietavity_97b2b_test(?:\?|$)/.test(value || '');
function run(sql) {
  const r = spawnSync(psql, [url, '-X', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}
function runAsync(sql) {
  const child = spawn(psql, [url, '-X', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { stdio: ['pipe', 'pipe', 'pipe'] });
  let stdout = ''; let stderr = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  child.stderr.on('data', chunk => { stderr += chunk; });
  child.stdin.end(sql);
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(stdout) : reject(new Error(stderr)));
  });
}
function reservation(id, session, owner = 'owner') {
  return { in_reply_to_id: id, session_id: session, processing_owner: owner,
    base_idempotency_key: `reply:${id}:v4`, logical_body: 'Respuesta sintética',
    message_kind: 'sales_ai', parts: ['Respuesta sintética'], memory_updates: [],
    proactive_outcome: 'open', proactive_outcome_status: 'valid', commercial_candidate: true,
    commercial_access_snapshot: { feature_enabled: true, free_consumed: false, free_episode_inbound_id: null, grandfathered_trial_active: false, paid_active: false } };
}

test('commercial reservation persists candidate atomically and finalizes accepted guidance', { skip: !url ? 'LOCAL_SUPABASE_DB_URL is required' : false }, async () => {
  assert.equal(local(url), true, 'requires dedicated dietavity_97b2b_test database on loopback port 55439');
  run(`DO $$ BEGIN
    IF current_database() <> 'dietavity_97b2b_test' OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S')) OR EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public') THEN RAISE EXCEPTION 'requires fresh dedicated database'; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
  END $$;
  CREATE EXTENSION IF NOT EXISTS pgcrypto;
  CREATE TABLE public.users(id uuid PRIMARY KEY);
  CREATE TABLE public.messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES public.users(id), direction text NOT NULL, user_message text, timestamp timestamptz NOT NULL DEFAULT now(), audio_url text, transcript text, intent text, assistant_response text, session_id text NOT NULL, body text, message_kind text, provider text, provider_message_sid text, idempotency_key text, in_reply_to_id uuid REFERENCES public.messages(id), delivery_status text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb, processing_order bigint, processing_owner text, processing_lease_until timestamptz, processing_completed_at timestamptz, processing_outcome text);
  CREATE UNIQUE INDEX messages_idempotency_key_uidx ON public.messages(idempotency_key) WHERE idempotency_key IS NOT NULL;
  CREATE TABLE public.onboarding_sessions(session_id text, last_question_type text, last_question_at timestamptz, commercial_context_expires_at timestamptz, checkout_authorization_type text, checkout_authorized_at timestamptz, updated_at timestamptz);
  CREATE TABLE public.logs(event text, severity text, error_message text, error_context jsonb);
  CREATE TABLE public.whatsapp_proactive_suppressions(whatsapp_identity text PRIMARY KEY, source_inbound_message_id uuid);
  CREATE FUNCTION public.suppress_whatsapp_proactive_followups(p_identity text,p_inbound uuid) RETURNS void LANGUAGE plpgsql AS $$ BEGIN INSERT INTO public.whatsapp_proactive_suppressions VALUES(p_identity,p_inbound) ON CONFLICT DO NOTHING; END $$;
  ${migration('20261024_v4_authority_and_durable_memory.sql')}
  ${migration('20261202_ticket_98b_context_aware_closure.sql')}
  ${migration('20261206_ticket_98h_mixed_media_proactive_eligibility.sql')}
  ${migration('20261030_v4_outbound_reservation_reconciliation.sql')}
  ${migration('20261223_ticket_97b2b_commercial_episode.sql')}`);

  const first = '00000000-0000-4000-8000-000000000001';
  const failed = '00000000-0000-4000-8000-000000000002';
  const disabled = '00000000-0000-4000-8000-000000000003';
  const finalize = payload({ inbound_message_id: first, session_id: 'synthetic-enabled', processing_owner: 'owner' });
  const output = run(`
    INSERT INTO public.messages(id,session_id,direction,body,provider,provider_message_sid,idempotency_key,delivery_status,processing_order,processing_owner,processing_lease_until) VALUES
      ('${first}','synthetic-enabled','inbound','ayuda','twilio','SM11111111111111111111111111111111','inbound:1','received',1,'owner',now()+interval '1 hour'),
      ('${failed}','synthetic-failed','inbound','ayuda','twilio','SM22222222222222222222222222222222','inbound:2','received',1,'owner',now()+interval '1 hour'),
      ('${disabled}','synthetic-disabled','inbound','ayuda','twilio','SM33333333333333333333333333333333','inbound:3','received',1,'owner',now()+interval '1 hour');
    DO $$ BEGIN IF public.commercial_episode_feature_enabled() IS NOT FALSE THEN RAISE EXCEPTION 'feature must default off'; END IF; END $$;
    SELECT count(*) FROM public.reserve_conversation_v4_reply_with_commercial_candidate(${payload({ ...reservation(disabled, 'synthetic-disabled'), commercial_access_snapshot: { ...reservation(disabled, 'synthetic-disabled').commercial_access_snapshot, feature_enabled: false } })});
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM public.messages WHERE id='${disabled}' AND metadata ? 'commercial_candidate') THEN RAISE EXCEPTION 'disabled candidate persisted'; END IF;
      IF NOT EXISTS (SELECT 1 FROM public.messages WHERE in_reply_to_id='${disabled}' AND idempotency_key='reply:${disabled}:v4' AND delivery_status='pending') THEN RAISE EXCEPTION 'disabled V4 reservation missing'; END IF;
    END $$;
    SET app.dietavity_commercial_episode_enabled='on';
    SELECT count(*) FROM public.reserve_conversation_v4_reply_with_commercial_candidate(${payload(reservation(first, 'synthetic-enabled'))});
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM public.messages WHERE id='${first}' AND metadata->'commercial_candidate' = '{"version":"97b2b-v1","kind":"first_free_food_episode"}'::jsonb) THEN RAISE EXCEPTION 'candidate missing'; END IF;
      IF NOT EXISTS (SELECT 1 FROM public.messages WHERE in_reply_to_id='${first}' AND direction='outbound' AND idempotency_key='reply:${first}:v4' AND delivery_status='pending' AND metadata->>'part_index'='1' AND metadata->>'part_count'='1') THEN RAISE EXCEPTION 'canonical reservation missing'; END IF;
      BEGIN
        PERFORM public.reserve_conversation_v4_reply_with_commercial_candidate(${payload(reservation(failed, 'synthetic-failed', 'wrong-owner'))});
        RAISE EXCEPTION 'reservation unexpectedly succeeded';
      EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT LIKE '%NOT_OWNED%' THEN RAISE; END IF;
      END;
      IF EXISTS (SELECT 1 FROM public.messages WHERE id='${failed}' AND metadata ? 'commercial_candidate') OR EXISTS (SELECT 1 FROM public.messages WHERE in_reply_to_id='${failed}') THEN RAISE EXCEPTION 'failed reservation persisted state'; END IF;
    END $$;
    UPDATE public.messages SET delivery_status='accepted',provider_message_sid='SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',metadata=metadata||'{"provider_acceptance_evidence":"message_sid"}'::jsonb WHERE in_reply_to_id='${first}' AND direction='outbound';
    SELECT state FROM public.finalize_commercial_free_episode(${finalize});
    SELECT state FROM public.finalize_commercial_free_episode(${finalize});
    SELECT count(*) FROM public.conversation_commercial_access WHERE free_episode_inbound_id='${first}' AND free_consumed_at IS NOT NULL;
    SELECT count(*) FROM public.messages WHERE in_reply_to_id='${first}' AND metadata->>'commercial_offer_obligation'='true';
    SELECT count(*) FROM public.messages WHERE id='${first}' AND processing_outcome='completed' AND processing_completed_at IS NOT NULL;
  `);
  assert.match(output, /consumed_offer_obligated/);
  assert.match(output, /already_finalized/);
  const counts = output.trim().split('\n').slice(-3);
  assert.equal(counts[0], '1', 'one consumed allowance');
  assert.equal(counts[1], '1', 'one offer obligation');
  assert.equal(counts[2], '1', 'one completed inbound');

  const original = '00000000-0000-4000-8000-000000001201';
  const originalMember = '00000000-0000-4000-8000-000000001202';
  const originalSession = 'synthetic-original-episode';
  const originalSid = 'SMabcdefabcdefabcdefabcdefabcdefab';
  const originalReservation = { ...reservation(original, originalSession), base_idempotency_key: `reply:${originalSid}:v4`, logical_body: 'Elige pollo con verduras.', parts: ['Elige pollo con verduras.'] };
  run(`SET app.dietavity_commercial_episode_enabled='on';
    INSERT INTO public.messages(id,session_id,direction,body,provider,provider_message_sid,processing_order,processing_owner,processing_lease_until,metadata) VALUES
      ('${original}','${originalSession}','inbound','Estoy en un restaurante.','twilio','${originalSid}',1,'owner',now()+interval '1 hour',jsonb_build_object('turn_anchor_id','${original}','turn_position',1,'turn_member_count',2)),
      ('${originalMember}','${originalSession}','inbound','Mi correo es ejemplo@example.invalid','twilio','SMabcdefabcdefabcdefabcdefabcdefac',2,'owner',now()+interval '1 hour',jsonb_build_object('turn_anchor_id','${original}','turn_position',2,'turn_member_count',2,'attachments',jsonb_build_array(jsonb_build_object('content_type','image/jpeg')),'media_enrichment',jsonb_build_object('status','complete','kind','image','text','Menú con pollo y pescado.')));
    SELECT count(*) FROM public.reserve_conversation_v4_reply_with_commercial_candidate(${payload(originalReservation)});
    UPDATE public.messages SET delivery_status='accepted',provider_message_sid='SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',metadata=metadata||'{"provider_acceptance_evidence":"message_sid"}'::jsonb WHERE in_reply_to_id='${original}' AND direction='outbound';
    SELECT state FROM public.finalize_commercial_free_episode(${payload({ inbound_message_id: original, session_id: originalSession, processing_owner: 'owner' })});
    INSERT INTO public.messages(session_id,direction,body,processing_order,processing_outcome,processing_completed_at) SELECT '${originalSession}','inbound','Interacción posterior '||i,i+2,'completed',now() FROM generate_series(1,35) AS i;
    DO $$ DECLARE ctx jsonb; BEGIN
      ctx:=public.read_original_free_episode_context('${originalSession}');
      IF ctx IS NULL OR ctx->>'episode_inbound_id'<>'${original}' OR ctx->>'inbound_text' NOT LIKE '%restaurante%' OR ctx->>'inbound_text' NOT LIKE '%Menú con pollo y pescado%' OR ctx->>'inbound_text' LIKE '%ejemplo@example.invalid%' OR ctx->>'guidance_text'<>'Elige pollo con verduras.' OR ctx::text LIKE '%499 MXN%' OR ctx::text LIKE '%Interacción posterior%' THEN RAISE EXCEPTION 'original episode projection incorrect: %',ctx; END IF;
      UPDATE public.messages SET delivery_status='unknown' WHERE in_reply_to_id='${original}' AND message_kind='sales_ai';
      IF public.read_original_free_episode_context('${originalSession}') IS NOT NULL THEN RAISE EXCEPTION 'ambiguous guidance accepted'; END IF;
      UPDATE public.messages SET delivery_status='accepted',provider_message_sid=NULL,metadata=metadata-'provider_acceptance_evidence' WHERE in_reply_to_id='${original}' AND message_kind='sales_ai';
      IF public.read_original_free_episode_context('${originalSession}') IS NOT NULL THEN RAISE EXCEPTION 'missing acceptance evidence accepted'; END IF;
      UPDATE public.messages SET provider_message_sid='SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',metadata=metadata||jsonb_build_object('provider_acceptance_evidence','message_sid','part_count',2) WHERE in_reply_to_id='${original}' AND message_kind='sales_ai';
      IF public.read_original_free_episode_context('${originalSession}') IS NOT NULL THEN RAISE EXCEPTION 'incomplete multipart evidence accepted'; END IF;
      UPDATE public.messages SET metadata=jsonb_set(metadata,'{part_count}','1') WHERE in_reply_to_id='${original}' AND message_kind='sales_ai';
      UPDATE public.messages SET metadata=jsonb_set(metadata,'{media_enrichment,status}','"reserved"') WHERE id='${originalMember}';
      IF public.read_original_free_episode_context('${originalSession}') IS NOT NULL THEN RAISE EXCEPTION 'incomplete media evidence accepted'; END IF;
      UPDATE public.messages SET metadata=jsonb_set(metadata,'{media_enrichment,status}','"complete"') WHERE id='${originalMember}';
      UPDATE public.messages SET processing_completed_at=NULL WHERE id='${originalMember}';
      IF public.read_original_free_episode_context('${originalSession}') IS NOT NULL THEN RAISE EXCEPTION 'incomplete group accepted'; END IF;
      UPDATE public.messages SET processing_completed_at=now(),body=repeat('x',6001) WHERE id='${originalMember}';
      IF public.read_original_free_episode_context('${originalSession}') IS NOT NULL THEN RAISE EXCEPTION 'oversized context accepted'; END IF;
    END $$;`);

  const reservationChanges = [
    { name: 'paid entitlement expires', before: 'paid', after: 'expire', fallback: true },
    { name: 'paid entitlement activates', after: 'paid', fallback: true },
    { name: 'trial activates', after: 'trial', fallback: true },
    { name: 'trial expires', before: 'trial', after: 'expire', fallback: true },
    { name: 'feature enabled after lookup', beforeOff: true, after: 'enable', fallback: true },
    { name: 'feature disabled after lookup', after: 'disable', fallback: true },
    { name: 'allowance consumed after lookup', after: 'consume', fallback: true },
    { name: 'default-off ignores entitlement changes', beforeOff: true, after: 'paid', fallback: false },
  ];
  for (const [index, scenario] of reservationChanges.entries()) {
    const id = `00000000-0000-4000-8000-${String(index + 1001).padStart(12, '0')}`;
    const session = `synthetic-reservation-change-${index}`;
    const candidate = { ...reservation(id, session), logical_body: 'GUIDANCE_SENTINEL', parts: ['GUIDANCE_SENTINEL'], memory_updates: [{ kind: 'preference', action: 'add', value: 'synthetic preference' }] };
    const grant = kind => `INSERT INTO public.commercial_entitlements(session_id,kind,status,starts_at,ends_at,source_reference) VALUES('${session}','${kind}','active',now()-interval '3 days',now()+interval '1 day','reservation-change-${index}');`;
    const before = scenario.before === 'paid' ? grant('paid_90_day') : scenario.before === 'trial' ? grant('promised_trial') : '';
    const after = scenario.after === 'paid' ? grant('paid_90_day') : scenario.after === 'trial' ? grant('promised_trial') : scenario.after === 'expire' ? `UPDATE public.commercial_entitlements SET ends_at=now()-interval '1 day' WHERE session_id='${session}';` : scenario.after === 'enable' ? `PERFORM set_config('app.dietavity_commercial_episode_enabled','on',true);` : scenario.after === 'disable' ? `PERFORM set_config('app.dietavity_commercial_episode_enabled','off',true);` : `INSERT INTO public.conversation_commercial_access(session_id,free_episode_inbound_id,free_consumed_at) VALUES('${session}','${id}',now());`;
    run(`SET app.dietavity_commercial_episode_enabled='${scenario.beforeOff ? 'off' : 'on'}';
      INSERT INTO public.messages(id,session_id,direction,body,processing_order,processing_owner,processing_lease_until) VALUES('${id}','${session}','inbound','ayuda',1,'owner',now()+interval '1 hour');
      ${before}
      DO $$ DECLARE snapshot jsonb; input jsonb; BEGIN
        SELECT to_jsonb(s) INTO snapshot FROM public.read_conversation_commercial_episode('${session}',NULL) s;
        ${after}
        input:=jsonb_set(${payload(candidate)},'{commercial_access_snapshot}',snapshot);
        PERFORM * FROM public.reserve_conversation_v4_reply_with_commercial_candidate(input);
        IF (SELECT count(*) FROM public.messages m WHERE m.in_reply_to_id='${id}' AND m.direction='outbound')<>1 THEN RAISE EXCEPTION 'expected exactly one reserved reply'; END IF;
        IF NOT EXISTS(SELECT 1 FROM public.messages m WHERE m.in_reply_to_id='${id}' AND m.idempotency_key='reply:${id}:v4' AND m.delivery_status='pending' AND m.body ${scenario.fallback ? "LIKE 'Tu acceso cambió%'" : "= 'GUIDANCE_SENTINEL'"}) THEN RAISE EXCEPTION 'incorrect reserved response for ${scenario.name}'; END IF;
        ${scenario.fallback ? `IF EXISTS(SELECT 1 FROM public.messages m WHERE m.in_reply_to_id='${id}' AND (m.body LIKE '%GUIDANCE_SENTINEL%' OR m.assistant_response LIKE '%GUIDANCE_SENTINEL%')) OR EXISTS(SELECT 1 FROM public.messages m WHERE m.id='${id}' AND m.metadata ? 'commercial_candidate') OR EXISTS(SELECT 1 FROM public.conversation_durable_memory_updates u WHERE u.source_inbound_message_id='${id}') THEN RAISE EXCEPTION 'stale guidance or side effects persisted'; END IF;` : `IF NOT EXISTS(SELECT 1 FROM public.conversation_durable_memory_updates u WHERE u.source_inbound_message_id='${id}') THEN RAISE EXCEPTION 'default-off memory behavior changed'; END IF;`}
      END $$;`);
  }

  // The reservation statement starts while paid access is valid, then waits on
  // the session lock until it expires. Revalidation must use the time and data
  // after acquiring that lock, not the statement's earlier snapshot/time.
  const waitingId = '00000000-0000-4000-8000-000000001098';
  const waitingSession = 'synthetic-expiry-during-lock';
  const waitingInput = { ...reservation(waitingId, waitingSession), commercial_candidate: false,
    logical_body: 'EXPIRY_SENTINEL', parts: ['EXPIRY_SENTINEL'],
    commercial_access_snapshot: { ...reservation(waitingId, waitingSession).commercial_access_snapshot, paid_active: true } };
  run(`INSERT INTO public.messages(id,session_id,direction,body,processing_order,processing_owner,processing_lease_until) VALUES('${waitingId}','${waitingSession}','inbound','ayuda',1,'owner',now()+interval '1 hour');
    INSERT INTO public.commercial_entitlements(session_id,kind,status,starts_at,ends_at,source_reference) VALUES('${waitingSession}','paid_90_day','active',clock_timestamp()-interval '1 day',clock_timestamp()+interval '3 seconds','expiry-during-lock');`);
  const lockHolder = runAsync(`BEGIN; SELECT pg_advisory_xact_lock(hashtextextended('${waitingSession}',17)); SELECT pg_sleep(5); COMMIT;`);
  let reservationLockHeld = false;
  for (let attempt = 0; attempt < 25 && !reservationLockHeld; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 50));
    reservationLockHeld = run(`SELECT NOT pg_try_advisory_xact_lock(hashtextextended('${waitingSession}',17));`).trim() === 't';
  }
  assert.ok(reservationLockHeld, 'session lock must be held before the waiting reservation starts');
  assert.equal(run(`SELECT paid_active FROM public.read_conversation_commercial_episode('${waitingSession}',NULL);`).trim(), 't', 'paid entitlement must initially be active');
  const waitingReservation = runAsync(`SET app.dietavity_commercial_episode_enabled='on'; SELECT count(*) FROM public.reserve_conversation_v4_reply_with_commercial_candidate(${payload(waitingInput)});`);
  await Promise.all([lockHolder, waitingReservation]);
  assert.equal(run(`SELECT count(*) FROM public.messages m WHERE m.in_reply_to_id='${waitingId}' AND m.body LIKE 'Tu acceso cambió%' AND m.body NOT LIKE '%EXPIRY_SENTINEL%';`).trim(), '1', 'expiry during lock wait must not reserve stale food guidance');

  // Once a reply was reserved with valid authorization, later access changes
  // do not rewrite that canonical reply; recovery continues with its evidence.
  const reservedBeforeExpiry = '00000000-0000-4000-8000-000000001099';
  const reservedSession = 'synthetic-reserved-before-expiry';
  const reservedInput = { ...reservation(reservedBeforeExpiry, reservedSession), commercial_candidate: false };
  run(`SET app.dietavity_commercial_episode_enabled='on';
    INSERT INTO public.messages(id,session_id,direction,body,processing_order,processing_owner,processing_lease_until) VALUES('${reservedBeforeExpiry}','${reservedSession}','inbound','ayuda',1,'owner',now()+interval '1 hour');
    INSERT INTO public.commercial_entitlements(session_id,kind,status,starts_at,ends_at,source_reference) VALUES('${reservedSession}','paid_90_day','active',now()-interval '3 days',now()+interval '1 day','reserved-before-expiry');
    DO $$ DECLARE snapshot jsonb; input jsonb; BEGIN
      SELECT to_jsonb(s) INTO snapshot FROM public.read_conversation_commercial_episode('${reservedSession}',NULL) s;
      input:=jsonb_set(${payload(reservedInput)},'{commercial_access_snapshot}',snapshot);
      PERFORM * FROM public.reserve_conversation_v4_reply_with_commercial_candidate(input);
      UPDATE public.commercial_entitlements SET ends_at=now()-interval '1 day' WHERE session_id='${reservedSession}';
      PERFORM * FROM public.reserve_conversation_v4_reply_with_commercial_candidate(input);
      IF (SELECT count(*) FROM public.messages m WHERE m.in_reply_to_id='${reservedBeforeExpiry}' AND m.body='Respuesta sintética' AND m.delivery_status='pending')<>1 THEN RAISE EXCEPTION 'durable authorized reservation changed'; END IF;
    END $$;`);

  // A pending payment is deliberately a non-authoritative synthetic record:
  // only commercial_entitlements can grant access.
  run(`CREATE TABLE public.synthetic_test_payments(session_id text PRIMARY KEY, status text NOT NULL);`);
  const changes = [
    { name: 'disabled after reservation', exempt: true, disabled: true },
    { name: 'verified paid', exempt: true, entitlement: 'paid_90_day' },
    { name: 'promised trial', exempt: true, entitlement: 'promised_trial' },
    { name: 'expired entitlement', exempt: false, entitlement: 'paid_90_day', expired: true },
    { name: 'unverified payment', exempt: false, pending: true },
    { name: 'disabled unaccepted guidance', exempt: true, disabled: true, unaccepted: true },
    { name: 'paid unaccepted guidance', exempt: true, entitlement: 'paid_90_day', unaccepted: true },
  ];
  for (const [index, scenario] of changes.entries()) {
    const id = `00000000-0000-4000-8000-${String(index + 601).padStart(12, '0')}`;
    const member = `00000000-0000-4000-8000-${String(index + 701).padStart(12, '0')}`;
    const session = `synthetic-change-${index}`;
    const final = payload({ inbound_message_id: id, session_id: session, processing_owner: 'owner' });
    const result = run(`SET app.dietavity_commercial_episode_enabled='on';
      INSERT INTO public.messages(id,session_id,direction,body,processing_order,processing_owner,processing_lease_until,metadata) VALUES
        ('${id}','${session}','inbound','ayuda',1,'owner',now()+interval '1 hour','{}'),
        ('${member}','${session}','inbound','detalle',2,'owner',now()+interval '1 hour',jsonb_build_object('turn_anchor_id','${id}'));
      SELECT count(*) FROM public.reserve_conversation_v4_reply_with_commercial_candidate(${payload(reservation(id, session))});
      ${scenario.unaccepted ? '' : `UPDATE public.messages SET delivery_status='accepted',provider_message_sid='SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' WHERE in_reply_to_id='${id}' AND direction='outbound';`}
      ${scenario.entitlement ? `INSERT INTO public.commercial_entitlements(session_id,kind,status,starts_at,ends_at,source_reference) VALUES('${session}','${scenario.entitlement}','active',now()-interval '10 days',now() ${scenario.expired ? "- interval '1 day'" : "+ interval '1 day'"},'synthetic-${index}');` : ''}
      ${scenario.pending ? `INSERT INTO public.synthetic_test_payments VALUES('${session}','pending');` : ''}
      ${scenario.disabled ? "SET app.dietavity_commercial_episode_enabled='off';" : ''}
      DO $$ DECLARE result_state text; result_offer uuid; paid boolean; trial boolean; BEGIN
        SELECT paid_active,grandfathered_trial_active INTO paid,trial FROM public.read_conversation_commercial_episode('${session}',NULL);
        IF paid IS DISTINCT FROM ${scenario.entitlement === 'paid_90_day' && !scenario.expired ? 'true' : 'false'} THEN RAISE EXCEPTION 'unexpected paid access'; END IF;
        IF trial IS DISTINCT FROM ${scenario.entitlement === 'promised_trial' ? 'true' : 'false'} THEN RAISE EXCEPTION 'unexpected trial access'; END IF;
        SELECT state,offer_obligation_id INTO result_state,result_offer FROM public.finalize_commercial_free_episode(${final});
        IF result_state <> '${scenario.unaccepted ? 'guidance_not_accepted' : scenario.exempt ? 'completed_exempt' : 'consumed_offer_obligated'}' THEN RAISE EXCEPTION 'unexpected finalization state: %',result_state; END IF;
        IF (result_offer IS NOT NULL) IS DISTINCT FROM ${!scenario.exempt && !scenario.unaccepted ? 'true' : 'false'} THEN RAISE EXCEPTION 'unexpected offer id'; END IF;
        IF (SELECT count(*) FROM public.messages WHERE id IN ('${id}','${member}') AND processing_outcome='completed' AND processing_completed_at IS NOT NULL) <> ${scenario.unaccepted ? 0 : 2} THEN RAISE EXCEPTION 'inbound group completion incorrect'; END IF;
        IF (SELECT count(*) FROM public.conversation_commercial_access WHERE session_id='${session}' AND free_episode_inbound_id='${id}' AND free_consumed_at IS NOT NULL) <> ${scenario.exempt ? 0 : 1} THEN RAISE EXCEPTION 'allowance consumption incorrect'; END IF;
        IF (SELECT count(*) FROM public.messages WHERE in_reply_to_id='${id}' AND metadata->>'commercial_offer_obligation'='true') <> ${!scenario.exempt && !scenario.unaccepted ? 1 : 0} THEN RAISE EXCEPTION 'unexpected offer reservation count'; END IF;
        ${scenario.exempt && !scenario.unaccepted ? `SELECT state,offer_obligation_id INTO result_state,result_offer FROM public.finalize_commercial_free_episode(${final}); IF result_state <> 'completed_exempt' OR result_offer IS NOT NULL THEN RAISE EXCEPTION 'exempt replay changed'; END IF;` : ''}
      END $$;`);
    assert.match(result, /(?:^|\n)1(?:\n|$)/, `${scenario.name}: expected one reserved guidance part`);
  }

  const cases = [
    { name: 'multipart success', success: true },
    { name: 'missing multipart part', mutate: "DELETE FROM public.messages WHERE in_reply_to_id=anchor AND metadata->>'part_index'='2'" },
    { name: 'inconsistent counts', mutate: "UPDATE public.messages SET metadata=jsonb_set(metadata,'{part_count}','3') WHERE in_reply_to_id=anchor AND metadata->>'part_index'='2'" },
    { name: 'duplicate index', mutate: "UPDATE public.messages SET metadata=jsonb_set(metadata,'{part_index}','1') WHERE in_reply_to_id=anchor AND metadata->>'part_index'='2'" },
    { name: 'invalid index', mutate: "UPDATE public.messages SET metadata=jsonb_set(metadata,'{part_index}','0') WHERE in_reply_to_id=anchor AND metadata->>'part_index'='2'" },
    { name: 'missing acceptance evidence', mutate: "UPDATE public.messages SET provider_message_sid=NULL,metadata=metadata-'provider_acceptance_evidence' WHERE in_reply_to_id=anchor AND metadata->>'part_index'='2'" },
    { name: 'invalid idempotency key', mutate: "UPDATE public.messages SET idempotency_key=idempotency_key||':invalid' WHERE in_reply_to_id=anchor AND metadata->>'part_index'='2'" },
    { name: 'wrong owner', owner: 'wrong-owner', error: 'COMMERCIAL_FINALIZE_NOT_OWNED' },
    { name: 'expired lease', mutate: "UPDATE public.messages SET processing_lease_until=now()-interval '1 second' WHERE id=anchor", error: 'COMMERCIAL_FINALIZE_NOT_OWNED' },
    { name: 'partial inbound group', group: true, mutate: "UPDATE public.messages SET processing_owner='other' WHERE metadata->>'turn_anchor_id'=anchor::text", error: 'COMMERCIAL_FINALIZE_PARTIAL_COMPLETION' },
  ];
  for (const [index, scenario] of cases.entries()) {
    const id = `00000000-0000-4000-8000-${String(index + 100).padStart(12, '0')}`;
    const session = `synthetic-multipart-${index}`;
    const reserve = { ...reservation(id, session), logical_body: 'Parte uno\nParte dos', parts: ['Parte uno', 'Parte dos'] };
    const final = payload({ inbound_message_id: id, session_id: session, processing_owner: scenario.owner || 'owner' });
    const member = `00000000-0000-4000-8000-${String(index + 200).padStart(12, '0')}`;
    const result = run(`SET app.dietavity_commercial_episode_enabled='on';
      INSERT INTO public.messages(id,session_id,direction,body,provider,idempotency_key,delivery_status,processing_order,processing_owner,processing_lease_until) VALUES('${id}','${session}','inbound','ayuda','twilio','inbound:${id}','received',1,'owner',now()+interval '1 hour');
      ${scenario.group ? `INSERT INTO public.messages(id,session_id,direction,body,processing_order,processing_owner,processing_lease_until,metadata) VALUES('${member}','${session}','inbound','detalle',2,'owner',now()+interval '1 hour',jsonb_build_object('turn_anchor_id','${id}'));` : ''}
      SELECT count(*) FROM public.reserve_conversation_v4_reply_with_commercial_candidate(${payload(reserve)});
      UPDATE public.messages SET delivery_status='accepted',provider_message_sid='SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',metadata=metadata||'{"provider_acceptance_evidence":"message_sid"}'::jsonb WHERE in_reply_to_id='${id}' AND direction='outbound';
      DO $$ DECLARE anchor uuid := '${id}'; result_state text; BEGIN
        ${scenario.mutate ? `${scenario.mutate};` : ''}
        ${scenario.error ? `BEGIN PERFORM * FROM public.finalize_commercial_free_episode(${final}); RAISE EXCEPTION 'expected rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM <> '${scenario.error}' THEN RAISE; END IF; END;` : `SELECT state INTO result_state FROM public.finalize_commercial_free_episode(${final}); IF result_state <> '${scenario.success ? 'consumed_offer_obligated' : 'guidance_not_accepted'}' THEN RAISE EXCEPTION 'unexpected state: %',result_state; END IF;`}
        ${scenario.success ? `IF NOT EXISTS (SELECT 1 FROM public.conversation_commercial_access WHERE session_id='${session}' AND free_episode_inbound_id=anchor) OR (SELECT count(*) FROM public.messages WHERE in_reply_to_id=anchor AND metadata->>'commercial_offer_obligation'='true')<>1 OR NOT EXISTS (SELECT 1 FROM public.messages WHERE id=anchor AND processing_outcome='completed') THEN RAISE EXCEPTION 'multipart success state missing'; END IF;` : `IF EXISTS (SELECT 1 FROM public.conversation_commercial_access WHERE session_id='${session}' AND free_consumed_at IS NOT NULL) THEN RAISE EXCEPTION 'allowance consumed after rejection'; END IF; IF EXISTS (SELECT 1 FROM public.messages WHERE in_reply_to_id=anchor AND metadata->>'commercial_offer_obligation'='true') THEN RAISE EXCEPTION 'offer created after rejection'; END IF; IF EXISTS (SELECT 1 FROM public.messages WHERE direction='inbound' AND (id=anchor OR metadata->>'turn_anchor_id'=anchor::text) AND processing_completed_at IS NOT NULL) THEN RAISE EXCEPTION 'inbound completed after rejection'; END IF;`}
      END $$;`);
    assert.match(result, /(?:^|\n)2(?:\n|$)/, `${scenario.name}: expected two reserved parts`);
  }

  const replay = '00000000-0000-4000-8000-000000000301';
  run(`SET app.dietavity_commercial_episode_enabled='on';
    INSERT INTO public.messages(id,session_id,direction,body,processing_order,processing_owner,processing_lease_until) VALUES('${replay}','synthetic-enabled','inbound','nueva decisión',2,'owner',now()+interval '1 hour');
    SELECT count(*) FROM public.reserve_conversation_v4_reply_with_commercial_candidate(${payload(reservation(replay, 'synthetic-enabled'))});
    UPDATE public.messages SET delivery_status='accepted',provider_message_sid='SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' WHERE in_reply_to_id='${replay}';
    DO $$ BEGIN
      BEGIN PERFORM * FROM public.finalize_commercial_free_episode(${payload({ inbound_message_id: replay, session_id: 'synthetic-enabled', processing_owner: 'owner' })}); RAISE EXCEPTION 'expected rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'COMMERCIAL_FINALIZE_EPISODE_MISMATCH' THEN RAISE; END IF; END;
      IF EXISTS (SELECT 1 FROM public.conversation_commercial_access WHERE free_episode_inbound_id='${replay}' OR (session_id='synthetic-enabled' AND free_episode_inbound_id IS DISTINCT FROM '${first}'::uuid)) THEN RAISE EXCEPTION 'replay consumed allowance'; END IF;
      IF EXISTS (SELECT 1 FROM public.messages WHERE in_reply_to_id='${replay}' AND metadata->>'commercial_offer_obligation'='true') OR (SELECT count(*) FROM public.messages WHERE session_id='synthetic-enabled' AND metadata->>'commercial_offer_obligation'='true')<>1 THEN RAISE EXCEPTION 'replay created offer'; END IF;
      IF EXISTS (SELECT 1 FROM public.messages WHERE id='${replay}' AND processing_completed_at IS NOT NULL) THEN RAISE EXCEPTION 'replay completed inbound'; END IF;
    END $$;`);

  const concurrent = '00000000-0000-4000-8000-000000000401';
  const concurrentSession = 'synthetic-concurrent';
  const concurrentFinal = payload({ inbound_message_id: concurrent, session_id: concurrentSession, processing_owner: 'owner' });
  run(`SET app.dietavity_commercial_episode_enabled='on';
    INSERT INTO public.messages(id,session_id,direction,body,processing_order,processing_owner,processing_lease_until) VALUES('${concurrent}','${concurrentSession}','inbound','ayuda',1,'owner',now()+interval '1 hour');
    SELECT count(*) FROM public.reserve_conversation_v4_reply_with_commercial_candidate(${payload(reservation(concurrent, concurrentSession))});
    UPDATE public.messages SET delivery_status='accepted',provider_message_sid='SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' WHERE in_reply_to_id='${concurrent}';`);
  // Hold the same session advisory lock used by the finalizer on connection A.
  // Confirm it is held from another connection before starting B, ensuring B
  // overlaps A and must wait for A's transaction to commit.
  const connectionA = runAsync(`BEGIN; SET LOCAL app.dietavity_commercial_episode_enabled='on'; SELECT pg_advisory_xact_lock(hashtextextended('${concurrentSession}',17)); SELECT pg_sleep(3); SELECT state FROM public.finalize_commercial_free_episode(${concurrentFinal}); COMMIT;`);
  let locked = false;
  for (let attempt = 0; attempt < 25 && !locked; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 50));
    locked = run(`SELECT NOT pg_try_advisory_xact_lock(hashtextextended('${concurrentSession}',17));`).trim() === 't';
  }
  assert.ok(locked, 'first connection must hold the session lock before starting its competitor');
  const connectionB = runAsync(`SET app.dietavity_commercial_episode_enabled='on'; SELECT state FROM public.finalize_commercial_free_episode(${concurrentFinal});`);
  const [resultA, resultB] = await Promise.all([connectionA, connectionB]);
  assert.match(resultA, /consumed_offer_obligated/);
  assert.match(resultB, /already_finalized/);
  const concurrentCounts = run(`SELECT count(*) FROM public.conversation_commercial_access WHERE session_id='${concurrentSession}' AND free_episode_inbound_id='${concurrent}' AND free_consumed_at IS NOT NULL;
    SELECT count(*) FROM public.messages WHERE in_reply_to_id='${concurrent}' AND metadata->>'commercial_offer_obligation'='true';
    SELECT count(*) FROM public.messages WHERE id='${concurrent}' AND processing_outcome='completed' AND processing_completed_at IS NOT NULL;`).trim().split('\n');
  assert.deepEqual(concurrentCounts, ['1', '1', '1'], 'concurrent finalization must persist exactly one of each outcome');

  const staleClaim = session => CLAIM_NEXT_INBOUND_SQL.replace('$1::jsonb', payload({ session_id: session, processing_owner: 'recovery-owner' })).trim().replace(/;$/, '');
  for (const [index, commercial] of [true, false].entries()) {
    const id = `00000000-0000-4000-8000-${String(501 + index).padStart(12, '0')}`;
    const session = commercial ? 'synthetic-stale-commercial' : 'synthetic-stale-ordinary';
    const input = { ...reservation(id, session), commercial_candidate: commercial };
    const claim = staleClaim(session);
    const reconcile = payload({ inbound_message_id: id, session_id: session, processing_owner: 'recovery-owner' });
    const recoveryOutput = run(`SET app.dietavity_commercial_episode_enabled='on';
      INSERT INTO public.messages(id,session_id,direction,body,timestamp,processing_order,processing_owner,processing_lease_until) VALUES('${id}','${session}','inbound','ayuda',now()-interval '1 minute',1,'owner',now()+interval '1 hour');
      SELECT count(*) FROM public.reserve_conversation_v4_reply_with_commercial_candidate(${payload(input)});
      UPDATE public.messages SET delivery_status='accepted',provider_message_sid='SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',metadata=metadata||'{"provider_acceptance_evidence":"message_sid"}'::jsonb WHERE in_reply_to_id='${id}' AND direction='outbound';
      UPDATE public.messages SET processing_lease_until=now()-interval '1 second' WHERE id='${id}';
      ${claim}
      \\gset stale_
      SELECT 'stale_claim:' || :'stale_claim_state';
      DO $$ BEGIN
        ${commercial ? `IF EXISTS (SELECT 1 FROM public.messages WHERE id='${id}' AND processing_completed_at IS NOT NULL) THEN RAISE EXCEPTION 'commercial stale candidate bypassed reconciliation'; END IF;` : `IF NOT EXISTS (SELECT 1 FROM public.messages WHERE id='${id}' AND processing_completed_at IS NOT NULL AND processing_outcome='reconciliation') THEN RAISE EXCEPTION 'ordinary stale shortcut changed'; END IF;`}
      END $$;
      ${commercial ? `SELECT reconciliation_state FROM public.claim_v4_outbound_reconciliation(${reconcile});
        DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM public.messages WHERE id='${id}' AND processing_owner='recovery-owner' AND processing_lease_until>now() AND processing_completed_at IS NULL) THEN RAISE EXCEPTION 'recovery ownership missing'; END IF; END $$;
        SELECT state FROM public.finalize_commercial_free_episode(${reconcile});` : ''}
      SELECT count(*) FROM public.messages WHERE in_reply_to_id='${id}' AND message_kind='sales_ai';
      SELECT count(*) FROM public.conversation_commercial_access WHERE session_id='${session}' AND free_episode_inbound_id='${id}' AND free_consumed_at IS NOT NULL;
      SELECT count(*) FROM public.messages WHERE in_reply_to_id='${id}' AND metadata->>'commercial_offer_obligation'='true';`);
    if (commercial) {
      assert.match(recoveryOutput, /(?:^|\n)stale_claim:reconciliation(?:\n|$)/);
      assert.match(recoveryOutput, /(?:^|\n)accepted(?:\n|$)/);
      assert.match(recoveryOutput, /(?:^|\n)consumed_offer_obligated(?:\n|$)/);
    }
    assert.deepEqual(recoveryOutput.trim().split('\n').slice(-3), commercial ? ['1', '1', '1'] : ['1', '0', '0'], `${session}: guidance and commercial side effects`);
  }

  function prepareOffer(index) {
    const id = `00000000-0000-4000-8000-${String(801 + index).padStart(12, '0')}`;
    const session = `synthetic-offer-${index}`;
    run(`SET app.dietavity_commercial_episode_enabled='on';
      INSERT INTO public.messages(id,session_id,direction,body,processing_order,processing_owner,processing_lease_until) VALUES('${id}','${session}','inbound','ayuda',1,'owner',now()+interval '1 hour');
      SELECT count(*) FROM public.reserve_conversation_v4_reply_with_commercial_candidate(${payload(reservation(id, session))});
      UPDATE public.messages SET delivery_status='accepted',provider_message_sid='SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' WHERE in_reply_to_id='${id}';
      SELECT state FROM public.finalize_commercial_free_episode(${payload({ inbound_message_id: id, session_id: session, processing_owner: 'owner' })});`);
    return { id, session };
  }
  const offerPayload = offerIdSql => `jsonb_build_object('outbound_id',${offerIdSql}::text,'processing_owner','offer-worker')`;
  const resultPayload = (offerSql, tokenSql, extra = "'{}'::jsonb") => `jsonb_build_object('outbound_id',${offerSql}::text,'dispatch_token',${tokenSql}) || ${extra}`;
  const acceptedOffer = prepareOffer(0);
  run(`SET app.dietavity_commercial_episode_enabled='on'; DO $$ DECLARE offer_id uuid; first_claim record; second_claim record; result record; BEGIN
    SELECT a.initial_offer_outbound_id INTO offer_id FROM public.conversation_commercial_access a WHERE a.session_id='${acceptedOffer.session}';
    IF NOT EXISTS (SELECT 1 FROM public.find_commercial_offer_recovery() f WHERE f.outbound_id=offer_id) THEN RAISE EXCEPTION 'undispatched offer not discovered'; END IF;
    SELECT * INTO first_claim FROM public.claim_commercial_offer_dispatch(${offerPayload('offer_id')});
    IF first_claim.dispatch_state <> 'dispatch' OR first_claim.dispatch_token IS NULL THEN RAISE EXCEPTION 'initial claim missing'; END IF;
    IF EXISTS (SELECT 1 FROM public.find_commercial_offer_recovery() f WHERE f.outbound_id=offer_id) THEN RAISE EXCEPTION 'live claim discovered'; END IF;
    SELECT * INTO second_claim FROM public.claim_commercial_offer_dispatch(${offerPayload('offer_id')});
    IF second_claim.dispatch_state <> 'busy' OR second_claim.dispatch_token IS NOT NULL THEN RAISE EXCEPTION 'second claim not busy'; END IF;
    SELECT * INTO result FROM public.persist_commercial_offer_result(${resultPayload('offer_id', 'first_claim.dispatch_token', `jsonb_build_object('provider_message_sid','SMbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb')`)});
    IF result.result_state <> 'accepted' THEN RAISE EXCEPTION 'acceptance missing'; END IF;
    SELECT * INTO result FROM public.persist_commercial_offer_result(${resultPayload('offer_id', 'first_claim.dispatch_token', `jsonb_build_object('error_code','21617')`)});
    IF result.result_state <> 'accepted' THEN RAISE EXCEPTION 'duplicate changed acceptance'; END IF;
    BEGIN PERFORM * FROM public.persist_commercial_offer_result(${resultPayload('offer_id', "'00000000-0000-4000-8000-000000000099'", `jsonb_build_object('error_code','21617')`)}); RAISE EXCEPTION 'stale token accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'COMMERCIAL_OFFER_STALE_TOKEN' THEN RAISE; END IF; END;
    IF NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.id=offer_id AND m.delivery_status='accepted' AND m.provider_message_sid='SMbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' AND m.metadata->>'provider_acceptance_evidence'='message_sid') THEN RAISE EXCEPTION 'acceptance overwritten'; END IF;
    IF EXISTS (SELECT 1 FROM public.find_commercial_offer_recovery() f WHERE f.outbound_id=offer_id) THEN RAISE EXCEPTION 'accepted offer discovered'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.id='${acceptedOffer.id}' AND m.processing_outcome='completed' AND m.processing_completed_at IS NOT NULL) THEN RAISE EXCEPTION 'inbound reopened'; END IF;
  END $$;`);

  const rejectedOffer = prepareOffer(1);
  run(`SET app.dietavity_commercial_episode_enabled='on'; DO $$ DECLARE offer_id uuid; first_claim record; retry_claim record; result record; BEGIN
    SELECT a.initial_offer_outbound_id INTO offer_id FROM public.conversation_commercial_access a WHERE a.session_id='${rejectedOffer.session}';
    SELECT * INTO first_claim FROM public.claim_commercial_offer_dispatch(${offerPayload('offer_id')});
    SELECT * INTO result FROM public.persist_commercial_offer_result(${resultPayload('offer_id', 'first_claim.dispatch_token', `jsonb_build_object('error_code','21617','status_code','400')`)});
    IF result.result_state <> 'failed' OR NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.id=offer_id AND m.metadata->>'provider_error_code'='21617' AND m.metadata->>'provider_acceptance_evidence'='definitive_failure') THEN RAISE EXCEPTION 'definitive rejection missing'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.find_commercial_offer_recovery() f WHERE f.outbound_id=offer_id) THEN RAISE EXCEPTION 'eligible 21617 retry not discovered'; END IF;
    SELECT * INTO retry_claim FROM public.claim_commercial_offer_dispatch(${offerPayload('offer_id')});
    IF retry_claim.dispatch_state <> 'dispatch' OR retry_claim.dispatch_token=first_claim.dispatch_token THEN RAISE EXCEPTION 'retry not independently guarded'; END IF;
    BEGIN PERFORM * FROM public.persist_commercial_offer_result(${resultPayload('offer_id', 'first_claim.dispatch_token')}); RAISE EXCEPTION 'old token accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'COMMERCIAL_OFFER_STALE_TOKEN' THEN RAISE; END IF; END;
    SELECT * INTO result FROM public.persist_commercial_offer_result(${resultPayload('offer_id', 'retry_claim.dispatch_token', `jsonb_build_object('error_code','21617','status_code','400')`)});
    SELECT * INTO retry_claim FROM public.claim_commercial_offer_dispatch(${offerPayload('offer_id')});
    IF retry_claim.dispatch_state='dispatch' THEN RAISE EXCEPTION 'second redispatch allowed'; END IF;
    IF EXISTS (SELECT 1 FROM public.find_commercial_offer_recovery() f WHERE f.outbound_id=offer_id) THEN RAISE EXCEPTION 'exhausted retry discovered'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.id='${rejectedOffer.id}' AND m.processing_outcome='completed') THEN RAISE EXCEPTION 'inbound reopened'; END IF;
  END $$;`);

  const ambiguousOffer = prepareOffer(2);
  run(`SET app.dietavity_commercial_episode_enabled='on'; DO $$ DECLARE offer_id uuid; claim record; result record; BEGIN
    SELECT a.initial_offer_outbound_id INTO offer_id FROM public.conversation_commercial_access a WHERE a.session_id='${ambiguousOffer.session}';
    SELECT * INTO claim FROM public.claim_commercial_offer_dispatch(${offerPayload('offer_id')});
    SELECT * INTO result FROM public.persist_commercial_offer_result(${resultPayload('offer_id', 'claim.dispatch_token', `jsonb_build_object('status_code','503')`)});
    IF result.result_state <> 'reconciliation_required' THEN RAISE EXCEPTION 'ambiguous result not escalated'; END IF;
    SELECT * INTO claim FROM public.claim_commercial_offer_dispatch(${offerPayload('offer_id')});
    IF claim.dispatch_state='dispatch' OR NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.id=offer_id AND m.delivery_status='unknown' AND m.metadata->>'provider_acceptance_evidence'='reconciliation_required') THEN RAISE EXCEPTION 'ambiguous result resent'; END IF;
    IF EXISTS (SELECT 1 FROM public.find_commercial_offer_recovery() f WHERE f.outbound_id=offer_id) THEN RAISE EXCEPTION 'ambiguous result discovered for automatic recovery'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.id='${ambiguousOffer.id}' AND m.processing_outcome='completed') THEN RAISE EXCEPTION 'inbound reopened'; END IF;
  END $$;`);

  const otherRejection = prepareOffer(3);
  run(`SET app.dietavity_commercial_episode_enabled='on'; DO $$ DECLARE offer_id uuid; claim record; result record; BEGIN
    SELECT a.initial_offer_outbound_id INTO offer_id FROM public.conversation_commercial_access a WHERE a.session_id='${otherRejection.session}';
    SELECT * INTO claim FROM public.claim_commercial_offer_dispatch(${offerPayload('offer_id')});
    SELECT * INTO result FROM public.persist_commercial_offer_result(${resultPayload('offer_id', 'claim.dispatch_token', `jsonb_build_object('error_code','21610','status_code','400')`)});
    IF result.result_state <> 'failed' THEN RAISE EXCEPTION 'definitive failure missing'; END IF;
    IF EXISTS (SELECT 1 FROM public.find_commercial_offer_recovery() f WHERE f.outbound_id=offer_id) THEN RAISE EXCEPTION 'non-21617 failure discovered'; END IF;
    SELECT * INTO claim FROM public.claim_commercial_offer_dispatch(${offerPayload('offer_id')});
    IF claim.dispatch_state='dispatch' OR NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.id=offer_id AND m.metadata->>'provider_error_code'='21610') THEN RAISE EXCEPTION 'non-21617 failure retried'; END IF;
  END $$;`);

  const abandonedOffer = prepareOffer(4);
  run(`SET app.dietavity_commercial_episode_enabled='on'; DO $$ DECLARE offer_id uuid; claim record; original_token text; result record; BEGIN
    SELECT a.initial_offer_outbound_id INTO offer_id FROM public.conversation_commercial_access a WHERE a.session_id='${abandonedOffer.session}';
    SELECT * INTO claim FROM public.claim_commercial_offer_dispatch(${offerPayload('offer_id')});
    original_token:=claim.dispatch_token;
    UPDATE public.messages m SET metadata=jsonb_set(m.metadata,'{commercial_offer_claimed_at}',to_jsonb((now()-interval '16 minutes')::text)) WHERE m.id=offer_id;
    IF NOT EXISTS (SELECT 1 FROM public.find_commercial_offer_recovery() f WHERE f.outbound_id=offer_id) THEN RAISE EXCEPTION 'abandoned claim not discovered'; END IF;
    SELECT * INTO claim FROM public.claim_commercial_offer_dispatch(${offerPayload('offer_id')});
    IF claim.dispatch_state <> 'reconciliation_required' OR claim.dispatch_token IS NOT NULL THEN RAISE EXCEPTION 'abandoned claim retried'; END IF;
    IF EXISTS (SELECT 1 FROM public.find_commercial_offer_recovery() f WHERE f.outbound_id=offer_id) THEN RAISE EXCEPTION 'escalated claim rediscovered'; END IF;
    SELECT * INTO result FROM public.persist_commercial_offer_result(${resultPayload('offer_id', 'original_token', `jsonb_build_object('provider_message_sid','SMcccccccccccccccccccccccccccccccc')`)});
    IF result.result_state <> 'accepted' THEN RAISE EXCEPTION 'late current-token evidence lost'; END IF;
  END $$;`);

  for (const [index, reason] of ['disabled','paid','trial','optout','newer'].entries()) {
    const item = prepareOffer(10 + index);
    run(`SET app.dietavity_commercial_episode_enabled='on';
      ${reason === 'disabled' ? "SET app.dietavity_commercial_episode_enabled='off';" : ''}
      ${reason === 'paid' || reason === 'trial' ? `INSERT INTO public.commercial_entitlements(session_id,kind,status,starts_at,ends_at,source_reference) VALUES('${item.session}','${reason === 'paid' ? 'paid_90_day' : 'promised_trial'}','active',now()-interval '1 hour',now()+interval '1 day','offer-auth-${index}');` : ''}
      ${reason === 'optout' ? `INSERT INTO public.whatsapp_proactive_suppressions(whatsapp_identity,source_inbound_message_id) VALUES('${item.session}','${item.id}');` : ''}
      ${reason === 'newer' ? `INSERT INTO public.messages(session_id,direction,processing_order) VALUES('${item.session}','inbound',2);` : ''}
      DO $$ DECLARE offer_id uuid; claim record; BEGIN
        SELECT a.initial_offer_outbound_id INTO offer_id FROM public.conversation_commercial_access a WHERE a.session_id='${item.session}';
        SELECT * INTO claim FROM public.claim_commercial_offer_dispatch(${offerPayload('offer_id')});
        IF claim.dispatch_state <> 'suppressed' OR claim.dispatch_token IS NOT NULL THEN RAISE EXCEPTION 'changed authorization dispatched'; END IF;
        IF EXISTS (SELECT 1 FROM public.find_commercial_offer_recovery() f WHERE f.outbound_id=offer_id) THEN RAISE EXCEPTION 'suppressed offer discovered'; END IF;
        IF NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.id='${item.id}' AND m.processing_outcome='completed' AND m.processing_completed_at IS NOT NULL) THEN RAISE EXCEPTION 'suppression reopened inbound'; END IF;
      END $$;`);
  }

  for (const [index, newerBeforeFinalization] of [false, true].entries()) {
    const anchor = `00000000-0000-4000-8000-${String(911 + index).padStart(12, '0')}`;
    const member = `00000000-0000-4000-8000-${String(921 + index).padStart(12, '0')}`;
    const session = `synthetic-group-offer-${index}`;
    const final = payload({ inbound_message_id: anchor, session_id: session, processing_owner: 'owner' });
    const independent = `INSERT INTO public.messages(session_id,direction,body,processing_order) VALUES('${session}','inbound','decisión independiente',3);`;
    run(`SET app.dietavity_commercial_episode_enabled='on';
      INSERT INTO public.messages(id,session_id,direction,body,processing_order,processing_owner,processing_lease_until,metadata) VALUES
        ('${anchor}','${session}','inbound','necesito ayuda',1,'owner',now()+interval '1 hour',jsonb_build_object('turn_anchor_id','${anchor}')),
        ('${member}','${session}','inbound','con esta comida',2,'owner',now()+interval '1 hour',jsonb_build_object('turn_anchor_id','${anchor}'));
      SELECT count(*) FROM public.reserve_conversation_v4_reply_with_commercial_candidate(${payload(reservation(anchor, session))});
      UPDATE public.messages SET delivery_status='accepted',provider_message_sid='SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' WHERE in_reply_to_id='${anchor}' AND direction='outbound';
      ${newerBeforeFinalization ? independent : ''}
      DO $$ DECLARE result record; claim record; BEGIN
        SELECT * INTO result FROM public.finalize_commercial_free_episode(${final});
        IF result.state <> '${newerBeforeFinalization ? 'consumed_offer_deferred' : 'consumed_offer_obligated'}' THEN RAISE EXCEPTION 'group offer finalization incorrect: %',result.state; END IF;
        IF (SELECT count(*) FROM public.messages m WHERE m.id IN ('${anchor}','${member}') AND m.processing_outcome='completed')<>2 THEN RAISE EXCEPTION 'group not completed'; END IF;
        ${newerBeforeFinalization ? `IF result.offer_obligation_id IS NOT NULL OR EXISTS(SELECT 1 FROM public.messages m WHERE m.in_reply_to_id='${anchor}' AND m.metadata->>'commercial_offer_obligation'='true') THEN RAISE EXCEPTION 'independent turn failed to defer offer'; END IF;` : `IF result.offer_obligation_id IS NULL THEN RAISE EXCEPTION 'same-turn member suppressed offer'; END IF; SELECT * INTO claim FROM public.claim_commercial_offer_dispatch(${offerPayload('result.offer_obligation_id')}); IF claim.dispatch_state <> 'dispatch' THEN RAISE EXCEPTION 'same-turn member suppressed dispatch'; END IF;`}
      END $$;`);
  }
  // A genuinely newer independent inbound after obligation creation still
  // suppresses the claim; the earlier authorization-change matrix exercises it.

  const concurrentOffer = prepareOffer(20);
  const offerId = run(`SELECT a.initial_offer_outbound_id FROM public.conversation_commercial_access a WHERE a.session_id='${concurrentOffer.session}';`).trim();
  const claimPayload = payload({ outbound_id: offerId, processing_owner: 'offer-worker' });
  const claimA = runAsync(`BEGIN; SET LOCAL app.dietavity_commercial_episode_enabled='on'; SELECT dispatch_state FROM public.claim_commercial_offer_dispatch(${claimPayload}); SELECT pg_sleep(3); COMMIT;`);
  let offerLocked = false;
  for (let attempt = 0; attempt < 25 && !offerLocked; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 50));
    offerLocked = run(`SELECT NOT pg_try_advisory_xact_lock(hashtextextended('${concurrentOffer.session}',17));`).trim() === 't';
  }
  assert.ok(offerLocked, 'first offer claim must hold the session lock');
  const claimB = runAsync(`SET app.dietavity_commercial_episode_enabled='on'; SELECT dispatch_state FROM public.claim_commercial_offer_dispatch(${claimPayload});`);
  const [firstClaim, competingClaim] = await Promise.all([claimA, claimB]);
  assert.match(firstClaim, /(?:^|\n)dispatch(?:\n|$)/);
  assert.match(competingClaim, /(?:^|\n)busy(?:\n|$)/);
});
