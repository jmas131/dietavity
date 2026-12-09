'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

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

function reservationPayload(claimed) {
  const expression = node('Reserve Media Clarification').parameters.options.queryReplacement;
  assert.match(expression, /^=\{\{/);
  const rendered = vm.runInNewContext(`(${expression.slice(3, -2)})`, {
    $: name => {
      assert.equal(name, 'Claim Next Session Inbound');
      return { item: { json: claimed } };
    },
    $execution: { id: 'execution-96c' },
  });
  return JSON.parse(rendered);
}

test('multiple grouped images receive one deterministic clarification using the authoritative count', () => {
  assert.deepEqual(outputs('Route Media Enrichment', 3), ['Prepare Log Data Message Without Text']);
  assert.deepEqual(outputs('Prepare Log Data Message Without Text'), ['Reserve Media Clarification']);

  const four = reservationPayload({ id: 'anchor-4', session_id: '+15550000001', provider_message_sid: 'SM4',
    combined_body: 'Esta es la etiqueta de un producto', metadata: { turn_media_count: 4 } });
  assert.equal(four.body, 'Recibí tus 4 fotos 😊 Por ahora puedo revisar una imagen a la vez. Para revisar sus ingredientes y su información nutrimental, ¿me mandas primero la foto de la etiqueta del producto que más te interesa?');
  assert.equal(four.idempotency_key, 'reply:SM4:media_clarification');
  assert.doesNotMatch(four.body, /revisé|analicé|no me aparece/i);

  const two = reservationPayload({ id: 'anchor-2', session_id: '+15550000002', provider_message_sid: 'SM2',
    combined_body: '¿Cuál me conviene?', metadata: { turn_media_count: 2 } });
  assert.equal(two.body, 'Recibí tus 2 fotos 😊 Por ahora puedo revisar una imagen a la vez. ¿Me mandas primero la foto más relevante?');

  const imageOnly = reservationPayload({ id: 'anchor-image-only', session_id: '+15550000003', provider_message_sid: 'SM3',
    combined_body: '', metadata: { turn_media_count: 3 } });
  assert.equal(imageOnly.body, 'Recibí tus 3 fotos 😊 Por ahora puedo revisar una imagen a la vez. ¿Me mandas primero la foto más relevante?');
});

test('single-image and unsupported-media clarifications retain their existing behavior', () => {
  const single = reservationPayload({ id: 'anchor-1', session_id: '+15550000004', provider_message_sid: 'SM1',
    combined_body: '', metadata: { turn_media_count: 1 } });
  assert.equal(single.body, 'No pude procesar el archivo en este momento. ¿Puedes escribirme lo que necesitas?');

  const absentCount = reservationPayload({ id: 'anchor-unknown', session_id: '+15550000005', provider_message_sid: 'SM0',
    combined_body: '', metadata: { num_media: 4 } });
  assert.equal(absentCount.body, 'No pude procesar el archivo en este momento. ¿Puedes escribirme lo que necesitas?');
});
