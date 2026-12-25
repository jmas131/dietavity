'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { createConversationEngineV4 } = require('../lib/conversation-engine-v4/service');
const workflow = require('../n8n/Dietavity Sales Engine (Ticket 10).json');

const id = '00000000-0000-4000-8000-000000000001';
const original = '00000000-0000-4000-8000-000000000002';
const free = { feature_enabled: true, free_consumed: false, free_episode_inbound_id: null, grandfathered_trial_active: false, paid_active: false };
const evidence = { episode_inbound_id: original, inbound_text: '¿Qué elijo del menú?', guidance_text: 'Elige pollo.' };
const newFood = { interaction: 'new_food_decision', food_guidance: 'substantive', episode_relation: 'new', safety_scope: 'none' };
const nodes = name => workflow.nodes.find(node => node.name === name);
const execute = (name, input, lookup) => vm.runInNewContext(`(function(){${nodes(name).parameters.jsCode}})()`, {
  $input: { first: () => ({ json: input }) }, $: name => ({ item: { json: lookup(name) } }),
})[0].json;

test('backend candidacy passes through real workflow validation and reservation unchanged', async () => {
  const cases = [
    { name: 'first food decision', candidate: true },
    { name: 'authorized mixed food and safety', semantics: { ...newFood, safety_scope: 'mixed' }, candidate: true },
    { name: 'medical only', semantics: { interaction: 'safety', food_guidance: 'none', episode_relation: 'none', safety_scope: 'medical_only' }, candidate: false },
    { name: 'gated mixed safety', access: { ...free, free_consumed: true, free_episode_inbound_id: original }, semantics: { ...newFood, safety_scope: 'mixed' }, candidate: false, safety: true },
    { name: 'original refinement', access: { ...free, free_consumed: true, free_episode_inbound_id: original }, context: evidence, semantics: { interaction: 'same_episode_refinement', food_guidance: 'substantive', episode_relation: 'original_episode', safety_scope: 'none' }, candidate: false },
    { name: 'paid', access: { ...free, paid_active: true }, candidate: false },
    { name: 'promised trial', access: { ...free, grandfathered_trial_active: true }, candidate: false },
    { name: 'feature disabled', access: { ...free, feature_enabled: false }, candidate: false },
  ];
  for (const scenario of cases) {
    const access = scenario.access || free;
    let calls = 0;
    const engine = createConversationEngineV4({ llmClient: { configuration: { model: 'synthetic' }, async generate() {
      calls += 1;
      return { response: 'Consulta al profesional. Puedes elegir tacos.', memory_updates: [], proactive_outcome: 'open', episode_semantics: scenario.semantics || newFood };
    } } });
    const response = await engine.resolve({ request_id: id, session_id: 'synthetic', claimed_inbound_message_id: id, processing_order: 1, current_message: 'Ayúdame con mi comida.', canonical_history: [], durable_memory: { allergies: [], dietary_restrictions: [], preferences: [] }, commercial_episode: access, original_episode_context: scenario.context || null });
    assert.equal(calls, 1, scenario.name);
    assert.equal(response.commercial_candidate, scenario.candidate, scenario.name);
    if (scenario.safety) { assert.match(response.response, /profesional/); assert.doesNotMatch(response.response, /tacos/); }
    const validated = execute('Validate V4 Conversation Engine Response', { response }, () => ({ request_id: id }));
    assert.equal(validated.commercial_candidate, scenario.candidate, scenario.name);
    const prepared = execute('Prepare V4 WhatsApp Message Parts', validated, () => ({}));
    const expression = nodes('Reserve V4 Reply With Memory').parameters.options.queryReplacement;
    const payload = JSON.parse(vm.runInNewContext(expression.slice(3, -2), { JSON, $json: prepared, $execution: { id: 'owner' }, $: name => ({ item: { json: name === 'Claim Next Session Inbound' ? { id, session_id: 'synthetic', provider_message_sid: 'SM11111111111111111111111111111111' } : { commercial_episode: access } } }) }));
    assert.equal(payload.commercial_candidate, scenario.candidate, scenario.name);
    assert.equal(payload.logical_body, response.response, scenario.name);
  }
});

test('workflow requires a boolean backend decision and has no obsolete semantic completion switch', () => {
  const reply = { contract_version: 'conversation-engine-v4-response-v1', engine_version: 'conversation-engine-v4-primary-v1', request_id: id, model: 'synthetic', generation_status: 'generated', response: 'Hola.', memory_updates: [], memory_update_count: 0, proactive_outcome: 'open', proactive_outcome_status: 'valid', episode_semantics: newFood };
  for (const commercial_candidate of [undefined, null, 'true', 1]) assert.throws(() => execute('Validate V4 Conversation Engine Response', { response: { ...reply, commercial_candidate } }, () => ({ request_id: id })), /CONVERSATION_V4_RESPONSE_INVALID/);
  assert.equal(nodes('Route Commercial Episode Finalization'), undefined);
  assert.equal(workflow.connections['Route Commercial Episode Finalization'], undefined);
  const expression = nodes('Reserve V4 Reply With Memory').parameters.options.queryReplacement;
  assert.match(expression, /commercial_candidate: \$json\.commercial_candidate/);
  assert.doesNotMatch(expression, /episode_semantics|safety_scope/);
});
