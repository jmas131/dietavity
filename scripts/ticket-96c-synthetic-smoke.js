#!/usr/bin/env node
'use strict';

// This is an artifact-only smoke test. It neither contacts n8n/Twilio nor
// reads or writes any database or message record.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const workflowPath = path.join(__dirname, '..', 'n8n', 'Dietavity Sales Engine (Ticket 10).json');

function outputNodes(workflow, name, index = 0) {
  return (workflow.connections[name]?.main?.[index] || []).map(edge => edge.node);
}

function run(filePath = workflowPath) {
  const workflow = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const node = name => {
    const found = workflow.nodes.find(candidate => candidate.name === name);
    assert.ok(found, `${name} is required`);
    return found;
  };
  const claimed = {
    id: 'synthetic-anchor',
    session_id: '+15550000002',
    provider_message_sid: 'SMsynthetic',
    combined_body: '¿Cuál me conviene?',
    metadata: { turn_media_count: 2 },
  };
  const route = node('Route Media Enrichment');
  const countRule = route.parameters.rules.values[2].conditions.conditions[0].leftValue;
  assert.match(countRule, /turn_media_count/);
  assert.deepEqual(outputNodes(workflow, 'Route Media Enrichment', 3), ['Prepare Log Data Message Without Text']);
  assert.deepEqual(outputNodes(workflow, 'Prepare Log Data Message Without Text'), ['Reserve Media Clarification']);
  assert.equal(outputNodes(workflow, 'Route Media Enrichment', 3).includes('Get V4 Conversation Context'), false);
  assert.equal(outputNodes(workflow, 'Route Media Enrichment', 3).includes('Call Media Enrichment'), false);

  const expression = node('Reserve Media Clarification').parameters.options.queryReplacement;
  const rendered = vm.runInNewContext(`(${expression.slice(3, -2)})`, {
    $: name => {
      assert.equal(name, 'Claim Next Session Inbound');
      return { item: { json: claimed } };
    },
    $execution: { id: 'synthetic-96c-smoke' },
  });
  const reservation = JSON.parse(rendered);
  assert.equal(reservation.body, 'Recibí tus 2 fotos 😊 Por ahora puedo revisar una imagen a la vez. ¿Me mandas primero la foto más relevante?');
  assert.equal(reservation.idempotency_key, 'reply:SMsynthetic:media_clarification');
  return Object.freeze({
    mode: 'artifact_only_synthetic_smoke',
    turn_media_count: 2,
    clarification_count: 1,
    v4_call_count: 0,
    image_enrichment_call_count: 0,
    whatsapp_transmission_count: 0,
    production_message_record_writes: 0,
  });
}

if (require.main === module) process.stdout.write(`${JSON.stringify(run())}\n`);

module.exports = Object.freeze({ run });
