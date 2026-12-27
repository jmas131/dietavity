'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');

const helper = path.resolve(__dirname, '../docs/TICKET-97B3C-MAC.py');
const data = '/var/lib/postgresql/data';
const env = [`PGDATA=${data}`, 'POSTGRES_USER=supabase_admin', 'PG_MAJOR=17'];
const image = 'sha256:' + 'a'.repeat(64);

// Check the requested fields and exercise the helper’s JSON parsing offline.
function inspectImage(config, os = 'linux', id = image) {
  return execFileSync('python3', ['-I', '-c', `
import runpy
import sys

inspect_image = runpy.run_path(sys.argv[1])['inspect_image']
reference = 'supabase/postgres@sha256:' + 'b' * 64

def fake_docker(*args):
    assert args == ('image', 'inspect', '--format', '[{{json .Id}},{{json .Os}},{{json .Config}}]', reference)
    return sys.stdin.read()

inspect_image.__globals__['docker'] = fake_docker
try:
    print(inspect_image(reference))
except SystemExit as error:
    print(error)
`, helper], { encoding: 'utf8', input: JSON.stringify([id, os, config]) }).trim();
}

for (const [name, fields] of Object.entries({
  absent: {},
  null: { Volumes: null },
  empty: { Volumes: {} },
  'PGDATA only': { Volumes: { [data]: {} } },
})) {
  test(`Mac PG17 image accepts ${name} Volumes`, () => {
    assert.equal(inspectImage({ Env: env, ...fields }), image);
  });
}

test('Mac image blocks unexpected mount declarations and malformed volume maps', () => {
  for (const Volumes of [{ '/other': {} }, { [data]: {}, '/other': {} }, [], false, '']) {
    assert.match(inspectImage({ Env: env, Volumes }), /^BLOCKED: unexpected image platform or extra volumes/);
  }
});

test('Missing Volumes preserves the Mac platform, image ID and PostgreSQL requirements', () => {
  assert.match(inspectImage({ Env: env }, 'windows'), /^BLOCKED:/);
  assert.match(inspectImage({ Env: env }, 'linux', null), /^BLOCKED:/);
  for (const config of [null, {}, { Env: null }, { Env: [null] }, { Env: env.slice(1) },
    { Env: [env[0]] }, { Env: [...env, 'PG_MAJOR=16'] }]) {
    assert.match(inspectImage(config), /^BLOCKED:/);
  }
});
