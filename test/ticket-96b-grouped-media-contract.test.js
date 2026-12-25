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
  // The verified production export superseded the historical source artifact
  // that this test previously read from HEAD. Assert the safety topology, not
  // stale node UUIDs or canvas positions.
  assert.equal(workflow.id, 'DbdFTtuPwxTZSkp3');
  assert.equal(workflow.name, 'Dietavity Sales Engine (Ticket 10)');
  assert.equal(workflow.active, false);
  assert.equal(workflow.settings.errorWorkflow, 'sa10JQEAbxNYvCGG');

  const ingress = node('Incoming Message');
  assert.equal(ingress.type, 'n8n-nodes-base.twilioTrigger');
  assert.deepEqual(outputs('Incoming Message'), ['Authorize Production WhatsApp Recipient']);
  assert.deepEqual(outputs('Authorize Production WhatsApp Recipient'), ['Canonicalize Inbound WhatsApp']);
  assert.deepEqual(outputs('Canonicalize Inbound WhatsApp'), ['Reserve Canonical Inbound Message']);

  const claimTrigger = node('Receive Verified WhatsApp Sessions');
  assert.equal(claimTrigger.type, 'n8n-nodes-base.executeWorkflowTrigger');
  assert.deepEqual(outputs('Receive Verified WhatsApp Sessions'), ['Validate Recovery Work Kind']);
  assert.deepEqual(outputs('Claim Next Session Inbound'), ['Serialize V4 Acquired Claims']);
  assert.deepEqual(outputs('Serialize V4 Acquired Claims'), ['Route V4 Serialized Claim']);
  assert.deepEqual(outputs('Route V4 Serialized Claim', 1), ['Route Session Claim State']);

  const names = new Set(workflow.nodes.map(candidate => candidate.name));
  assert.equal(names.size, workflow.nodes.length, 'node names remain unique');
  for (const [source, ports] of Object.entries(workflow.connections)) {
    assert.ok(names.has(source), `unknown source: ${source}`);
    for (const groups of Object.values(ports)) {
      for (const edge of groups.flat()) assert.ok(names.has(edge.node), `unknown target: ${edge.node}`);
    }
  }
});
