'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { buildRequest } = require('../lib/conversation-engine-v4/contracts');
const { createConversationEngineV4 } = require('../lib/conversation-engine-v4/service');
const workflow = require('../n8n/Dietavity Sales Engine (Ticket 10).json');

const episodeId = '00000000-0000-4000-8000-000000000001';
const currentId = '00000000-0000-4000-8000-000000000002';
const evidence = { episode_inbound_id: episodeId, inbound_text: 'Estoy en un restaurante. ¿Qué elijo para comer?', guidance_text: 'Elige el pollo con verduras.' };
const access = { feature_enabled: true, free_consumed: true, free_episode_inbound_id: episodeId, grandfathered_trial_active: false, paid_active: false };
const input = overrides => ({ request_id: currentId, session_id: 'synthetic-session', claimed_inbound_message_id: currentId, processing_order: 40, current_message: '¿Y estas opciones del menú?', canonical_history: Array.from({ length: 30 }, (_, i) => ({ role: 'customer', text: `Interacción posterior ${i}` })), durable_memory: { allergies: [], dietary_restrictions: [], preferences: [] }, commercial_episode: access, original_episode_context: evidence, ...overrides });
const semantics = (interaction, episode_relation, safety_scope = 'none') => ({ interaction, food_guidance: 'substantive', episode_relation, safety_scope });
function engineFor(episode_semantics, captured) {
  return createConversationEngineV4({ llmClient: { configuration: { model: 'synthetic' }, async generate(request) { captured.push(request); return { response: 'Puedes elegir el pescado con arroz.', memory_updates: [], proactive_outcome: 'open', episode_semantics }; } } });
}

test('original episode stays available outside recent history for menu and image refinements', async () => {
  for (const media_context of [null, { kind: 'image', text: 'El menú muestra pescado con arroz.' }]) {
    const captured = [];
    const result = await engineFor(semantics('same_episode_refinement', 'original_episode'), captured).resolve(input({ media_context }));
    assert.equal(result.response, 'Puedes elegir el pescado con arroz.');
    assert.equal(captured.length, 1);
    assert.deepEqual(captured[0].original_episode_context, evidence);
    assert.equal(captured[0].canonical_history.some(item => item.text === evidence.inbound_text), false);
    assert.deepEqual(captured[0].media_context, media_context);
  }
});

test('new food decisions remain gated and missing episode evidence cannot authorize refinements', async () => {
  let captured = [];
  let result = await engineFor(semantics('new_food_decision', 'new'), captured).resolve(input({ current_message: '¿Qué desayuno mañana?' }));
  assert.match(result.response, /acceso requiere activación/);
  for (const context of [null, undefined]) {
    captured = [];
    result = await engineFor(semantics('same_episode_refinement', 'original_episode'), captured).resolve(input({ original_episode_context: context }));
    assert.doesNotMatch(result.response, /pescado/);
    assert.match(result.response, /recomendación anterior/);
  }
  result = await engineFor(semantics('same_episode_refinement', 'original_episode', 'mixed'), []).resolve(input({ original_episode_context: null }));
  assert.match(result.response, /profesional/);
  assert.doesNotMatch(result.response, /pescado/);
});

test('context is bounded, tied to the consumed identity, and not required when the feature is disabled', async () => {
  assert.throws(() => buildRequest(input({ original_episode_context: { ...evidence, episode_inbound_id: currentId } })), /V4_REQUEST_INVALID/);
  assert.throws(() => buildRequest(input({ original_episode_context: { ...evidence, inbound_text: 'x'.repeat(6001) } })), /V4_REQUEST_INVALID/);
  assert.throws(() => buildRequest(input({ original_episode_context: { ...evidence, guidance_text: 'x'.repeat(4001) } })), /V4_REQUEST_INVALID/);
  assert.throws(() => buildRequest(input({ original_episode_context: { ...evidence, extra: 'unrelated' } })), /V4_REQUEST_INVALID/);
  const result = await engineFor(semantics('same_episode_refinement', 'original_episode'), []).resolve(input({ commercial_episode: { ...access, feature_enabled: false }, original_episode_context: null }));
  assert.equal(result.response, 'Puedes elegir el pescado con arroz.');
});

test('workflow requests original evidence separately from the access snapshot', () => {
  const accessNode = workflow.nodes.find(value => value.name === 'Read V4 Commercial Episode Access');
  assert.match(accessNode.parameters.query, /CASE WHEN access\.feature_enabled AND access\.free_consumed THEN public\.read_original_free_episode_context/);
  const build = workflow.nodes.find(value => value.name === 'Build V4 Conversation Engine Request').parameters.jsCode;
  assert.match(build, /episode\.episode_inbound_id === commercial_episode\.free_episode_inbound_id/);
  const reserve = workflow.nodes.find(value => value.name === 'Reserve V4 Reply With Memory').parameters.options.queryReplacement;
  assert.match(reserve, /commercial_access_snapshot: .*commercial_episode/);
  assert.doesNotMatch(reserve, /original_episode_context/);
});

test('workflow request builder carries valid original evidence and discards missing or malformed evidence', () => {
  const code = workflow.nodes.find(value => value.name === 'Build V4 Conversation Engine Request').parameters.jsCode;
  function build(rawAccess) {
    return vm.runInNewContext(`(function(){${code}})()`, {
      $input: { first: () => ({ json: rawAccess }) },
      $: name => ({ item: { json: name === 'Claim Next Session Inbound' ? { id: currentId, session_id: 'synthetic-session', processing_order: 40, body: '¿Y este menú?' } : { canonical_history: [], durable_memory: { allergies: [], dietary_restrictions: [], preferences: [] } } } }),
    })[0].json;
  }
  const valid = JSON.parse(JSON.stringify(build({ ...access, original_episode_context: JSON.stringify(evidence) })));
  assert.deepEqual(valid.original_episode_context, evidence);
  assert.deepEqual(buildRequest(valid).original_episode_context, evidence);
  for (const original_episode_context of [null, '{bad', { ...evidence, episode_inbound_id: currentId }, { ...evidence, guidance_text: 'x'.repeat(4001) }]) {
    assert.equal(build({ ...access, original_episode_context }).original_episode_context, null);
  }
  assert.equal(build({ ...access, feature_enabled: false, original_episode_context: evidence }).original_episode_context, null);
});
