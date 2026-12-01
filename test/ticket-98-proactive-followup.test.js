'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const root = path.join(__dirname, '..');
const migration = fs.readFileSync(path.join(root, 'database/migrations/20261201_ticket_98_proactive_whatsapp_followups.sql'), 'utf8');
const workflow = require('../n8n/Dietavity WhatsApp Proactive Follow-up (Ticket 98).json');
const sales = require('../n8n/Dietavity Sales Engine (Ticket 10).json');
const node = (w, name) => w.nodes.find(value => value.name === name);
test('Ticket 98 has a staff-only inactive independent scheduler and preserves each claimed item', () => {
  assert.equal(workflow.active, false);
  assert.equal(node(workflow, 'Every 15 Minutes').parameters.rule.interval[0].minutesInterval, 15);
  assert.equal(workflow.settings.timezone, 'America/Mexico_City');
  assert.match(node(workflow, 'Claim Eligible Proactive Follow-ups').parameters.options.queryReplacement, /staff_only: true/);
  assert.match(node(workflow, 'Expand Claimed Follow-ups').parameters.jsCode, /\$input\.all\(\)\.map/);
  assert.equal(workflow.connections['Expand Claimed Follow-ups'].main[0][0].node, 'Get Proactive Canonical Context');
});
test('Ticket 98 enforces identity eligibility and revalidates before reservation and dispatch', () => {
  for (const text of ["interval '18 hours'", "interval '12 hours'", "time '08:00'", "time '21:00'", "interval '24 hours'", 'pg_advisory_xact_lock', 'processing_completed_at IS NULL', 'reconciliation_required', 'whatsapp_proactive_suppressions', 'whatsapp_proactive_followups_identity_inbound_uq', 'public.proactive_followup_dispatchable']) assert.match(migration, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(migration, /state='skipped'/);
  assert.match(migration, /state='canceled'/);
  assert.match(migration, /state='dispatching'/);
  assert.match(migration, /'proactive_source_inbound_id'/);
});
test('Ticket 98 treats ambiguous Twilio delivery as reconciliation and keeps V4 proactive context', () => {
  assert.match(node(workflow, 'Persist Proactive Delivery').parameters.query, /record_whatsapp_proactive_delivery/);
  assert.match(node(workflow, 'Assert Proactive Accepted').parameters.jsCode, /RECONCILIATION_REQUIRED/);
  const query = node(sales, 'Get V4 Conversation Context').parameters.query;
  assert.match(query, /proactive_assistant_turns/);
  assert.match(query, /message_kind = 'proactive_followup'/);
  assert.match(query, /proactive_source_inbound_id/);
  assert.match(query, /UNION ALL\s+SELECT 'assistant'::text AS role, text, source_processing_order, timestamp, id, role_sort FROM proactive_assistant_turns\s*\), nonempty_history/s);
});
