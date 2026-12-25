'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { validateModelOutput, buildRequest, buildResponse } = require('../lib/conversation-engine-v4/contracts');
const { responseFormat } = require('../lib/conversation-engine-v4/llm-client');
const { PRIMARY_CONVERSATION_SYSTEM_PROMPT } = require('../lib/conversation-engine-v4/prompt');
const workflow = require('../n8n/Dietavity Sales Engine (Ticket 10).json');
const migration = fs.readFileSync(path.join(__dirname, '../database/migrations/20261202_ticket_98b_context_aware_closure.sql'), 'utf8');
const node = name => workflow.nodes.find(item => item.name === name);
const request = { request_id: 'ticket-98b', session_id: 'ticket-98b-session', claimed_inbound_message_id: '00000000-0000-4000-8000-000000000098', processing_order: 98, current_message: 'No, gracias', canonical_history: [], durable_memory: { allergies: [], dietary_restrictions: [], preferences: [] } };
test('V4 requires contextual closure outcomes without a second model call', () => {
  for (const proactive_outcome of ['open', 'closed', 'opt_out']) assert.equal(validateModelOutput({ response: 'Gracias.', memory_updates: [], proactive_outcome }).proactive_outcome, proactive_outcome);
  const unavailable = validateModelOutput({ response: 'Hola', memory_updates: [] });
  assert.equal(unavailable.proactive_outcome, null);
  assert.equal(unavailable.proactive_outcome_status, 'invalid_or_missing');
  assert.equal(buildResponse({ request: buildRequest(request), model: 'gpt-6.1-sol', commercialCandidate: false, output: { response: 'Gracias.', memory_updates: [], proactive_outcome: 'closed' } }).proactive_outcome, 'closed');
  assert.deepEqual(responseFormat().json_schema.schema.required, ['response', 'memory_updates', 'proactive_outcome', 'episode_semantics']);
});
test('prompt provides contextual closure calibration and permanent opt-out semantics', () => {
  for (const text of ['Gracias, no me interesa', 'No, gracias', 'No me interesa esa receta', 'Está muy caro', 'Ahorita no', 'No me vuelvan a escribir']) assert.match(PRIMARY_CONVERSATION_SYSTEM_PROMPT, new RegExp(text, 'u'));
  assert.match(PRIMARY_CONVERSATION_SYSTEM_PROMPT, /Do not decide from keywords alone/u);
  assert.match(PRIMARY_CONVERSATION_SYSTEM_PROMPT, /never use it to override an opt_out request/u);
});
test('workflow passes the outcome through guarded reservation', () => {
  assert.match(node('Validate V4 Conversation Engine Response').parameters.jsCode, /proactive_outcome/u);
  assert.match(node('Reserve V4 Reply With Memory').parameters.query, /reserve_conversation_v4_reply_with_commercial_candidate/u);
  const commercial = fs.readFileSync(path.join(__dirname, '../database/migrations/20261223_ticket_97b2b_commercial_episode.sql'), 'utf8');
  assert.match(commercial, /PERFORM public\.reserve_conversation_v4_reply_with_proactive_eligibility\(reservation_payload\)/u);
  assert.match(node('Reserve V4 Reply With Memory').parameters.options.queryReplacement, /proactive_outcome: \$json\.proactive_outcome/u);
});
test('migration fails closed and protects replay, suppression, and new inbound revalidation', () => {
  for (const token of ['source_inbound_message_id uuid PRIMARY KEY', 'source_processing_order bigint', 'CONVERSATION_V4_PROACTIVE_OUTCOME_REPLAY_CHANGED', 'suppress_whatsapp_proactive_followups', "e.outcome='open'", 'processing_completed_at IS NULL', 'conversation_proactive_eligibility_failures', 'persistence_failure']) assert.ok(migration.includes(token), token);
});
