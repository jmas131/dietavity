'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const migration = fs.readFileSync(path.join(root, 'database/migrations/20261203_ticket_98c_simplified_proactive_eligibility.sql'), 'utf8');
const workflow = require(path.join(root, 'n8n/Dietavity WhatsApp Proactive Follow-up (Ticket 98).json'));
const node = name => workflow.nodes.find(value => value.name === name);

test('Ticket 98C gates audience inside the PostgreSQL claim RPC and fails closed', () => {
  for (const value of ["audience_mode NOT IN ('staff_only','all_eligible')", "PROACTIVE_FOLLOWUP_AUDIENCE_INVALID", "audience_mode='all_eligible' OR i.session_id=ANY(staff_identities)", "coalesce(cardinality(staff_identities),0)=0"]) assert.ok(migration.includes(value), value);
  const claim = node('Claim Eligible Proactive Follow-ups');
  assert.match(claim.parameters.options.queryReplacement, /audience_mode/u);
  assert.match(claim.parameters.options.queryReplacement, /PROACTIVE_FOLLOWUP_AUDIENCE_MODE/u);
  assert.match(claim.parameters.options.queryReplacement, /staff_identities/u);
});

test('Ticket 98C permits healthy newer conversations despite historic incidents but rejects current unsafe sources', () => {
  for (const value of ["source.processing_completed_at IS NOT NULL", "source.processing_outcome='completed'", "e.outcome='open'", "newer.\"timestamp\">=p_inbound_at", "now() <= p_inbound_at + interval '24 hours'", "time '08:00'", "time '21:00'", "interval '18 hours'", "interval '12 hours'"]) assert.ok(migration.includes(value), value);
  assert.doesNotMatch(migration, /AND NOT EXISTS \(SELECT 1 FROM public\.messages i WHERE i\.session_id=p_identity AND i\.direction='inbound' AND i\.processing_completed_at IS NULL\)/u);
  assert.doesNotMatch(migration, /reconciliation_state/u);
});

test('Ticket 98C retains suppression, claim serialization, duplicate protection, and dispatch revalidation', () => {
  for (const value of ['whatsapp_proactive_suppressions', 'pg_advisory_xact_lock', 'public.proactive_followup_dispatchable']) assert.ok(migration.includes(value), value);
  assert.match(fs.readFileSync(path.join(root, 'database/migrations/20261201_ticket_98_proactive_whatsapp_followups.sql'), 'utf8'), /public\.proactive_followup_dispatchable\(f\.whatsapp_identity,f\.source_last_inbound_id,f\.source_last_inbound_at\)/u);
});
