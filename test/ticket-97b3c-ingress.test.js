'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { IncomingMessage, ServerResponse } = require('node:http');
const { Socket } = require('node:net');
const { EventEmitter, once } = require('node:events');
const { Readable } = require('node:stream');
const { readFileSync } = require('node:fs');
const express = require('express');
const { webhooks } = require('stripe');
const { mountStripeSandboxIngress, ROUTE, handoff, PRIVATE_PATH, EVENTS, API_VERSION } = require('../lib/stripe-sandbox-ingress');
const { createGlobalJsonBodyParser, createV4JsonBodyParser, V4_RESOLVE_PATH } = require('../lib/conversation-engine-v4/transport');
const { buildReceiver, receiverNodes } = require('../scripts/generate-ticket-97b3c-receiver');
const receiver = require('../n8n/Dietavity Private Sandbox Wake (Ticket 97B.3C).json');
const worker = require('../n8n/Dietavity WhatsApp Payments (Ticket 97B.3B).json');

const secret = () => 'whsec_' + randomBytes(24).toString('hex');
const env = {
  WA97_STRIPE_INGRESS: 'sandbox', WA97_SANDBOX_SIGNING_SECRET: secret(),
  WA97_SANDBOX_ACCOUNT: 'acct_synthetic', WA97_SANDBOX_HANDOFF_TOKEN: randomBytes(32).toString('hex'),
};
function fixture(type = EVENTS[0]) {
  return { object: 'event', id: 'evt_123', livemode: false, api_version: API_VERSION, type,
    data: { object: { id: 'cs_test_123', object: 'checkout.session', livemode: false,
      payment_status: 'paid', metadata: { ignored: 'á' } } } };
}
function sign(payload, timestamp = Math.floor(Date.now() / 1000), key = env.WA97_SANDBOX_SIGNING_SECRET) {
  return webhooks.generateTestHeaderString({ payload, timestamp, secret: key });
}

async function harness(t, fail = false) {
  const binding = { ...env };
  const calls = [];
  const app = express();
  mountStripeSandboxIngress(app, binding, async (hint, token) => {
    assert.equal(token, env.WA97_SANDBOX_HANDOFF_TOKEN);
    calls.push(hint);
    if (fail) throw Error('synthetic receiver unavailable');
  });
  app.use(createGlobalJsonBodyParser());
  app.post('/ordinary', (req, res) => res.sendStatus(200));
  app.post(V4_RESOLVE_PATH, createV4JsonBodyParser(), (req, res) => res.sendStatus(200));
  app.use((error, req, res, next) => res.sendStatus(error.status || 500));
  async function post(body, signature = sign(body), headers = {}, path = ROUTE) {
    const req = new IncomingMessage(new Socket());
    req.method = 'POST';
    req.url = path;
    req.headers = { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)),
      ...(signature ? { 'stripe-signature': signature } : {}), ...headers };
    req.push(Buffer.from(body));
    req.push(null);
    req.complete = true;
    const res = new ServerResponse(req);
    // Run real Express middleware with no network listener or external requests.
    const finished = once(res, 'finish');
    res.end = () => res.emit('finish');
    app.handle(req, res);
    await finished;
    return res.statusCode;
  }
  return { binding, calls, post };
}

test('closed by default and unavailable on absent, blank, malformed or unreadable bindings', async t => {
  const { binding, calls, post } = await harness(t);
  const body = JSON.stringify(fixture());
  for (const flag of [undefined, 'true', 'live', '']) {
    binding.WA97_STRIPE_INGRESS = flag;
    assert.equal(await post(body), 404);
  }
  Object.assign(binding, env);
  for (const field of ['WA97_SANDBOX_SIGNING_SECRET', 'WA97_SANDBOX_ACCOUNT', 'WA97_SANDBOX_HANDOFF_TOKEN']) {
    for (const value of [undefined, '', ' ', 'wrong', env[field] + ' ']) {
      binding[field] = value;
      assert.equal(await post(body), 503);
    }
    binding[field] = env[field];
  }
  Object.defineProperty(binding, 'WA97_SANDBOX_SIGNING_SECRET', { get() { throw Error('unavailable'); } });
  assert.equal(await post(body), 503);
  assert.deepEqual(calls, []);
});

test('raw SDK verification rejects modified bytes, wrong keys, invalid timestamps and malformed payloads before dispatch', async t => {
  const { calls, post } = await harness(t);
  const body = JSON.stringify(fixture());
  const now = Math.floor(Date.now() / 1000);
  for (const header of ['', 'invalid', sign(body, now, secret()), sign(body, now - 301),
    sign(body, now + 600), sign(body + ' '), sign(body) + ',t=' + now,
    sign(body).replace('v1=', 'v0=')]) assert.equal(await post(body, header), 401);
  for (const invalid of ['{', 'null', '[]', '', '\ufeff' + body]) {
    assert.equal(await post(invalid, sign(invalid)), 400);
  }
  assert.equal(await post(body, sign(body), { 'content-encoding': 'gzip' }), 415);
  assert.equal(await post(body, sign(body), { 'content-type': 'text/plain' }), 415);
  assert.equal(await post(body, sign(body), {}, ROUTE + '/'), 404);
  assert.equal(await post(body, sign(body), {}, ROUTE + '?url=other'), 404);
  assert.equal(await post(Buffer.concat([Buffer.from(body), Buffer.from([255])]), sign(body)), 400);
  assert.equal(await post(' '.repeat(65537)), 413);
  assert.deepEqual(calls, []);
});

test('signed events enforce direct sandbox snapshot, version, account and exact kind, type and ID constraints', async t => {
  const { calls, post } = await harness(t);
  for (const patch of [{ type: '*' }, { type: 'payment_intent.succeeded' }, { object: 'checkout.session' },
    { api_version: null }, { api_version: API_VERSION + 'x' }, { livemode: true }, { livemode: 0 },
    { account: 'acct_foreign' }, { account: null }, { context: 'organization' }, { data: null },
    { id: 'evt_' + 'a'.repeat(129) }, { id: ['evt_1'] }, { id: 'other' }]) {
    assert.equal(await post(JSON.stringify({ ...fixture(), ...patch })), 400);
  }
  for (const patch of [{ object: 'charge' }, { livemode: true }, { livemode: null }, { id: 'cs_live_A' },
    { id: 'cs_test_' }, { id: 'cs_test_' + 'a'.repeat(193) }, { id: 'cs_test_x?redirect' }]) {
    const event = fixture();
    Object.assign(event.data.object, patch);
    assert.equal(await post(JSON.stringify(event)), 400);
  }
  assert.deepEqual(calls, []);
});

test('three allowed types, duplicates and reordering reach only the counting sink with exactly three fields', async t => {
  const { calls, post } = await harness(t);
  assert.deepEqual(EVENTS, ['checkout.session.completed','checkout.session.async_payment_succeeded',
    'checkout.session.async_payment_failed']);
  assert.equal(API_VERSION, '2026-07-29.dahlia');
  const ordered = [EVENTS[2], EVENTS[0], EVENTS[0], EVENTS[1]];
  for (const type of ordered) {
    const event = fixture(type);
    if (type === EVENTS[1]) event.account = env.WA97_SANDBOX_ACCOUNT;
    const body = JSON.stringify(event, null, 2) + ' '.repeat(35000);
    assert.equal(await post(body, sign(body), { 'x-wa97-token': 'untrusted', authorization: 'ignored' }), 200);
  }
  assert.deepEqual(calls, ordered.map(type => ({ event_id: 'evt_123', type, session_id: 'cs_test_123' })));
  assert.equal(await post(JSON.stringify('a'.repeat(34000)), '', {}, '/ordinary'), 413);
  assert.equal(await post(JSON.stringify({ text: 'a'.repeat(34000) }), '', {}, V4_RESOLVE_PATH), 200);
});

test('private failure is retryable and never acknowledged or retried inline', async t => {
  const { calls, post } = await harness(t, true);
  assert.equal(await post(JSON.stringify(fixture())), 503);
  assert.equal(calls.length, 1);
});

test('inactive private receiver authenticates before Code, rechecks the exact projection and terminates without SQL', () => {
  assert.deepEqual(receiver, buildReceiver());
  assert.deepEqual(worker.nodes[0].parameters, receiver.nodes[0].parameters);
  assert.deepEqual(worker.nodes[0].credentials, receiver.nodes[0].credentials);
  assert.deepEqual(worker.nodes.slice(0,2), receiverNodes(true));
  assert.equal(receiver.active, false);
  assert.deepEqual(receiver.nodes.map(node => node.type), ['n8n-nodes-base.webhook', 'n8n-nodes-base.code']);
  const [hook, code] = receiver.nodes;
  assert.equal(hook.parameters.authentication, 'headerAuth');
  assert.equal(hook.parameters.httpMethod, 'POST');
  assert.equal(hook.parameters.path, PRIVATE_PATH);
  assert.equal(hook.parameters.responseMode, 'lastNode');
  assert.ok(hook.credentials.httpHeaderAuth.name);
  assert.equal(receiver.connections[hook.name].main[0][0].node, code.name);
  assert.equal(receiver.connections[code.name], undefined);
  assert.doesNotMatch(JSON.stringify(receiver), /wake_wa_checkout|stripeTrigger|postgres|errorWorkflow|httpRequest/);
  const run = new Function('$input', code.parameters.jsCode);
  const expected = env.WA97_SANDBOX_HANDOFF_TOKEN;
  const headers = { 'content-type': 'application/json', 'x-wa97-token': expected };
  const hint = { event_id: 'evt_123', type: EVENTS[0], session_id: 'cs_test_123' };
  const invoke = (body, headers) => run({ first: () => ({ json: { headers, body } }) });
  assert.throws(() => invoke(hint, {}));
  for (const bad of [null, {}, { ...hint, extra: true }, { ...hint, session_id: 'cs_live_x' },
    { ...hint, type: '*' }, { ...hint, event_id: 'x' }]) assert.throws(() => invoke(bad, headers));
  for (const type of EVENTS) assert.deepEqual(invoke({ ...hint, type }, headers), [{ json: { accepted: true } }]);
});

test('fixed HTTPS hop sends only private auth and JSON and requires a bounded explicit acceptance', async () => {
  const hint = { event_id: 'evt_123', type: EVENTS[0], session_id: 'cs_test_123' };
  const token = env.WA97_SANDBOX_HANDOFF_TOKEN;
  const requests = [];
  function mock(status, reply) {
    return (options, respond) => {
      const req = new EventEmitter();
      req.end = body => {
        requests.push({ options, body });
        if (!status) return req.emit('error', Error('offline'));
        const response = Readable.from([Buffer.from(reply)]);
        response.statusCode = status;
        response.complete = true;
        respond(response);
      };
      return req;
    };
  }
  const ack = '{"accepted":true}';
  await handoff(hint, token, mock(200, ack));
  for (const [status, reply] of [[302, ack], [401, ack], [200, ''], [200, 'a'.repeat(129)], [0, '']]) {
    await assert.rejects(handoff(hint, token, mock(status, reply)));
  }
  assert.equal(requests.length, 6);
  for (const { options, body } of requests) {
    assert.equal(options.hostname, 'n8n-wa97.internal');
    assert.equal(options.path, '/webhook/' + PRIVATE_PATH);
    assert.equal(options.method, 'POST');
    assert.equal(options.rejectUnauthorized, true);
    assert.ok(options.signal);
    assert.deepEqual(options.headers, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body),
      'x-wa97-token': token });
    assert.deepEqual(JSON.parse(body), hint);
  }
  const server = readFileSync(require.resolve('../server'), 'utf8');
  assert.ok(server.indexOf('mountStripeSandboxIngress(app)') > 0 &&
    server.indexOf('mountStripeSandboxIngress(app)') < server.indexOf('app.use(createGlobalJsonBodyParser())'));
});
