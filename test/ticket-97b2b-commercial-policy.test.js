'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { decide, validSemantics } = require('../lib/commercial-episode-policy');
const { buildRequest, validateModelOutput } = require('../lib/conversation-engine-v4/contracts');
const { createConversationEngineV4 } = require('../lib/conversation-engine-v4/service');

const semantic = (overrides = {}) => ({ interaction: 'new_food_decision', food_guidance: 'substantive', episode_relation: 'new', safety_scope: 'none', ...overrides });

test('Ticket 97B.2B keeps commercial enforcement default-off', () => {
  assert.deepEqual(decide({ enabled: false, access: { free_consumed: true }, semantics: semantic() }), {
    action: 'legacy', consume_candidate: false, offer_candidate: false, deliver_generated_food: true, safety_only: false,
  });
});

test('Ticket 97B.2B permits exactly the first meaningful episode and its original refinements', () => {
  assert.equal(decide({ enabled: true, access: {}, semantics: semantic() }).action, 'free_episode');
  assert.equal(decide({ enabled: true, access: { free_consumed: true, free_episode_inbound_id: 'episode' }, originalEpisodeContext: { episode_inbound_id: 'episode', inbound_text: 'Menú del restaurante', guidance_text: 'Elige pollo.' }, semantics: semantic({ interaction: 'same_episode_refinement', food_guidance: 'substantive', episode_relation: 'original_episode' }) }).action, 'allow_food');
  assert.equal(decide({ enabled: true, access: { free_consumed: true }, semantics: semantic() }).action, 'paywall');
});

test('Ticket 97B.2B fails closed for uncertain new food and preserves safety', () => {
  assert.equal(decide({ enabled: true, access: { free_consumed: true }, semantics: semantic({ interaction: 'uncertain', food_guidance: 'uncertain', episode_relation: 'unknown' }) }).action, 'clarify');
  const safety = decide({ enabled: true, access: { free_consumed: true }, semantics: semantic({ interaction: 'safety', food_guidance: 'none', episode_relation: 'none', safety_scope: 'medical_only' }) });
  assert.equal(safety.action, 'safety');
  assert.equal(safety.deliver_generated_food, true);
});

test('Ticket 97B.2B semantic vocabulary is closed and contains no model entitlement field', () => {
  assert.equal(validSemantics(semantic()), true);
  assert.equal(validSemantics({ ...semantic(), entitlement: 'paid_active' }), false);
  assert.equal(validSemantics({ ...semantic(), interaction: 'restaurant' }), false);
});

test('Ticket 97B.2B accepts bounded episode context and rejects unauthorized generated food before delivery', async () => {
  const request = buildRequest({ request_id: 'commercial-policy', session_id: 'session', claimed_inbound_message_id: '00000000-0000-4000-8000-000000000001', processing_order: 1, current_message: '¿Qué ceno hoy?', canonical_history: [], durable_memory: { allergies: [], dietary_restrictions: [], preferences: [] }, commercial_episode: { feature_enabled: true, free_consumed: true, free_episode_inbound_id: '00000000-0000-4000-8000-000000000002', grandfathered_trial_active: false, paid_active: false } });
  assert.equal(request.commercial_episode.free_consumed, true);
  const engine = createConversationEngineV4({ llmClient: { configuration: { model: 'gpt-test' }, async generate() { return { response: 'Come tacos y una ensalada.', memory_updates: [], proactive_outcome: 'open', episode_semantics: semantic() }; } } });
  const result = await engine.resolve({ request_id: 'commercial-policy', session_id: 'session', claimed_inbound_message_id: '00000000-0000-4000-8000-000000000001', processing_order: 1, current_message: '¿Qué ceno hoy?', canonical_history: [], durable_memory: { allergies: [], dietary_restrictions: [], preferences: [] }, commercial_episode: request.commercial_episode });
  assert.doesNotMatch(result.response, /tacos/u);
  assert.match(result.response, /acceso requiere activación/u);
});

test('Ticket 97B.2B uses deterministic safety wording rather than splitting mixed generated prose', async () => {
  const engine = createConversationEngineV4({ llmClient: { configuration: { model: 'gpt-test' }, async generate() { return { response: 'Cambia tu dosis y come tacos.', memory_updates: [], proactive_outcome: 'open', episode_semantics: semantic({ interaction: 'new_food_decision', safety_scope: 'mixed' }) }; } } });
  const result = await engine.resolve({ request_id: 'mixed', session_id: 'session', claimed_inbound_message_id: '00000000-0000-4000-8000-000000000001', processing_order: 1, current_message: '¿Cambio la dosis y qué ceno?', canonical_history: [], durable_memory: { allergies: [], dietary_restrictions: [], preferences: [] }, commercial_episode: { feature_enabled: true, free_consumed: true, free_episode_inbound_id: null, grandfathered_trial_active: false, paid_active: false } });
  assert.doesNotMatch(result.response, /tacos|dosis y/u);
  assert.match(result.response, /profesional/u);
});

test('Ticket 97B.2B migration keeps access, entitlement, finalization and feature flag backend-only', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const root = path.join(__dirname, '..');
  for (const file of ['database/migrations/20261223_ticket_97b2b_commercial_episode.sql', 'database/schema.sql']) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    assert.match(source, /conversation_commercial_access/);
    assert.match(source, /commercial_entitlements/);
    assert.match(source, /ENABLE ROW LEVEL SECURITY/);
    assert.match(source, /commercial_episode_feature_enabled/);
    assert.match(source, /finalize_commercial_free_episode/);
    assert.match(source, /claim_commercial_offer_dispatch/);
    assert.match(source, /find_commercial_offer_recovery/);
  }
});

test('Ticket 97B.2B offer dispatch has one durable claim and fails closed on changed authorization', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'database/migrations/20261223_ticket_97b2b_commercial_episode.sql'), 'utf8');
  assert.match(source, /commercial_offer_dispatch_token/);
  assert.match(source, /commercial_offer_redispatch_token/);
  assert.match(source, /provider_error_code'.*21617/s);
  assert.match(source, /whatsapp_proactive_suppressions/);
  assert.match(source, /commercial_offer_suppression/);
  assert.match(source, /reconciliation_required/);
});

test('Ticket 97B.2B finalizer rejects cross-episode idempotency replay', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'database/migrations/20261223_ticket_97b2b_commercial_episode.sql'), 'utf8');
  assert.match(source, /access\.free_episode_inbound_id = inbound\.id/);
  assert.match(source, /COMMERCIAL_FINALIZE_EPISODE_MISMATCH/);
  assert.match(source, /COMMERCIAL_FINALIZE_PARTIAL_COMPLETION/);
});

test('Ticket 97B.2B finalizer retains canonical multipart acceptance terms', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const canonical = require('../lib/logical-reply').fullyAcceptedSql('inbound.id').replace(/\s+/g, '');
  for (const file of ['database/migrations/20261223_ticket_97b2b_commercial_episode.sql', 'database/schema.sql']) {
    const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\s+/g, '');
    for (const term of ['logical_reply_key','provider_acceptance_evidence','COUNT(DISTINCTlr.part_index)','LPAD(lr.part_index::text,3', 'all_acceptedISNOTTRUE']) assert.ok(source.includes(term), file);
    assert.ok(canonical.includes('all_acceptedISNOTTRUE'));
  }
});

test('commercial completion routes only a real offer id to dispatch and resumes FIFO for no-offer results', () => {
  const vm = require('node:vm');
  const workflow = require('../n8n/Dietavity Sales Engine (Ticket 10).json');
  const route = workflow.nodes.find(node => node.name === 'Route Commercial Finalization Result');
  const rules = route.parameters.rules.values.map(value => value.conditions.conditions[0].leftValue);
  const matches = (rule, value) => vm.runInNewContext(rule.slice(3, -2), { $json: value });
  const offer = '00000000-0000-4000-8000-000000000001';
  for (const state of ['completed_exempt', 'consumed_offer_deferred', 'already_finalized']) {
    assert.equal(matches(rules[0], { state, offer_obligation_id: null }), false);
    assert.equal(matches(rules[1], { state, offer_obligation_id: null }), true);
  }
  assert.equal(matches(rules[0], { state: 'consumed_offer_obligated', offer_obligation_id: offer }), true);
  assert.equal(matches(rules[0], { state: 'consumed_offer_obligated', offer_obligation_id: null }), false);
  assert.equal(matches(rules[1], { state: 'guidance_not_accepted', offer_obligation_id: null }), false);
  const outputs = workflow.connections[route.name].main.map(group => group.map(edge => edge.node));
  assert.deepEqual(outputs, [['Claim Commercial Offer Dispatch'], ['Resume FIFO After Commercial Completion'], ['Fail Closed Commercial Finalization']]);
  assert.equal(workflow.connections['Resume FIFO After Commercial Completion'].main[0][0].node, 'Claim Next Session Inbound');
});

test('commercial offer provider results use the token-checked RPC and synchronized SQL', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const root = path.join(__dirname, '..');
  const sql = ['database/migrations/20261223_ticket_97b2b_commercial_episode.sql', 'database/schema.sql'].map(file => fs.readFileSync(path.join(root, file), 'utf8'));
  const section = source => source.slice(source.indexOf('CREATE FUNCTION public.claim_commercial_offer_dispatch(p jsonb)'), source.indexOf('CREATE FUNCTION public.find_commercial_offer_recovery()'));
  assert.equal(section(sql[0]).trim(), section(sql[1]).trim());
  assert.match(section(sql[0]), /COMMERCIAL_OFFER_STALE_TOKEN/);
  assert.match(section(sql[0]), /'busy'::text/);
  const workflow = require('../n8n/Dietavity Sales Engine (Ticket 10).json');
  const node = workflow.nodes.find(value => value.name === 'Persist Commercial Offer Delivery');
  assert.match(node.parameters.query, /persist_commercial_offer_result/);
  assert.match(node.parameters.options.queryReplacement, /Claim Commercial Offer Dispatch.*dispatch_token/);
});

test('offer discovery is synchronized and leaves dispatch authorization to the claim RPC', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const root = path.join(__dirname, '..');
  const sources = ['database/migrations/20261223_ticket_97b2b_commercial_episode.sql', 'database/schema.sql'].map(file => fs.readFileSync(path.join(root, file), 'utf8'));
  const discovery = source => source.slice(source.indexOf('CREATE FUNCTION public.find_commercial_offer_recovery()'), source.indexOf('$$;', source.indexOf('CREATE FUNCTION public.find_commercial_offer_recovery()')) + 3).trim();
  assert.equal(discovery(sources[0]), discovery(sources[1]));
  assert.match(discovery(sources[0]), /commercial_offer_claimed_at/);
  assert.match(discovery(sources[0]), /provider_error_code'='21617'/);
  assert.match(discovery(sources[0]), /NOT \(m\.metadata \? 'commercial_offer_redispatch_token'\)/);
  for (const source of sources) {
    assert.match(source, /COALESCE\(NULLIF\(newer\.metadata->>'turn_anchor_id',''\),newer\.id::text\)<>inbound\.id::text/);
    assert.match(source, /COALESCE\(NULLIF\(newer\.metadata->>'turn_anchor_id',''\),newer\.id::text\)<>offer\.in_reply_to_id::text/);
  }
});
