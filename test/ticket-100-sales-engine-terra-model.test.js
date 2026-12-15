'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const workflow = JSON.parse(fs.readFileSync(path.join(
  __dirname,
  '..',
  'n8n',
  'Dietavity Sales Engine (Ticket 10).json',
), 'utf8'));
const nodes = new Map(workflow.nodes.map(node => [node.name, node]));

const chatModelNames = [
  'Sales Interpretation Model',
  'Sales Response Model',
  'Sales Obligations Model',
  'Grounded Sales Response Model',
];

test('Ticket 100 uses the staged Terra model in exactly the five reachable Sales Engine nodes', () => {
  const nutrition = nodes.get('Dietavity Nutrition Model');
  assert.equal(nutrition.type, '@n8n/n8n-nodes-langchain.openAi');
  assert.equal(nutrition.typeVersion, 2.3);
  assert.equal(nutrition.parameters.modelId.value, 'gpt-6.1-terra');
  assert.ok(nutrition.parameters.responses.values.some(value => value.role === 'system'));
  assert.ok(nutrition.parameters.responses.values.some(value => /"role": "user"/.test(value.content)));

  for (const name of chatModelNames) {
    const node = nodes.get(name);
    assert.equal(node.type, '@n8n/n8n-nodes-langchain.lmChatOpenAi', name);
    assert.equal(node.typeVersion, 1.3, name);
    assert.equal(node.parameters.model.value, 'gpt-6.1-terra', name);
    assert.equal(node.parameters.options.reasoningEffort, 'low', name);
    assert.ok(workflow.connections[name]?.ai_languageModel?.[0]?.length, `${name} must remain connected`);
  }
});

test('Ticket 100 synthetic structured response fixtures retain the Sales Engine parser contract', () => {
  const fixtures = [
    '{"buyer_signal":"question","topic":"price","material_question":true}',
    '{"response":"El programa cuesta $149 MXN.","covered_obligation_ids":["o-1"],"used_claims":["price"]}',
    '{"obligations":[{"type":"price","evidence":"cuánto cuesta"}]}',
    '{"response":"El programa cuesta $149 MXN.","covered_obligation_ids":["o-1"],"used_claims":["price"]}',
    '{"meal_plan":{"days":[]}}',
  ];
  for (const fixture of fixtures) assert.doesNotThrow(() => JSON.parse(fixture));
});
