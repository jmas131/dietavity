'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const migration = fs.readFileSync(path.join(root, 'database/migrations/20261205_ticket_98f_proactive_timing_and_relevance.sql'), 'utf8');
const workflow = require(path.join(root, 'n8n/Dietavity WhatsApp Proactive Follow-up (Ticket 98).json'));
const node = name => workflow.nodes.find(value => value.name === name);

test('Ticket 98F shares the twelve-hour to safe-WhatsApp-window timing boundary between claim and dispatch', () => {
  for (const value of [
    "p_checked_at >= p_inbound_at + interval '12 hours'",
    "p_checked_at <= p_inbound_at + interval '23 hours 30 minutes'",
    "time '08:00'", "time '21:00'",
    "now()-interval '23 hours 30 minutes'", "now()-interval '12 hours'",
    'public.proactive_followup_timing_eligible(p_inbound_at)',
    'public.proactive_followup_dispatchable(i.session_id,i.id,i."timestamp")',
  ]) assert.ok(migration.includes(value), value);
});

test('Ticket 98F preserves repeat-cycle, suppression, closed-source, and duplicate-send protections', () => {
  for (const value of [
    "e.outcome='open'", 'whatsapp_proactive_suppressions', 'newer."timestamp">=p_inbound_at',
    "f.state IN ('drafting','reserved','dispatching','reconciliation_required')",
    "f.source_last_inbound_id=i.id AND f.state='accepted'", 'pg_advisory_xact_lock',
    'ON CONFLICT (whatsapp_identity,source_last_inbound_id) DO NOTHING',
  ]) assert.ok(migration.includes(value), value);
});

test('Ticket 98F prompt prefers grounded restaurant and meal-personalization check-ins, and skips weak contexts', () => {
  const prompt = node('Generate Proactive Follow-up').parameters.responses.values[0].content;
  for (const phrase of ['restaurant visit went', 'never assume they ordered, ate, or enjoyed a specific meal', 'meal-personalization conversation', 'GLP-1 terminology', 'return SKIP when the customer clearly ended']) assert.match(prompt, new RegExp(phrase, 'iu'));
  assert.equal(node('Generate Proactive Follow-up').parameters.options.responseFormat, 'json_object');
});
