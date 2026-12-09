'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const migration = fs.readFileSync(path.join(root,
  'database/migrations/20261206_ticket_98h_mixed_media_proactive_eligibility.sql'), 'utf8');
const schema = fs.readFileSync(path.join(root, 'database/schema.sql'), 'utf8');
const workflow = require(path.join(root, 'n8n/Dietavity Sales Engine (Ticket 10).json'));
const outputs = (name, index = 0) => (workflow.connections[name]?.main?.[index] || [])
  .map(edge => edge.node);

test('Ticket 98H keeps non-security enrichment failures on the text gate while multi-image turns clarify deterministically', () => {
  assert.deepEqual(outputs('Route Media Enrichment', 3), ['Prepare Log Data Message Without Text']);
  assert.deepEqual(outputs('Route Media Enrichment Result', 2), ['IF Media Without Text']);
  assert.deepEqual(outputs('Route Media Enrichment Result', 0), ['Persist Media Enrichment']);
  assert.deepEqual(outputs('Route Media Enrichment Result', 1), ['Record Media Retrieval Authorization Incident']);
  assert.deepEqual(outputs('Record Media Retrieval Authorization Incident'),
    ['Fail Closed Media Retrieval Authorization']);
  assert.deepEqual(outputs('IF Media Without Text', 0), ['Prepare Log Data Message Without Text']);
  assert.deepEqual(outputs('IF Media Without Text', 1), ['Get V4 Conversation Context']);
});

test('Ticket 98H persists the V4 outcome on the latest currently owned turn member', () => {
  for (const source of [migration, schema]) {
    for (const token of [
      'eligibility_source public.messages%ROWTYPE',
      "COALESCE(member.metadata->>'turn_anchor_id', member.id::text) = inbound.id::text",
      'member.processing_owner = p->>\'processing_owner\'',
      'member.processing_lease_until > now()',
      'ORDER BY member.processing_order DESC, member.id DESC',
      'CONVERSATION_V4_PROACTIVE_TURN_NOT_OWNED',
      'eligibility_source.processing_order',
      'CONVERSATION_V4_PROACTIVE_OUTCOME_REPLAY_CHANGED',
      'suppress_whatsapp_proactive_followups',
      "'invalid_or_missing'",
      "'persistence_failure'",
    ]) assert.ok(source.includes(token), token);
  }
  assert.equal(migration.includes('UPDATE public.messages'), false,
    'the migration must not backfill or manufacture historical eligibility');
});
