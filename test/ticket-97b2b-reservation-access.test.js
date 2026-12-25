'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const workflow = require('../n8n/Dietavity Sales Engine (Ticket 10).json');
const root = path.join(__dirname, '..');
const migration = fs.readFileSync(path.join(root, 'database/migrations/20261223_ticket_97b2b_commercial_episode.sql'), 'utf8');
const snapshot = fs.readFileSync(path.join(root, 'database/schema.sql'), 'utf8');
const node = name => {
  const found = workflow.nodes.filter(value => value.name === name);
  assert.equal(found.length, 1, name);
  return found[0];
};
const functionBody = source => {
  const start = source.indexOf('CREATE FUNCTION public.reserve_conversation_v4_reply_with_commercial_candidate(p jsonb)');
  assert.notEqual(start, -1);
  const end = source.indexOf('$$;', source.indexOf('AS $$', start) + 5);
  assert.notEqual(end, -1);
  return source.slice(start, end + 3);
};

test('commercial reservation SQL and schema share one locked access refresh contract', () => {
  const body = functionBody(migration);
  assert.equal(body, functionBody(snapshot));
  assert.ok(body.indexOf('pg_advisory_xact_lock') < body.indexOf('read_conversation_commercial_episode'));
  assert.ok(body.indexOf('read_conversation_commercial_episode') < body.indexOf('reserve_conversation_v4_reply_with_proactive_eligibility'));
  assert.match(body, /FOR SHARE/);
  assert.match(body, /IF NOT has_outbound THEN/);
  assert.match(body, /observed IS DISTINCT FROM current_access/);
  assert.match(body, /candidate:=false/);
  assert.match(body, /'memory_updates','\[\]'::jsonb/);
  assert.match(body, /Tu acceso cambió mientras preparaba la respuesta/);
  for (const source of [migration, snapshot]) {
    const start = source.indexOf('CREATE FUNCTION public.read_conversation_commercial_episode(');
    const end = source.indexOf('$$;', source.indexOf('AS $$', start) + 5);
    const read = source.slice(start, end + 3);
    assert.match(read, /LANGUAGE sql VOLATILE/);
    assert.match(read, /clock_timestamp\(\)/);
  }
});

test('V4 workflow passes the exact generation snapshot and sends the reserved ledger body', () => {
  const access = { feature_enabled: true, free_consumed: false, free_episode_inbound_id: null, grandfathered_trial_active: false, paid_active: true };
  const claimed = { id: '00000000-0000-4000-8000-000000000001', session_id: 'synthetic-session', provider_message_sid: 'SM11111111111111111111111111111111' };
  const reply = { logical_assistant_response: 'GUIDANCE_SENTINEL', whatsapp_parts: ['GUIDANCE_SENTINEL'], memory_updates: [], proactive_outcome: 'open', proactive_outcome_status: 'valid', commercial_candidate: false, episode_semantics: { interaction: 'new_food_decision', food_guidance: 'substantive', episode_relation: 'new', safety_scope: 'none' } };
  const expression = node('Reserve V4 Reply With Memory').parameters.options.queryReplacement;
  const result = JSON.parse(vm.runInNewContext(expression.slice(3, -2), { JSON, $json: reply, $execution: { id: 'owner' }, $: name => ({ item: { json: name === 'Claim Next Session Inbound' ? claimed : name === 'Build V4 Conversation Engine Request' ? { commercial_episode: access } : (() => { throw Error(name); })() } }) }));
  assert.deepEqual(result.commercial_access_snapshot, access);
  assert.equal(result.commercial_candidate, false, 'paid state is not a free-episode candidate');
  assert.match(node('Reserve V4 Reply With Memory').parameters.query, /reserve_conversation_v4_reply_with_commercial_candidate/);
  assert.equal(node('Respond to V4 Chat').parameters.message, '={{ $json.body }}');
  assert.equal(workflow.connections['Reserve V4 Reply With Memory'].main[0][0].node, 'Initialize V4 WhatsApp Parts Loop');
});
