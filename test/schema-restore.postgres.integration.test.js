'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');

const url = process.env.LOCAL_SUPABASE_SCHEMA_RESTORE_DB_URL;
const disposable = process.env.DIETAVITY_SCHEMA_RESTORE_DISPOSABLE === '1';
const psql = process.env.DIETAVITY_PSQL_BIN || 'psql';
const schema = path.join(__dirname, '..', 'database', 'schema.sql');

function loopbackDatabaseUrl(value) {
  try {
    const parsed = new URL(value);
    return ['postgres:', 'postgresql:'].includes(parsed.protocol)
      && ['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname);
  } catch {
    return false;
  }
}

function run(args) {
  return spawnSync(psql, args, { encoding: 'utf8' });
}

test('schema snapshot restores in an explicitly disposable local Supabase-compatible database', {
  skip: !url || !disposable
    ? 'LOCAL_SUPABASE_SCHEMA_RESTORE_DB_URL and DIETAVITY_SCHEMA_RESTORE_DISPOSABLE=1 are required'
    : false,
}, () => {
  assert.equal(loopbackDatabaseUrl(url), true, 'refuses a non-loopback schema restore database URL');

  const probe = run([url, '-X', '-v', 'ON_ERROR_STOP=1', '-Atqc', 'SELECT 1']);
  assert.equal(probe.status, 0,
    `local schema restore database unavailable; start disposable local Supabase and verify LOCAL_SUPABASE_SCHEMA_RESTORE_DB_URL:\n${probe.stderr}`);

  const prerequisite = run([url, '-X', '-v', 'ON_ERROR_STOP=1', '-c', 'CREATE EXTENSION IF NOT EXISTS btree_gist;']);
  assert.equal(prerequisite.status, 0,
    `could not install required btree_gist prerequisite in the disposable restore database:\n${prerequisite.stderr}`);

  const restore = run([url, '-X', '-v', 'ON_ERROR_STOP=1', '-f', schema]);
  assert.equal(restore.status, 0, `schema SQL restore failed:\n${restore.stderr}`);
});
