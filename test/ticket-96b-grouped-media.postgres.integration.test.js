'use strict';

// Explicitly disposable loopback coverage:
// LOCAL_SUPABASE_DB_URL=postgresql://... node --test test/ticket-96b-grouped-media.postgres.integration.test.js
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { Client } = require('pg');
const { createDisposableDatabase, local } = require('../test-support/disposable-postgres-database');
const ordering = require('../lib/session-ordering');

const baseUrl = process.env.LOCAL_SUPABASE_DB_URL;
let url = baseUrl;
const psql = process.env.PSQL_BIN || '/opt/homebrew/opt/libpq/bin/psql';
const root = path.join(__dirname, '..');
const p1 = path.join(root, 'database/migrations/20261206_ticket_96b_public_image_admission.sql');
const v4 = path.join(root, 'database/migrations/20261024_v4_authority_and_durable_memory.sql');
const closure = path.join(root, 'database/migrations/20261202_ticket_98b_context_aware_closure.sql');
const ticket98h = path.join(root, 'database/migrations/20261206_ticket_98h_mixed_media_proactive_eligibility.sql');
const workflow = JSON.parse(fs.readFileSync(path.join(root,
  'n8n/Dietavity Sales Engine (Ticket 10).json'), 'utf8'));
const contextSql = workflow.nodes.find(node => node.name === 'Get V4 Conversation Context').parameters.query;
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const sid = n => `SM${String(n).padStart(32, 'a')}`;

function sql(value) {
  return `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;
}

function run(sqlText) {
  const result = spawnSync(psql, [url, '-X', '-v', 'ON_ERROR_STOP=1'], { input: sqlText, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
}

function setup() {
  run(`
    CREATE EXTENSION IF NOT EXISTS pgcrypto;
    DROP TABLE IF EXISTS public.conversation_proactive_eligibility_failures CASCADE;
    DROP TABLE IF EXISTS public.conversation_proactive_eligibility CASCADE;
    DROP TABLE IF EXISTS public.whatsapp_proactive_suppressions CASCADE;
    DROP FUNCTION IF EXISTS public.reserve_conversation_v4_reply_with_proactive_eligibility(jsonb) CASCADE;
    DROP FUNCTION IF EXISTS public.reserve_conversation_v4_reply_with_memory(jsonb) CASCADE;
    DROP FUNCTION IF EXISTS public.read_conversation_durable_memory(text,uuid) CASCADE;
    DROP FUNCTION IF EXISTS public.link_conversation_durable_memory(text,uuid) CASCADE;
    DROP TABLE IF EXISTS public.conversation_durable_memory_updates CASCADE;
    DROP TABLE IF EXISTS public.conversation_durable_memory CASCADE;
    DROP TABLE IF EXISTS public.onboarding_sessions CASCADE;
    DROP TABLE IF EXISTS public.messages CASCADE;
    DROP TABLE IF EXISTS public.users CASCADE;
    CREATE TABLE public.users (id uuid PRIMARY KEY);
    CREATE TABLE public.onboarding_sessions (
      session_id text PRIMARY KEY, last_question_type text, last_question_at timestamptz,
      commercial_context_expires_at timestamptz, checkout_authorization_type text,
      checkout_authorized_at timestamptz, updated_at timestamptz
    );
    CREATE TABLE public.messages (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES public.users(id),
      direction text NOT NULL, user_message text, timestamp timestamptz NOT NULL DEFAULT now(),
      audio_url text, transcript text, intent text, assistant_response text, session_id text NOT NULL, body text, message_kind text,
      provider text, provider_message_sid text, idempotency_key text, in_reply_to_id uuid REFERENCES public.messages(id),
      delivery_status text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb, processing_order bigint,
      processing_owner text, processing_lease_until timestamptz, processing_completed_at timestamptz,
      processing_outcome text
    );
    CREATE UNIQUE INDEX messages_idempotency_key_uidx ON public.messages(idempotency_key) WHERE idempotency_key IS NOT NULL;
    CREATE TABLE public.whatsapp_proactive_suppressions (whatsapp_identity text PRIMARY KEY, source_inbound_message_id uuid);
    CREATE OR REPLACE FUNCTION public.suppress_whatsapp_proactive_followups(p_identity text,p_inbound uuid)
    RETURNS void LANGUAGE plpgsql AS $$ BEGIN
      INSERT INTO public.whatsapp_proactive_suppressions VALUES(p_identity,p_inbound) ON CONFLICT DO NOTHING;
    END $$;
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
    END $$;
    \\i ${v4}
    \\i ${closure}
    \\i ${ticket98h}
    \\i ${p1}
  `);
}

async function withDb(callback) {
  const db = new Client({ connectionString: url });
  await db.connect();
  try { await callback(db); } finally { await db.end(); }
}

function attachment(n) {
  return { account_sid: `AC${'a'.repeat(32)}`, provider_message_sid: sid(n), ordinal: 0 };
}

async function seed(db, { session, first, second = null, firstMedia = false, secondMedia = false }) {
  const members = [first, second].filter(Boolean);
  for (let index = 0; index < members.length; index += 1) {
    const item = members[index];
    const media = index === 0 ? firstMedia : secondMedia;
    const metadata = media ? { num_media: 1, attachments: [attachment(item.n)] } : { num_media: 0, attachments: [] };
    await db.query(`INSERT INTO public.messages
      (id,session_id,direction,body,provider,provider_message_sid,delivery_status,metadata,processing_order,timestamp)
      VALUES($1,$2,'inbound',$3,'twilio',$4,'received',$5,$6,now()-interval '35 seconds'+($7 * interval '5 seconds'))`,
    [id(item.n), session, item.body, sid(item.n), metadata, index + 1, index + 1]);
  }
}

async function claim(db, session, owner = 'owner-p2b') {
  const result = await db.query(ordering.CLAIM_NEXT_INBOUND_SQL, [JSON.stringify({ session_id: session, processing_owner: owner })]);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].claim_state, 'acquired');
  return result.rows[0];
}

async function admit(db, messageId, session, owner, descriptor) {
  return (await db.query('SELECT public.admit_media_image_enrichment($1::jsonb) AS value', [JSON.stringify({
    inbound_message_id: messageId, sender: session, processing_owner: owner, attachment: descriptor,
  })])).rows[0].value;
}

async function persist(db, messageId, owner, text = 'Ensalada con verduras') {
  return (await db.query('SELECT public.persist_media_enrichment($1::jsonb) AS value', [JSON.stringify({
    inbound_message_id: messageId, processing_owner: owner, enrichment: { kind: 'image', text },
  })])).rows[0].value;
}

function reservation(anchor, session, owner) {
  return {
    in_reply_to_id: anchor, session_id: session, processing_owner: owner,
    base_idempotency_key: `reply:${anchor}:v4`, logical_body: 'Respuesta segura',
    message_kind: 'sales_ai', parts: ['Respuesta segura'], memory_updates: [], proactive_outcome: 'open',
  };
}

test('P2B grouped image turns preserve media member ownership, V4 context, and anchor-only replies',
  { skip: !baseUrl ? 'LOCAL_SUPABASE_DB_URL is required' : false }, async () => {
    assert.equal(local(baseUrl), true, 'refuses non-loopback database URL');
    const database = await createDisposableDatabase(baseUrl, 'grouped_media'); url = database.url;
    try {
    setup();
    await withDb(async db => {
      const owner = 'owner-p2b';

      // Text followed by image: the second, non-anchor member owns the attachment and enrichment.
      await seed(db, { session: '+15550000101', first: { n: 101, body: '¿Qué opinas?' }, second: { n: 102, body: '' }, secondMedia: true });
      const textThenImage = await claim(db, '+15550000101', owner);
      assert.equal(textThenImage.id, id(101));
      assert.equal(textThenImage.metadata.turn_media_count, 1);
      assert.equal(textThenImage.metadata.media_source_message_id, id(102));
      assert.deepEqual(textThenImage.metadata.media_attachment, attachment(102));
      const claimedMembers = await db.query('SELECT id,processing_owner,processing_lease_until,metadata FROM public.messages WHERE session_id=$1 ORDER BY processing_order', ['+15550000101']);
      assert.equal(claimedMembers.rows.length, 2);
      for (const row of claimedMembers.rows) {
        assert.equal(row.processing_owner, owner);
        assert.ok(new Date(row.processing_lease_until) > new Date());
        assert.equal(row.metadata.turn_anchor_id, id(101));
        assert.equal(row.metadata.media_source_message_id, id(102));
      }
      assert.equal((await admit(db, id(102), '+15550000101', owner, attachment(102))).outcome, 'admitted');
      assert.equal((await admit(db, id(102), '+15550000101', owner, attachment(102))).outcome, 'busy',
        'duplicate delivery cannot start another enrichment');
      assert.equal((await persist(db, id(102), owner)).status, 'complete');
      assert.equal((await admit(db, id(102), '+15550000101', owner, attachment(102))).outcome, 'complete');
      const mediaMember = await db.query("SELECT metadata->'media_enrichment' AS enrichment FROM public.messages WHERE id=$1", [id(102)]);
      assert.equal(mediaMember.rows[0].enrichment.status, 'complete');
      const context = await db.query(contextSql, ['+15550000101', id(101)]);
      assert.equal(context.rows[0].media_enrichment.text, 'Ensalada con verduras');
      const reply = reservation(id(101), '+15550000101', owner);
      await db.query('SELECT * FROM public.reserve_conversation_v4_reply_with_proactive_eligibility($1::jsonb)', [reply]);
      await db.query('SELECT * FROM public.reserve_conversation_v4_reply_with_proactive_eligibility($1::jsonb)', [reply]);
      const outbound = await db.query("SELECT in_reply_to_id FROM public.messages WHERE direction='outbound' AND session_id=$1", ['+15550000101']);
      assert.deepEqual(outbound.rows.map(row => row.in_reply_to_id), [id(101)]);
      const eligibility = await db.query('SELECT source_inbound_message_id FROM public.conversation_proactive_eligibility WHERE session_id=$1', ['+15550000101']);
      assert.deepEqual(eligibility.rows.map(row => row.source_inbound_message_id), [id(102)]);

      // Image followed by text still enriches the actual (anchor) image and preserves combined text.
      await seed(db, { session: '+15550000102', first: { n: 201, body: '' }, second: { n: 202, body: 'Es para cenar' }, firstMedia: true });
      const imageThenText = await claim(db, '+15550000102', owner);
      assert.equal(imageThenText.metadata.media_source_message_id, id(201));
      assert.match(imageThenText.combined_body, /Es para cenar/);
      assert.equal((await admit(db, id(201), '+15550000102', owner, attachment(201))).outcome, 'admitted');
      await persist(db, id(201), owner, 'Cena ligera');

      // A captioned single image is a normal one-member turn.
      await seed(db, { session: '+15550000103', first: { n: 301, body: '¿Esto es buena opción?' }, firstMedia: true });
      const captioned = await claim(db, '+15550000103', owner);
      assert.equal(captioned.id, id(301));
      assert.equal(captioned.metadata.media_source_message_id, id(301));
      assert.equal(captioned.combined_body, '¿Esto es buena opción?');

      // Text-only remains on the ordinary path; V4 gets no invented media context.
      await seed(db, { session: '+15550000104', first: { n: 401, body: 'Hola, quiero información' } });
      const textOnly = await claim(db, '+15550000104', owner);
      assert.equal(textOnly.metadata.turn_media_count, 0);
      assert.equal(textOnly.metadata.media_source_message_id, undefined);
      const textContext = await db.query(contextSql, ['+15550000104', id(401)]);
      assert.equal(textContext.rows[0].media_enrichment, null);

      // Two attachments are explicitly not selected; text remains available to Ticket 98H fallback.
      await seed(db, { session: '+15550000105', first: { n: 501, body: 'Ayúdame con esta comida' }, second: { n: 502, body: '' }, firstMedia: true, secondMedia: true });
      const multiple = await claim(db, '+15550000105', owner);
      assert.equal(multiple.metadata.turn_media_count, 2);
      assert.equal(multiple.metadata.media_source_message_id, undefined);
      assert.equal(multiple.metadata.media_attachment, undefined);
      assert.match(multiple.combined_body, /Ayúdame/);

      // Admission and persistence fail closed for a foreign owner or an expired member lease.
      await seed(db, { session: '+15550000106', first: { n: 601, body: '' }, second: { n: 602, body: 'texto' }, firstMedia: true });
      await claim(db, '+15550000106', owner);
      await assert.rejects(() => admit(db, id(601), '+15550000106', 'foreign-owner', attachment(601)), /TICKET_96B_MEDIA_ADMISSION_STALE/);
      assert.equal((await admit(db, id(601), '+15550000106', owner, attachment(601))).outcome, 'admitted');
      await assert.rejects(() => persist(db, id(601), 'foreign-owner'), /TICKET_96B_ENRICHMENT_STALE_OR_CONFLICT/);
      await db.query("UPDATE public.messages SET processing_lease_until=now()-interval '1 second' WHERE id=$1", [id(601)]);
      await assert.rejects(() => persist(db, id(601), owner), /TICKET_96B_ENRICHMENT_STALE_OR_CONFLICT/);
    });
    } finally { await database.drop(); }
  });
