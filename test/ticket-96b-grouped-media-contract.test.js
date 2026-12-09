'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ordering = require('../lib/session-ordering');

const root = path.join(__dirname, '..');
const workflow = JSON.parse(fs.readFileSync(path.join(root,
  'n8n/Dietavity Sales Engine (Ticket 10).json'), 'utf8'));
const node = name => {
  const found = workflow.nodes.find(candidate => candidate.name === name);
  assert.ok(found, `${name} node is required`);
  return found;
};
const outputs = (name, index = 0) => (workflow.connections[name]?.main?.[index] || [])
  .map(edge => edge.node);

test('claimed grouped turns carry one stable media descriptor only for exactly one attachment', () => {
  const claim = node('Claim Next Session Inbound');
  assert.equal(claim.parameters.query, ordering.CLAIM_NEXT_INBOUND_SQL);
  for (const token of [
    'AS anchor_id',
    'AS turn_media_count',
    'AS media_source_message_id',
    'AS media_attachment',
    "'turn_media_count', turn.turn_media_count",
    "'media_source_message_id', turn.media_source_message_id::text",
    "'media_attachment', turn.media_attachment",
    'processing_owner = input.payload->>\'processing_owner\'',
    'processing_lease_until = NOW() + INTERVAL',
  ]) assert.ok(claim.parameters.query.includes(token), token);

  assert.match(claim.parameters.query,
    /FILTER \(WHERE COALESCE\(NULLIF\(metadata->>'num_media', ''\)::integer, 0\) = 1\)/);
  assert.match(claim.parameters.query,
    /SUM\(COALESCE\(NULLIF\(metadata->>'num_media', ''\)::integer, 0\)\) AS turn_media_count/);
  assert.match(claim.parameters.query,
    /CASE WHEN SUM\(COALESCE\(NULLIF\(metadata->>'num_media', ''\)::integer, 0\)\) = 1 THEN/);
});

test('media workflow uses the media-bearing member while keeping the anchor responsible for the reply', () => {
  const route = node('Route Media Enrichment');
  const count = route.parameters.rules.values[2].conditions.conditions[0].leftValue;
  assert.match(count, /turn_media_count/);
  assert.deepEqual(outputs('Route Media Enrichment', 2), ['Call Media Enrichment']);
  assert.deepEqual(outputs('Route Media Enrichment', 3), ['Prepare Log Data Message Without Text']);

  const call = node('Call Media Enrichment').parameters.jsonBody;
  assert.match(call, /metadata\.media_attachment/);
  assert.match(call, /metadata\.media_source_message_id/);
  assert.doesNotMatch(call, /attachments\[0\]/);

  const persist = node('Persist Media Enrichment').parameters.options.queryReplacement;
  assert.match(persist, /metadata\.media_source_message_id/);
  assert.match(persist, /processing_owner: \$execution\.id/);

  const context = node('Get V4 Conversation Context').parameters.query;
  assert.match(context, /FROM public\.messages AS member/);
  assert.match(context, /member\.metadata->'media_enrichment'->>'status'='complete'/);
  assert.match(context, /turn_anchor_id',member\.id::text\)=current_inbound\.id::text/);

  const noText = node('IF Media Without Text').parameters.conditions.conditions[0].leftValue;
  assert.match(noText, /turn_media_count/);
  assert.match(noText, /combined_body/);

  // Ticket 98H's security and text-fallback paths are intentionally untouched.
  assert.deepEqual(outputs('Route Media Enrichment Result', 0), ['Persist Media Enrichment']);
  assert.deepEqual(outputs('Route Media Enrichment Result', 1),
    ['Record Media Retrieval Authorization Incident']);
  assert.deepEqual(outputs('Route Media Enrichment Result', 2), ['IF Media Without Text']);
});

test('workflow identity, trigger, credentials, settings, and connections remain stable', () => {
  const baseline = JSON.parse(require('node:child_process').execFileSync(
    'git', ['show', 'HEAD:n8n/Dietavity Sales Engine (Ticket 10).json'],
    { cwd: root, encoding: 'utf8' },
  ));
  assert.equal(workflow.id, baseline.id);
  assert.equal(workflow.name, baseline.name);
  assert.deepEqual(workflow.settings, baseline.settings);
  const expectedConnections = structuredClone(baseline.connections);
  expectedConnections['Route Media Enrichment'].main[3] = [{
    node: 'Prepare Log Data Message Without Text', type: 'main', index: 0,
  }];
  assert.deepEqual(workflow.connections, expectedConnections);
  const trigger = node('Receive Verified WhatsApp Sessions');
  const baselineTrigger = baseline.nodes.find(candidate => candidate.id === trigger.id);
  assert.ok(baselineTrigger, 'baseline ingress trigger is required');
  assert.deepEqual(trigger, baselineTrigger);
  const changed = new Set([
    'Claim Next Session Inbound',
    'Route Media Enrichment',
    'Call Media Enrichment',
    'Persist Media Enrichment',
    'Get V4 Conversation Context',
    'IF Media Without Text',
    'Reserve Media Clarification',
  ]);
  for (const current of workflow.nodes) {
    const prior = baseline.nodes.find(candidate => candidate.id === current.id);
    assert.ok(prior, `baseline node ${current.id}`);
    assert.equal(current.name, prior.name);
    assert.equal(current.type, prior.type);
    assert.deepEqual(current.credentials, prior.credentials);
    if (!changed.has(current.name)) assert.deepEqual(current, prior, current.name);
  }
});
