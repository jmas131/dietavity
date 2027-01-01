// Standalone PG17 catalog regression. No connection string, sandbox or migrations.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { PGlite } = await import(pathToFileURL(resolve(process.argv[2])));
const db = new PGlite('memory://');
const bindings = readFileSync(new URL('./bindings.sql', import.meta.url), 'utf8');
// Use the actual two rejection predicates so the fixture cannot pass on a corrected copy.
const start = bindings.indexOf('OR EXISTS (SELECT FROM pg_class c WHERE relnamespace=');
const end = bindings.indexOf('OR has_function_privilege(', start);
assert.ok(start > 0 && end > start);
const predicates = bindings.slice(start, end).trim().split(/^\s*OR EXISTS /m).filter(Boolean);
assert.equal(predicates.length, 2);
const [tableCheck, sequenceCheck] = predicates.map(body => 'EXISTS ' + body);
assert.match(sequenceCheck, /CASE WHEN relkind='S' THEN has_sequence_privilege/);

async function check(label, tableViolation, sequenceViolation, salesUsage = true) {
  const { rows } = await db.query(`
    SELECT ${tableCheck} AS table_violation, ${sequenceCheck} AS sequence_violation,
           has_sequence_privilege('wa97c1_sales',to_regclass('public.fixture_seq')::oid,'USAGE') AS sales_usage
    FROM (VALUES ('wa97c1_worker'::text)) AS roles(worker)`);
  assert.deepEqual(rows, [{ table_violation: tableViolation,
    sequence_violation: sequenceViolation, sales_usage: salesUsage }], label);
  console.log('PASS', label);
}

try {
  const { rows: [version] } = await db.query('SHOW server_version');
  console.log('PostgreSQL', version.server_version);
  assert.match(version.server_version, /^17\./);
  await db.exec(`
    CREATE ROLE wa97c1_worker NOLOGIN NOINHERIT;
    CREATE ROLE wa97c1_sales NOLOGIN NOINHERIT;
    CREATE TABLE public.authorized_action_executions (id integer PRIMARY KEY);
    CREATE TABLE public.messages (body text);
  `);
  await assert.rejects(
    db.query("SELECT has_sequence_privilege('wa97c1_worker','public.authorized_action_executions','USAGE')"),
    /is not a sequence/);
  await check('ordinary tables and primary index only', false, false, null);
  await db.exec(`
    CREATE SEQUENCE public.fixture_seq;
    REVOKE ALL ON SEQUENCE public.fixture_seq FROM PUBLIC;
    GRANT USAGE ON SEQUENCE public.fixture_seq TO wa97c1_sales;
  `);
  await check('Sales USAGE permitted, worker has no grants', false, false);
  for (const privilege of ['SELECT','USAGE','UPDATE']) {
    await db.exec(`GRANT ${privilege} ON SEQUENCE public.fixture_seq TO wa97c1_worker`);
    await check('deny worker sequence ' + privilege, false, true);
    await db.exec(`REVOKE ${privilege} ON SEQUENCE public.fixture_seq FROM wa97c1_worker`);
  }
  await db.exec('GRANT USAGE ON SEQUENCE public.fixture_seq TO PUBLIC');
  await check('deny implicit worker USAGE through PUBLIC', false, true);
  await db.exec('REVOKE USAGE ON SEQUENCE public.fixture_seq FROM PUBLIC');
  await db.exec('GRANT SELECT ON public.messages TO wa97c1_worker');
  await check('deny worker table SELECT', true, false);
  await db.exec('REVOKE SELECT ON public.messages FROM wa97c1_worker');
  await db.exec('GRANT UPDATE (body) ON public.messages TO wa97c1_worker');
  await check('deny worker column-only UPDATE', true, false);
  await db.exec('REVOKE UPDATE (body) ON public.messages FROM wa97c1_worker');
  await check('clean effective ACL after revokes', false, false);
} finally {
  await db.close();
}
