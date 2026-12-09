'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { run } = require('../scripts/ticket-96c-synthetic-smoke');

test('Ticket 96C synthetic smoke is artifact-only and proves the two-image route', () => {
  assert.deepEqual(run(), {
    mode: 'artifact_only_synthetic_smoke',
    turn_media_count: 2,
    clarification_count: 1,
    v4_call_count: 0,
    image_enrichment_call_count: 0,
    whatsapp_transmission_count: 0,
    production_message_record_writes: 0,
  });
});
