'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { PRIVATE_PATH, EVENTS, validHint } = require('../lib/stripe-sandbox-ingress');

const name = 'Dietavity Private Sandbox Wake (Ticket 97B.3C)';
const receive = 'Receive Private Hint';
const accept = 'Validate and Acknowledge';

// The disconnected A3.2 artifact and the worker share one authenticated
// webhook and validator. Only the worker passes the validated Session to SQL.
function receiverNodes(connected) {
  const y = connected ? -300 : 0;
  const jsCode = [
    validHint.toString(),
    'const { headers, body } = $input.first().json;',
    'if (headers?.["content-type"] !== "application/json" ||',
    '    !/^[a-f0-9]{64}$/.test(headers["x-wa97-token"] || "") ||',
    '    !validHint(body, ' + JSON.stringify(EVENTS) + ')) throw Error("Invalid private hint");',
    connected ? 'return [{ json: { session_id: body.session_id } }];'
      : 'return [{ json: { accepted: true } }];',
  ].join('\n');
  return [
    {
      name: receive, id: 'wa97-private-hint', type: 'n8n-nodes-base.webhook', typeVersion: 2.1,
      position: [0, y], webhookId: '672f627e-6d42-4710-874e-211fe8ab8283',
      parameters: { httpMethod: 'POST', path: PRIVATE_PATH, authentication: 'headerAuth',
        responseMode: 'lastNode', responseData: 'firstEntryJson', options: {} },
      credentials: { httpHeaderAuth: { name: 'WA97 Private Sandbox Header' } },
    },
    {
      name: connected ? 'Validate Private Hint' : accept, id: 'wa97-validate-hint', type: 'n8n-nodes-base.code', typeVersion: 2,
      position: [240, y], parameters: { jsCode },
    },
  ];
}

function buildReceiver() {
  return {
    name, active: false, pinData: {},
    settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none',
      saveExecutionProgress: false, saveManualExecutions: false },
    nodes: receiverNodes(false),
    connections: { [receive]: { main: [[{ node: accept, type: 'main', index: 0 }]] } },
  };
}

if (require.main === module) {
  fs.writeFileSync(path.join(__dirname, '../n8n', name + '.json'), JSON.stringify(buildReceiver(), null, 2) + '\n');
}
module.exports = { buildReceiver, receiverNodes };
