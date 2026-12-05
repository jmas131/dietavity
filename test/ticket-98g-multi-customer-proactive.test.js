'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const test = require('node:test');

const workflow = require('../n8n/Dietavity WhatsApp Proactive Follow-up (Ticket 98).json');
const node = name => workflow.nodes.find(value => value.name === name);

function run(code, json, context = {}) {
  return vm.runInNewContext(`(() => {${code}\n})()`, {
    $json: json,
    $: name => { assert.equal(name, 'Build Follow-up Context'); return { item: { json: context } }; },
    JSON, Object, Array, String, Symbol,
  });
}

function runPairedValidator(json, contexts) {
  return vm.runInNewContext(`(() => {${validate}\n})()`, {
    $json: json,
    $: name => {
      assert.equal(name, 'Build Follow-up Context');
      return { item: { json: contexts[json.pairedItem.item] } };
    },
    JSON, Object, Array, String, Symbol,
  });
}

const response = text => ({ output: [{ type: 'message', status: 'completed', role: 'assistant', content: [{ type: 'output_text', text }] }] });
const build = node('Build Follow-up Context').parameters.jsCode;
const validate = node('Validate Proactive Result').parameters.jsCode;

test('Ticket 98G processes each claimed context independently', () => {
  const inputs = [
    { id: 'followup-a', canonical_history: [{ role: 'customer', text: 'restaurante' }] },
    { id: 'followup-b', canonical_history: [{ role: 'customer', text: 'recetas' }] },
    { id: 'followup-c', canonical_history: [{ role: 'customer', text: 'GLP-1' }] },
  ];
  const contexts = inputs.map(value => run(build, value).json);
  assert.deepEqual(JSON.parse(JSON.stringify(contexts.map(value => value.followup_id))), ['followup-a', 'followup-b', 'followup-c']);

  const outputs = [
    response('{"result":"SEND","body":"¿Cómo te fue en el restaurante?"}'),
    response('{"result":"SKIP"}'),
    { output: [] },
  ].map((value, index) => run(validate, value, contexts[index]).json);
  assert.deepEqual(JSON.parse(JSON.stringify(outputs)), [
    { followup_id: 'followup-a', result: 'SEND', body: '¿Cómo te fue en el restaurante?' },
    { followup_id: 'followup-b', result: 'SKIP' },
    { followup_id: 'followup-c', result: 'SKIP', validation_reason: 'invalid_or_ambiguous_openai_response' },
  ]);
});

test('Ticket 98G isolates SEND/SKIP ordering and context failures', () => {
  const first = run(validate, response('{"result":"SKIP"}'), { followup_id: 'first' }).json;
  const second = run(validate, response('{"result":"SEND","body":"¿Quieres continuar con tus comidas?"}'), { followup_id: 'second' }).json;
  const badContext = run(build, { id: 'third', canonical_history: '{bad json' }).json;
  const third = run(validate, { error: 'provider failure' }, badContext).json;
  assert.deepEqual(JSON.parse(JSON.stringify([first, second, third])), [
    { followup_id: 'first', result: 'SKIP' },
    { followup_id: 'second', result: 'SEND', body: '¿Quieres continuar con tus comidas?' },
    { followup_id: 'third', result: 'SKIP', validation_reason: 'invalid_proactive_context' },
  ]);
});

test('Ticket 98G resolves the paired follow-up for normal and continue-on-fail OpenAI items', () => {
  const contexts = [{ followup_id: 'customer-a', force_skip: null }, { followup_id: 'customer-b', force_skip: null }];
  const success = runPairedValidator({ ...response('{"result":"SEND","body":"¿Cómo te fue?"}'), pairedItem: { item: 1 } }, contexts);
  const continuedFailure = runPairedValidator({ error: 'OpenAI timeout', pairedItem: { item: 0 } }, contexts);
  assert.deepEqual(JSON.parse(JSON.stringify([success, continuedFailure])), [
    { json: { followup_id: 'customer-b', result: 'SEND', body: '¿Cómo te fue?' } },
    { json: { followup_id: 'customer-a', result: 'SKIP', validation_reason: 'invalid_or_ambiguous_openai_response' } },
  ]);
});

test('Ticket 98G uses per-item execution through generation, validation, and delivery assertion', () => {
  for (const name of ['Build Follow-up Context', 'Validate Proactive Result', 'Assert Proactive Accepted']) assert.equal(node(name).parameters.mode, 'runOnceForEachItem');
  const generator = node('Generate Proactive Follow-up');
  assert.equal(generator.continueOnFail, true);
  assert.equal(generator.onError, 'continueRegularOutput');
  assert.match(node('Build Follow-up Context').parameters.jsCode, /\$json/u);
  assert.doesNotMatch(node('Build Follow-up Context').parameters.jsCode, /\$input\.first/u);
  assert.match(node('Validate Proactive Result').parameters.jsCode, /const raw=\$json/u);
  assert.doesNotMatch(node('Validate Proactive Result').parameters.jsCode, /\$input\.first/u);
  assert.doesNotMatch(node('Build Follow-up Context').parameters.jsCode, /return \[\{/u);
  assert.doesNotMatch(node('Validate Proactive Result').parameters.jsCode, /return \[\{/u);
  assert.doesNotMatch(node('Assert Proactive Accepted').parameters.jsCode, /return \[\{/u);
  assert.equal(workflow.connections['Route Proactive Result'].main[1][0].node, 'Finalize Proactive Skip');
  assert.equal(workflow.connections['Route Proactive Result'].main[0][0].node, 'Reserve Proactive Outbound');
  assert.match(node('Begin Proactive Dispatch').parameters.options.queryReplacement, /followup_id/u);
  assert.match(node('Reserve Proactive Outbound').parameters.query, /finalize_whatsapp_proactive_followup/u);
});
