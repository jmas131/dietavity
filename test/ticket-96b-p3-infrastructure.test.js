'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const nginx = fs.readFileSync(path.join(root, 'deployment/nginx',
  'ticket76-conversation-engine-private.conf.template'), 'utf8');
const media = fs.readFileSync(path.join(root, 'lib/media-enrichment.js'), 'utf8');
const env = fs.readFileSync(path.join(root, '.env.example.text'), 'utf8');
const workflow = JSON.parse(fs.readFileSync(path.join(root, 'n8n',
  'Dietavity Sales Engine (Ticket 10).json'), 'utf8'));

function block(source, start) {
  const at = source.indexOf(start);
  assert.notEqual(at, -1, `${start} is required`);
  let depth = 0;
  for (let index = source.indexOf('{', at); index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    if (source[index] === '}' && --depth === 0) return source.slice(at, index + 1);
  }
  throw new Error(`unterminated ${start}`);
}

test('P3 media route is exact, authenticated, topology-gated, and fails closed without source evidence', () => {
  const route = block(nginx, '    location = /internal/media-enrichment/v1/resolve {');
  assert.match(route, /limit_except POST\s*\{\s*deny all;/);
  assert.match(route, /include \/etc\/nginx\/dietavity\/internal-media-enrichment-trusted-source\.conf;/);
  assert.doesNotMatch(route, /allow\s+172\.18\.0\.2;/);
  assert.doesNotMatch(route, /allow\s+all;/);
  assert.match(route, /proxy_pass http:\/\/127\.0\.0\.1:3000\/internal\/media-enrichment\/v1\/resolve;/);
  assert.match(route, /x-dietavity-conversation-engine-secret/);
  assert.match(route, /proxy_connect_timeout 5s;/);
  assert.match(route, /proxy_send_timeout 65s;/);
  assert.match(route, /proxy_read_timeout 65s;/);
  assert.match(nginx, /missing include makes nginx configuration validation fail closed/i);
});

test('P3 timeout envelope leaves n8n outside the media route and retains disabled defaults', () => {
  assert.match(media, /timeout: 15000/);
  assert.match(media, /timeout: 20000/);
  const call = workflow.nodes.find(node => node.name === 'Call Media Enrichment');
  assert.ok(call, 'Call Media Enrichment is required');
  assert.equal(call.parameters.options.timeout, 70000);
  for (const name of [
    'DIETAVITY_MEDIA_IMAGES_ENABLED=false',
    'DIETAVITY_MEDIA_IMAGES_PUBLIC_ENABLED=false',
    'DIETAVITY_MEDIA_AUDIO_ENABLED=false',
  ]) assert.ok(env.includes(name), name);
});
