'use strict';
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { Client } = require('pg');
const ordering = require('../lib/session-ordering');

const url = process.env.LOCAL_TICKET98_DB_URL;
const sid = suffix => `+52155598${suffix}`;
async function client() { const value = new Client({ connectionString: url }); await value.connect(); return value; }
async function inbound(db, identity, hours, suffix, extra = {}) {
  const result = await db.query(`INSERT INTO public.messages (session_id,direction,body,message_kind,provider,provider_message_sid,idempotency_key,delivery_status,processing_order,processing_completed_at,processing_outcome,metadata,"timestamp")
    VALUES ($1,'inbound','mensaje','user','twilio',$2,$3,'received',nextval('public.messages_inbound_processing_order_seq'),now(),'completed',$4,now()-($5::text||' hours')::interval) RETURNING id,processing_order`,
  [identity, `SM${(`${identity}:${suffix}`).replace(/[^0-9a-f]/gi, 'a').slice(-32).padStart(32, '0')}`, `inbound:${identity}:${suffix}`, extra.metadata || {}, String(hours)]);
  await db.query(`INSERT INTO public.conversation_proactive_eligibility(source_inbound_message_id,session_id,source_processing_order,outcome)
    VALUES($1,$2,$3,$4)`, [result.rows[0].id, identity, result.rows[0].processing_order, extra.outcome || 'open']);
  return result.rows[0].id;
}
async function dispatchingFollowup(db, identity, sourceId, suffix) {
  const outbound = await db.query(`INSERT INTO public.messages(session_id,direction,body,message_kind,provider,idempotency_key,delivery_status,metadata)
    VALUES($1,'outbound','pendiente','proactive_followup','twilio',$2,'pending','{}') RETURNING id`, [identity, `proactive:runtime:${suffix}`]);
  const followup = await db.query(`INSERT INTO public.whatsapp_proactive_followups(whatsapp_identity,sequence_no,source_last_inbound_id,source_last_inbound_at,state,outbound_message_id)
    VALUES($1,1,$2,now()-interval '12 hours','dispatching',$3) RETURNING id`, [identity, sourceId, outbound.rows[0].id]);
  return { followupId: followup.rows[0].id, idempotencyKey: `proactive:runtime:${suffix}` };
}
test('Ticket 98 runtime: claim, SKIP/new inbound, suppression, dispatch and provider outcomes', { skip: !url ? 'LOCAL_TICKET98_DB_URL is required' : false }, async () => {
  const db = await client(); const identity = sid('0001'); const identity2 = sid('0002');
  try {
    for (const [target, base] of [[identity, '1'], [identity2, '4']]) for (const [hours, tail] of [[14,'1'],[13,'2'],[12,'3']]) await inbound(db, target, hours, `${base}${tail}`);
    const payload = { owner: 'qualification', audience_mode: 'staff_only', staff_identities: [identity, identity2] };
    const claimed = await db.query('SELECT * FROM public.claim_whatsapp_proactive_followups($1::jsonb)', [payload]);
    assert.equal(claimed.rowCount, 2);
    const first = claimed.rows.find(row => row.whatsapp_identity === identity);
    const second = claimed.rows.find(row => row.whatsapp_identity === identity2);
    assert.ok(first && second);
    assert.equal((await db.query('SELECT * FROM public.finalize_whatsapp_proactive_followup($1::jsonb)', [{ followup_id: first.id, result: 'SKIP' }])).rowCount, 0);
    await inbound(db, identity, 12, '19');
    assert.equal((await db.query('SELECT * FROM public.claim_whatsapp_proactive_followups($1::jsonb)', [payload])).rowCount, 1);
    const reserved = await db.query('SELECT * FROM public.finalize_whatsapp_proactive_followup($1::jsonb)', [{ followup_id: second.id, result: 'SEND', body: '¿Te quedó alguna duda sobre las comidas?' }]);
    assert.equal(reserved.rowCount, 1); assert.equal(reserved.rows[0].message_kind, 'proactive_followup');
    await db.query('SELECT public.suppress_whatsapp_proactive_followups($1,$2::uuid)', [identity2, second.source_last_inbound_id]);
    assert.equal((await db.query('SELECT * FROM public.begin_whatsapp_proactive_dispatch($1::uuid)', [second.id])).rowCount, 0);
    const state = await db.query('SELECT state FROM public.whatsapp_proactive_followups WHERE id=$1', [second.id]); assert.equal(state.rows[0].state, 'canceled');

    // Canonical inbound reservation, not a downstream V4 branch, applies the opt-out.
    const optIdentity = sid('0003'); const outbound = await db.query(`INSERT INTO public.messages(session_id,direction,body,message_kind,provider,idempotency_key,delivery_status,metadata)
      VALUES($1,'outbound','pendiente','proactive_followup','twilio','proactive:pending','pending','{}') RETURNING id`, [optIdentity]);
    const followup = await db.query(`INSERT INTO public.whatsapp_proactive_followups(whatsapp_identity,sequence_no,source_last_inbound_id,source_last_inbound_at,state,outbound_message_id)
      VALUES($1,1,$2,now()-interval '12 hours','reserved',$3) RETURNING id`, [optIdentity, first.source_last_inbound_id, outbound.rows[0].id]);
    const optPayload = { session_id: optIdentity, body: 'NO MÁS MENSAJES', message_kind: 'user', provider_message_sid: `SM${'f'.repeat(32)}`, idempotency_key: 'inbound:opt-out', workflow_execution_id: 'qualification', num_media: 0 };
    assert.equal((await db.query(ordering.RESERVE_INBOUND_SQL, [optPayload])).rowCount, 1);
    assert.equal((await db.query(ordering.RESERVE_INBOUND_SQL, [optPayload])).rowCount, 0);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.whatsapp_proactive_suppressions WHERE whatsapp_identity=$1', [optIdentity])).rows[0].n, 1);
    assert.equal((await db.query('SELECT state FROM public.whatsapp_proactive_followups WHERE id=$1', [followup.rows[0].id])).rows[0].state, 'canceled');
    const ordinaryIdentity = sid('0007');
    const ordinaryPayload = { ...optPayload, session_id: ordinaryIdentity, body: 'No', provider_message_sid: `SM${'e'.repeat(32)}`, idempotency_key: 'inbound:ordinary-no' };
    assert.equal((await db.query(ordering.RESERVE_INBOUND_SQL, [ordinaryPayload])).rowCount, 1);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.whatsapp_proactive_suppressions WHERE whatsapp_identity=$1', [ordinaryIdentity])).rows[0].n, 0);

    const changedIdentity = sid('0008');
    for (const [hours, suffix] of [[14, '81'], [13, '82'], [12, '83']]) await inbound(db, changedIdentity, hours, suffix);
    const changedClaim = await db.query('SELECT * FROM public.claim_whatsapp_proactive_followups($1::jsonb)', [{ owner: 'revalidation', audience_mode: 'staff_only', staff_identities: [changedIdentity] }]);
    const changedReserved = await db.query('SELECT * FROM public.finalize_whatsapp_proactive_followup($1::jsonb)', [{ followup_id: changedClaim.rows[0].id, result: 'SEND', body: '¿Quieres retomar las ideas de comida?' }]);
    const newerInbound = await inbound(db, changedIdentity, 0, '84');
    await db.query("UPDATE public.messages SET processing_completed_at=NULL, processing_owner=$2, processing_lease_until=now()+interval '15 minutes' WHERE id=$1", [newerInbound, 'active-inbound']);
    assert.equal((await db.query('SELECT * FROM public.begin_whatsapp_proactive_dispatch($1::uuid)', [changedClaim.rows[0].id])).rowCount, 0);
    assert.equal((await db.query('SELECT state FROM public.whatsapp_proactive_followups WHERE id=$1', [changedClaim.rows[0].id])).rows[0].state, 'canceled');
    assert.equal((await db.query('SELECT delivery_status FROM public.messages WHERE id=$1', [changedReserved.rows[0].id])).rows[0].delivery_status, 'pending');
  } finally { await db.end(); }
});

test('Ticket 98 runtime: concurrent claims and delivery outcomes are one-way', { skip: !url ? 'LOCAL_TICKET98_DB_URL is required' : false }, async () => {
  const seed = await client(); const identity = sid('0004');
  try {
    for (const [hours, suffix] of [[14,'41'],[13,'42'],[12,'43']]) await inbound(seed, identity, hours, suffix);
    const payload = { owner: 'concurrent', audience_mode: 'staff_only', staff_identities: [identity] };
    const [left, right] = await Promise.all([client(), client()]);
    try {
      const claims = await Promise.all([left.query('SELECT * FROM public.claim_whatsapp_proactive_followups($1::jsonb)', [payload]), right.query('SELECT * FROM public.claim_whatsapp_proactive_followups($1::jsonb)', [payload])]);
      assert.equal(claims[0].rowCount + claims[1].rowCount, 1);
      const followup = (claims[0].rows[0] || claims[1].rows[0]);
      const reserved = await seed.query('SELECT * FROM public.finalize_whatsapp_proactive_followup($1::jsonb)', [{ followup_id: followup.id, result: 'SEND', body: '¿Quieres retomar el tema de comida?' }]);
      await seed.query('SELECT * FROM public.begin_whatsapp_proactive_dispatch($1::uuid)', [followup.id]);
      const accepted = await seed.query('SELECT * FROM public.record_whatsapp_proactive_delivery($1::jsonb)', [{ idempotency_key: reserved.rows[0].idempotency_key, provider_message_sid: `SM${'a'.repeat(32)}`, provider_status: 'queued', status_code: '', error_code: '', error_message: '' }]);
      assert.equal(accepted.rows[0].delivery_status, 'accepted');
      assert.equal((await seed.query('SELECT * FROM public.record_whatsapp_proactive_delivery($1::jsonb)', [{ idempotency_key: reserved.rows[0].idempotency_key, provider_message_sid: '', provider_status: '', status_code: '', error_code: '', error_message: '' }])).rowCount, 0);

      const failedIdentity = sid('0005');
      const failed = await dispatchingFollowup(seed, failedIdentity, await inbound(seed, failedIdentity, 12, '51'), 'failed');
      const failedDelivery = await seed.query('SELECT * FROM public.record_whatsapp_proactive_delivery($1::jsonb)', [{ idempotency_key: failed.idempotencyKey, provider_message_sid: '', provider_status: 'failed', status_code: '400', error_code: '', error_message: '' }]);
      assert.equal(failedDelivery.rows[0].delivery_status, 'failed');
      assert.equal((await seed.query('SELECT state FROM public.whatsapp_proactive_followups WHERE id=$1', [failed.followupId])).rows[0].state, 'failed');

      const unknownIdentity = sid('0006');
      const unknown = await dispatchingFollowup(seed, unknownIdentity, await inbound(seed, unknownIdentity, 12, '61'), 'unknown');
      const unknownDelivery = await seed.query('SELECT * FROM public.record_whatsapp_proactive_delivery($1::jsonb)', [{ idempotency_key: unknown.idempotencyKey, provider_message_sid: '', provider_status: '', status_code: '', error_code: '', error_message: '' }]);
      assert.equal(unknownDelivery.rows[0].delivery_status, 'unknown');
      assert.equal((await seed.query('SELECT state FROM public.whatsapp_proactive_followups WHERE id=$1', [unknown.followupId])).rows[0].state, 'reconciliation_required');
      assert.equal((await seed.query('SELECT * FROM public.begin_whatsapp_proactive_dispatch($1::uuid)', [unknown.followupId])).rowCount, 0);
    } finally { await left.end(); await right.end(); }
  } finally { await seed.end(); }
});
