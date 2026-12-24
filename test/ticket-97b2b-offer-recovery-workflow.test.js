'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const sales = require('../n8n/Dietavity Sales Engine (Ticket 10).json');
const poller = require('../n8n/Dietavity WhatsApp Recovery Poller.json');
const node = (workflow, name) => {
  const found = workflow.nodes.filter(item => item.name === name);
  assert.equal(found.length, 1, name);
  return found[0];
};
const outputs = (workflow, name, port = 0) => (workflow.connections[name]?.main?.[port] || []).map(edge => edge.node);
const evaluate = (expression, context) => vm.runInNewContext(expression.slice(3, -2), context);
const validate = input => vm.runInNewContext(`(function(){${node(sales, 'Validate Recovery Work Kind').parameters.jsCode}})()`, { $input: { first: () => ({ json: input }) } })[0].json;
const claimId = '00000000-0000-4000-8000-000000000001';
const token = '00000000-0000-4000-8000-000000000002';

test('poller keeps inbound recovery and discovers offer work using the same subworkflow', () => {
  assert.equal(poller.active, false);
  assert.equal(sales.active, false);
  assert.deepEqual(outputs(poller, 'Resume Verified WhatsApp Requests'), ['Find Verified WhatsApp Sessions', 'Find Recoverable Commercial Offers']);
  const inbound = node(poller, 'Find Verified WhatsApp Sessions').parameters.query;
  assert.match(inbound, /'inbound'::text AS work_kind/);
  assert.match(inbound, /head\.processing_completed_at IS NULL/);
  const offers = node(poller, 'Find Recoverable Commercial Offers').parameters.query;
  assert.match(offers, /public\.find_commercial_offer_recovery\(\)/);
  assert.match(offers, /'commercial_offer'::text AS work_kind/);
  for (const name of ['Find Verified WhatsApp Sessions', 'Find Recoverable Commercial Offers']) assert.deepEqual(outputs(poller, name), ['Execute Dietavity Sales Engine']);
  assert.equal(node(poller, 'Execute Dietavity Sales Engine').parameters.workflowId, sales.id);
  for (const workflow of [sales, poller]) {
    assert.equal(new Set(workflow.nodes.map(item => item.id)).size, workflow.nodes.length);
    const names = new Set(workflow.nodes.map(item => item.name));
    for (const [source, ports] of Object.entries(workflow.connections)) {
      assert.ok(names.has(source));
      for (const group of Object.values(ports).flat()) for (const edge of group || []) assert.ok(names.has(edge.node), `${source} -> ${edge.node}`);
    }
  }
});

test('legacy session-only inputs remain inbound; commercial recovery reaches the same claim', () => {
  assert.equal(validate({ session_id: 'synthetic-session' }).work_kind, 'inbound');
  assert.equal(validate({ session_id: 'synthetic-session', work_kind: 'inbound' }).work_kind, 'inbound');
  assert.equal(validate({ session_id: 'synthetic-session', work_kind: 'commercial_offer', offer_obligation_id: claimId }).offer_obligation_id, claimId);
  assert.throws(() => validate({ session_id: 'synthetic-session', work_kind: 'commercial_offer', offer_obligation_id: 'bad' }), /RECOVERY_WORK_INVALID/);
  assert.throws(() => validate({ session_id: 'synthetic-session', work_kind: 'other' }), /RECOVERY_WORK_INVALID/);
  assert.deepEqual(outputs(sales, 'Receive Verified WhatsApp Sessions'), ['Validate Recovery Work Kind']);
  assert.deepEqual(outputs(sales, 'Validate Recovery Work Kind'), ['Route Recovery Work Kind']);
  assert.deepEqual(outputs(sales, 'Route Recovery Work Kind', 0), ['Claim Next Session Inbound']);
  assert.deepEqual(outputs(sales, 'Route Recovery Work Kind', 1), ['Claim Commercial Offer Dispatch']);
  assert.deepEqual(outputs(sales, 'Route Commercial Finalization Result', 0), ['Claim Commercial Offer Dispatch']);
  const claim = node(sales, 'Claim Commercial Offer Dispatch');
  assert.match(claim.parameters.query, /claim_commercial_offer_dispatch/);
  const input = JSON.parse(evaluate(claim.parameters.options.queryReplacement, { $json: { offer_obligation_id: claimId }, $execution: { id: 'synthetic-execution' }, JSON }));
  assert.deepEqual(input, { outbound_id: claimId, processing_owner: 'synthetic-execution' });
});

test('only an authorized dispatch result reaches Twilio; terminal states resume FIFO', () => {
  const route = node(sales, 'Route Commercial Offer Dispatch');
  const rules = route.parameters.rules.values.map(value => value.conditions.conditions[0].leftValue);
  const allowed = { dispatch_state: 'dispatch', dispatch_token: token, outbound_id: claimId, session_id: 'synthetic-session', body: 'Oferta sintética' };
  assert.equal(evaluate(rules[0], { $json: allowed }), true);
  for (const state of ['accepted', 'busy', 'suppressed', 'failed', 'reconciliation_required']) {
    const value = { ...allowed, dispatch_state: state, dispatch_token: null };
    assert.equal(evaluate(rules[0], { $json: value }), false, state);
    assert.equal(evaluate(rules[1], { $json: value }), true, state);
  }
  for (const value of [{ ...allowed, dispatch_token: null }, { ...allowed, outbound_id: 'bad' }, { ...allowed, body: '' }]) assert.equal(evaluate(rules[0], { $json: value }), false);
  assert.deepEqual(outputs(sales, route.name, 0), ['Send Commercial Offer']);
  assert.deepEqual(outputs(sales, route.name, 1), ['Resume FIFO After Offer Processing']);
  assert.deepEqual(outputs(sales, route.name, 2), ['Fail Closed Commercial Offer Outcome']);
  assert.deepEqual(outputs(sales, 'Resume FIFO After Offer Processing'), ['Claim Next Session Inbound']);
  assert.deepEqual(outputs(sales, 'Send Commercial Offer'), ['Persist Commercial Offer Delivery']);
  assert.deepEqual(outputs(sales, 'Persist Commercial Offer Delivery'), ['Route Commercial Offer Result']);
  assert.deepEqual(outputs(sales, 'Route Commercial Offer Result', 0), ['Resume FIFO After Offer Processing']);
  assert.deepEqual(outputs(sales, 'Route Commercial Offer Result', 1), ['Fail Closed Commercial Offer Outcome']);
  assert.equal(node(sales, 'Send Commercial Offer').retryOnFail, false);
});

test('synthetic provider results preserve current claim token and error fields', () => {
  const persistence = node(sales, 'Persist Commercial Offer Delivery');
  assert.match(persistence.parameters.query, /persist_commercial_offer_result/);
  const map = response => JSON.parse(evaluate(persistence.parameters.options.queryReplacement, {
    $json: response, JSON,
    $: name => { assert.equal(name, 'Claim Commercial Offer Dispatch'); return { item: { json: { outbound_id: claimId, dispatch_token: token } } }; },
  }));
  assert.deepEqual(map({ data: { message_sid: 'SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', message_status: 'queued' } }), { outbound_id: claimId, dispatch_token: token, provider_message_sid: 'SMaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', provider_status: 'queued', status_code: '', error_code: '' });
  assert.deepEqual(map({ error: { statusCode: 400, code: 21617 } }), { outbound_id: claimId, dispatch_token: token, provider_message_sid: '', provider_status: '', status_code: '400', error_code: '21617' });
  assert.equal(map({ message: 'Synthetic provider error 21617' }).error_code, '21617');
  assert.deepEqual(map({ error: { statusCode: 503, code: 'ETIMEDOUT' } }), { outbound_id: claimId, dispatch_token: token, provider_message_sid: '', provider_status: '', status_code: '503', error_code: 'ETIMEDOUT' });
});

test('offer recovery does not reach recommendation or completed-inbound paths before FIFO continuation', () => {
  const stopped = new Set(['Claim Next Session Inbound', 'Fail Closed Commercial Offer Outcome']);
  const seen = new Set(); const pending = ['Claim Commercial Offer Dispatch'];
  while (pending.length) {
    const current = pending.shift();
    if (seen.has(current) || stopped.has(current)) continue;
    seen.add(current);
    for (const group of sales.connections[current]?.main || []) for (const edge of group || []) pending.push(edge.node);
  }
  for (const forbidden of ['Build V4 Conversation Engine Request', 'Validate V4 Conversation Engine Response', 'Finalize Commercial Free Episode', 'Mark Session Inbound Complete', 'Respond to V4 Chat']) assert.equal(seen.has(forbidden), false, forbidden);
  assert.ok(seen.has('Resume FIFO After Offer Processing'));
  assert.deepEqual(outputs(sales, 'Resume FIFO After Commercial Completion'), ['Claim Next Session Inbound']);
});
