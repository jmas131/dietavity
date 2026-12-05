'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { PRIMARY_CONVERSATION_SYSTEM_PROMPT } = require('../lib/conversation-engine-v4/prompt');

const migration = fs.readFileSync(path.join(__dirname, '../database/migrations/20261204_ticket_98e_repeat_proactive_engagement.sql'), 'utf8');

test('Ticket 98E allows a later open source after an accepted follow-up but never the same source', () => {
  assert.match(migration, /f\.state IN \('drafting','reserved','dispatching','reconciliation_required'\)/u);
  assert.doesNotMatch(migration, /f\.state IN \('drafting','reserved','dispatching','accepted','reconciliation_required'\)/u);
  assert.match(migration, /f\.source_last_inbound_id=i\.id AND f\.state='accepted'/u);
  assert.match(migration, /ON CONFLICT \(whatsapp_identity,source_last_inbound_id\) DO NOTHING/u);
  assert.match(migration, /pg_advisory_xact_lock/u);
});

test('Ticket 98E retains current-source open, suppression, and newer-inbound safeguards', () => {
  const prior = fs.readFileSync(path.join(__dirname, '../database/migrations/20261203_ticket_98c_simplified_proactive_eligibility.sql'), 'utf8');
  for (const token of ["e.outcome='open'", "processing_outcome='completed'", 'whatsapp_proactive_suppressions', 'newer."timestamp">=p_inbound_at']) assert.ok(prior.includes(token), token);
});

test('Ticket 98E classifies genuine farewell closure contextually while allowing new food requests', () => {
  for (const phrase of ['only wanted to say goodnight', 'no unresolved food or commercial question', 'bare “Gracias” or “buenas noches” during an ongoing food conversation are open', 'later substantive request opens a new conversation', 'never use it to override an opt_out request']) assert.match(PRIMARY_CONVERSATION_SYSTEM_PROMPT, new RegExp(phrase, 'u'));
});
