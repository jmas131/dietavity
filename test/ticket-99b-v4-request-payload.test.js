'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const express = require('express');
const { createConversationEngineV4 } = require('../lib/conversation-engine-v4/service');
const { createConversationEngineV4Handler } = require('../lib/conversation-engine-v4/internal-route');
const { buildRequest } = require('../lib/conversation-engine-v4/contracts');
const { V4_RESOLVE_PATH, GLOBAL_JSON_LIMIT, V4_JSON_LIMIT, createGlobalJsonBodyParser, createV4JsonBodyParser } = require('../lib/conversation-engine-v4/transport');

const MIB = 1024 * 1024;
const SECRET = 's'.repeat(32);
const UUID = '00000000-0000-4000-8000-000000000001';
const root = path.resolve(__dirname, '..');

function validRequest(overrides = {}) {
  return {
    request_id: UUID,
    session_id: 'session-v4',
    claimed_inbound_message_id: UUID,
    processing_order: 1,
    current_message: 'Tengo pollo y calabacitas.',
    canonical_history: [],
    durable_memory: { allergies: [], dietary_restrictions: [], preferences: [] },
    media_context: null,
    ...overrides,
  };
}

function maximumValidRequest(maximalText = '\u0800') {
  return validRequest({
    request_id: maximalText.repeat(160),
    session_id: maximalText.repeat(320),
    processing_order: Number.MAX_SAFE_INTEGER,
    current_message: maximalText.repeat(6000),
    canonical_history: Array.from({ length: 30 }, () => ({ role: 'assistant', text: maximalText.repeat(3000) })),
    durable_memory: Object.fromEntries(['allergies', 'dietary_restrictions', 'preferences'].map(key => [key, Array.from({ length: 30 }, () => maximalText.repeat(160))])),
    media_context: { kind: 'image', text: maximalText.repeat(1200) },
    commercial_episode: { feature_enabled: false, free_consumed: true, free_episode_inbound_id: UUID, grandfathered_trial_active: false, paid_active: false },
    original_episode_context: { episode_inbound_id: UUID, inbound_text: maximalText.repeat(6000), guidance_text: maximalText.repeat(4000) },
  });
}

function makeApp({ calls }) {
  const app = express();
  app.set('env', 'test');
  const engine = createConversationEngineV4({
    llmClient: {
      configuration: { model: 'test-model' },
      async generate() {
        calls.count += 1;
        return { response: 'Respuesta de prueba.', memory_updates: [] };
      },
    },
  });
  app.use(createGlobalJsonBodyParser());
  app.use(express.urlencoded({ extended: true, limit: GLOBAL_JSON_LIMIT, parameterLimit: 100 }));
  app.post(V4_RESOLVE_PATH, createV4JsonBodyParser(), createConversationEngineV4Handler({ engine, secretProvider: () => SECRET }));
  app.post('/internal/conversation-engine/v1/resolve', (_req, res) => res.status(200).json({ endpoint: 'v1' }));
  app.post('/internal/media-enrichment/v1/resolve', (_req, res) => res.status(200).json({ endpoint: 'media' }));
  app.post('/public-test', (_req, res) => res.status(200).json({ endpoint: 'public' }));
  app.use((error, _req, res, next) => error?.type === 'entity.too.large' ? res.status(413).json({ error: 'too_large' }) : next(error));
  return app;
}

async function request(app, route, payload, options = {}) {
  const secret = Object.hasOwn(options, 'secret') ? options.secret : SECRET;
  const method = options.method || 'POST';
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address();
    return await new Promise((resolve, reject) => {
      const headers = { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) };
      if (secret !== undefined) headers['x-dietavity-conversation-engine-secret'] = secret;
      const client = http.request({ host: '127.0.0.1', port, path: route, method, headers }, response => {
        const chunks = [];
        response.on('data', chunk => chunks.push(chunk));
        response.on('end', () => resolve({ status: response.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
      });
      client.on('error', reject);
      client.end(body);
    });
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test('Ticket 99B sizes well-formed and escaped-surrogate compact V4 payloads below one MiB', () => {
  const wellFormedBytes = Buffer.byteLength(JSON.stringify(maximumValidRequest()), 'utf8');
  assert.equal(wellFormedBytes, 368051);
  assert.equal(MIB - wellFormedBytes, 680525);

  const unpairedSurrogate = '\ud800';
  assert.equal(buildRequest(validRequest({ current_message: unpairedSurrogate })).current_message, unpairedSurrogate);
  assert.equal(Buffer.byteLength(JSON.stringify(unpairedSurrogate), 'utf8'), 8); // quotes plus six-byte \ud800 escape
  const conservativeBytes = Buffer.byteLength(JSON.stringify(maximumValidRequest(unpairedSurrogate)), 'utf8');
  assert.equal(conservativeBytes, 734291);
  assert.equal(MIB - conservativeBytes, 314285);
  assert.ok(conservativeBytes < MIB);
});

test('Ticket 99B accepts ordinary, over-32-KiB, and maximum valid V4 requests without a global-parser rejection', async () => {
  const calls = { count: 0 };
  const app = makeApp({ calls });
  const over32k = validRequest({ current_message: '\u0800'.repeat(6000), canonical_history: Array.from({ length: 2 }, () => ({ role: 'assistant', text: '\u0800'.repeat(3000) })) });
  const over32kBytes = Buffer.byteLength(JSON.stringify(over32k), 'utf8');
  assert.ok(over32kBytes > 16 * 1024);
  assert.ok(over32kBytes > 32 * 1024);
  const escaped = validRequest({ current_message: '"\\'.repeat(3000) });
  assert.match(JSON.stringify(escaped), /\\\\|\\"/);
  for (const payload of [validRequest(), over32k, escaped, maximumValidRequest(), maximumValidRequest('\ud800')]) {
    const result = await request(app, V4_RESOLVE_PATH, payload);
    assert.equal(result.status, 200);
  }
  assert.equal(calls.count, 5);
});

test('Ticket 99B rejects oversized or malformed JSON before the LLM and separately rejects invalid V4 contracts', async () => {
  const calls = { count: 0 };
  const app = makeApp({ calls });
  const oversized = JSON.stringify(validRequest({ current_message: 'x'.repeat(MIB) }));
  assert.ok(Buffer.byteLength(oversized, 'utf8') > MIB);
  assert.equal((await request(app, V4_RESOLVE_PATH, oversized)).status, 413);
  assert.equal((await request(app, V4_RESOLVE_PATH, '{"current_message":')).status, 400);
  const contractRejected = await request(app, V4_RESOLVE_PATH, validRequest({ unexpected: true }));
  assert.equal(contractRejected.status, 400);
  assert.deepEqual(JSON.parse(contractRejected.body), { error: 'invalid_request' });
  assert.equal(calls.count, 0);
});

test('Ticket 99B isolates only the exact V4 POST route and preserves authentication and global limits elsewhere', async () => {
  const calls = { count: 0 };
  const app = makeApp({ calls });
  assert.equal((await request(app, V4_RESOLVE_PATH, validRequest(), { secret: undefined })).status, 401);
  assert.equal((await request(app, V4_RESOLVE_PATH, validRequest(), { secret: 'wrong-secret' })).status, 401);
  const large = { data: 'x'.repeat(33 * 1024) };
  assert.equal((await request(app, `${V4_RESOLVE_PATH}/`, large)).status, 413);
  assert.equal((await request(app, V4_RESOLVE_PATH.toUpperCase(), large)).status, 413);
  assert.equal((await request(app, V4_RESOLVE_PATH, large, { method: 'PUT' })).status, 413);
  assert.equal((await request(app, V4_RESOLVE_PATH, large, { method: 'GET' })).status, 413);
  assert.equal((await request(app, '/internal/conversation-engine/v1/resolve', large)).status, 413);
  assert.equal((await request(app, '/internal/media-enrichment/v1/resolve', large)).status, 413);
  assert.equal((await request(app, '/public-test', large)).status, 413);
  assert.equal(calls.count, 0);

  const serverSource = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(serverSource, /app\.use\(createGlobalJsonBodyParser\(\)\);/);
  assert.match(serverSource, /app\.post\(V4_RESOLVE_PATH, createV4JsonBodyParser\(\), createConversationEngineV4Handler/);
});
