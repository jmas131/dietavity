'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { PRIVATE_PATH, EVENTS, API_VERSION, validHint } = require('../lib/stripe-sandbox-ingress');

const name = 'Dietavity Private Sandbox Wake (Ticket 97B.3C)';
const receive = 'Receive Private Hint';
const accept = 'Validate and Acknowledge';

// Transport projection only. Omit the entire A2 worker, including its native
// subscription, wake SQL, schedules, credentials and error workflow.
function buildReceiver(worker) {
  const triggers = worker.nodes.filter(node => node.type === 'n8n-nodes-base.stripeTrigger');
  const [trigger] = triggers;
  if (worker.active !== false || triggers.length !== 1 || trigger.parameters.apiVersion !== API_VERSION
    || JSON.stringify(trigger.parameters.events) !== JSON.stringify(EVENTS)) {
    throw Error('Unexpected sandbox subscription contract');
  }

  const jsCode = [
    validHint.toString(),
    'const { headers, body } = $input.first().json;',
    'if (headers?.["content-type"] !== "application/json" ||',
    '    !/^[a-f0-9]{64}$/.test(headers["x-wa97-token"] || "") ||',
    '    !validHint(body, ' + JSON.stringify(EVENTS) + ')) throw Error("Invalid private hint");',
    'return [{ json: { accepted: true } }];',
  ].join('\n');
  return {
    name, active: false, pinData: {},
    settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none',
      saveExecutionProgress: false, saveManualExecutions: false },
    nodes: [
      {
        name: receive, id: 'wa97-private-hint', type: 'n8n-nodes-base.webhook', typeVersion: 2.1,
        position: [0, 0], webhookId: '672f627e-6d42-4710-874e-211fe8ab8283',
        parameters: { httpMethod: 'POST', path: PRIVATE_PATH, authentication: 'headerAuth',
          responseMode: 'lastNode', responseData: 'firstEntryJson', options: {} },
        credentials: { httpHeaderAuth: { name: 'WA97 Private Sandbox Header' } },
      },
      {
        name: accept, id: 'wa97-validate-hint', type: 'n8n-nodes-base.code', typeVersion: 2,
        position: [240, 0], parameters: { jsCode },
      },
    ],
    connections: { [receive]: { main: [[{ node: accept, type: 'main', index: 0 }]] } },
  };
}

if (require.main === module) {
  const worker = require('../n8n/Dietavity WhatsApp Payments (Ticket 97B.3B).json');
  fs.writeFileSync(path.join(__dirname, '../n8n', name + '.json'), JSON.stringify(buildReceiver(worker), null, 2) + '\n');
}
module.exports = { buildReceiver };
