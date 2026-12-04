'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const test = require('node:test');

const workflow = require('../n8n/Dietavity WhatsApp Proactive Follow-up (Ticket 98).json');
const node = name => workflow.nodes.find(value => value.name === name);
const validator = node('Validate Proactive Result').parameters.jsCode;

function validate(raw) {
  return vm.runInNewContext('(() => {\n' + validator + '\n})()', {
    $input: { first: () => ({ json: raw }) },
    $: name => {
      assert.equal(name, 'Build Follow-up Context');
      return { item: { json: { followup_id: 'followup-98d' } } };
    },
    JSON, Object, Array, String, Symbol,
  });
}

const response = text => ({
  output: [{
    type: 'message', status: 'completed', role: 'assistant',
    content: [{ type: 'output_text', text }],
  }],
});

test('Ticket 98D parses the actual completed OpenAI Responses output shape', () => {
  const result = validate(response('{"result":"SEND","body":"¿Te sirvió la idea que vimos?"}'));
  assert.deepEqual(JSON.parse(JSON.stringify(result)), [{ json: { followup_id: 'followup-98d', result: 'SEND', body: '¿Te sirvió la idea que vimos?' } }]);
});

test('Ticket 98D rejects malformed, ambiguous, and arbitrary prose as durable SKIP', () => {
  for (const raw of [
    response('una receta detallada de quesadillas'),
    { output: response('{"result":"SEND","body":"hola"}').output.concat(response('{"result":"SKIP"}').output) },
    { output: [] },
    response('{"result":"SEND","body":"https://example.test"}'),
  ]) assert.equal(validate(raw)[0].json.result, 'SKIP');
});

test('Ticket 98D accepts only exact SKIP or bounded SEND objects', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(validate(response('{"result":"SKIP"}')))), [{ json: { followup_id: 'followup-98d', result: 'SKIP' } }]);
  assert.equal(validate(response('{"result":"SKIP","body":"no"}'))[0].json.result, 'SKIP');
  assert.equal(validate(response('{"result":"SEND","body":"x","extra":true}'))[0].json.result, 'SKIP');
});

test('Ticket 98D blocks JavaScript word-boundary commercial terms but permits ordinary check-ins', () => {
  for (const term of ['precio', 'pagar', 'descuento']) {
    assert.equal(validate(response(JSON.stringify({ result: 'SEND', body: `¿Quieres hablar del ${term}?` })))[0].json.result, 'SKIP');
  }
  assert.deepEqual(JSON.parse(JSON.stringify(validate(response('{"result":"SEND","body":"¿Te sirvió la idea que vimos?"}')))), [{ json: { followup_id: 'followup-98d', result: 'SEND', body: '¿Te sirvió la idea que vimos?' } }]);
});

test('Ticket 98D configures JSON output and a non-repetitive check-in prompt', () => {
  const generator = node('Generate Proactive Follow-up');
  const prompt = generator.parameters.responses.values[0].content;
  assert.equal(generator.parameters.options.responseFormat, 'json_object');
  for (const phrase of ['never repeat', 'Never send an unsolicited recipe', 'at most one easy question', 'return SKIP']) assert.match(prompt, new RegExp(phrase, 'iu'));
  assert.match(validator, /output_text/u);
  assert.match(validator, /validation_reason/u);
});
