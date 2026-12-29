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

// These tests inspect the restore stream and capture psql arguments with all external I/O stubbed. They never
// enter main(), run the Mac inventory or connect to a database.
function offline(source) {
  execFileSync('python3', ['-I', '-c', `
import re
import runpy
import subprocess
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

path = Path(sys.argv[1])
root = path.parents[1]
mac = runpy.run_path(str(path))
schema = (root / 'database/schema.sql').read_bytes()
${source}
`, helper], { stdio: 'pipe' });
}

test('A2 retirement preserves the exact 600-second cutoff with Docker nanoseconds and offsets', () => {
  offline(String.raw`
import ast

# Execute only the timestamp guard from the operator block. No Docker setup or retirement commands.
doc = (root / 'docs/TICKET-97B3C-SANDBOX-RUNBOOK.md').read_text()
source = doc.split("<<'RETIRE_A2'\n")[1].split('\nRETIRE_A2')[0]
tree = ast.parse(source)
tree.body = [node for node in tree.body if isinstance(node, (ast.Import, ast.ImportFrom))
             or isinstance(node, ast.FunctionDef) and node.name == 'check_lifetime']
scope = {'require': mac['require']}
exec(compile(tree, 'RETIRE_A2', 'exec'), scope)

def check_exit(finished, expected, started='2026-12-26T17:09:12.123456789Z'):
    try:
        scope['check_lifetime']({'StartedAt': started, 'FinishedAt': finished})
    except SystemExit as exc:
        assert str(exc) == 'BLOCKED: ' + expected, exc
    else:
        assert expected is None, finished

check_exit('2026-12-26T17:19:12.123456789Z', None)
check_exit('2026-12-26T17:19:12.123456788Z', 'early exit')
check_exit('2026-12-26T11:19:12.123456790-06:00', None)
check_exit('2026-12-26T18:19:12.123456788+01:00', 'early exit')
check_exit('2026-12-26T17:19:12Z', None, '2026-12-26T17:09:12.000Z')
check_exit('2026-12-26T17:19:12.1234567890Z', 'unexpected Docker timestamp')
check_exit('2026-12-26T17:19:12.123456789', 'unexpected Docker timestamp')
`);
});

test('97B.3C accounts for the pinned owners, grantees, extensions and sole sandbox role', () => {
  offline(String.raw`
bootstrap = mac['BOOTSTRAP']
text = schema.decode()
stock = {'supabase_admin','postgres','pgbouncer','supabase_auth_admin','supabase_storage_admin',
         'dashboard_user','service_role','anon','authenticated'}
owner = 'supabase_realtime_admin'
audit = {'twilio_ledger_audit_view_owner','twilio_ledger_auditor'}
assert set(re.findall(r'^ALTER .* OWNER TO (\w+);', text, re.M)) == {
    owner,'supabase_admin','postgres','pgbouncer','supabase_auth_admin','supabase_storage_admin'}
assert set(re.findall(r'^\s*CREATE ROLE (\w+)', text, re.M)) == audit
assert set(re.findall(r'^ALTER DEFAULT PRIVILEGES FOR ROLE (\w+)', text, re.M)) <= stock
assert 'ALTER TYPE realtime.action OWNER TO '+owner+';' in text
assert set(re.findall(r'CREATE ROLE (\w+)',bootstrap)) == {owner}
attrs = re.search('CREATE ROLE '+owner+' ([^;]+);',bootstrap).group(1).split()
assert set(attrs) == {'NOLOGIN','NOINHERIT','NOSUPERUSER','NOCREATEDB','NOCREATEROLE','NOREPLICATION','NOBYPASSRLS'}
assert 'IF NOT EXISTS (SELECT FROM pg_roles' in bootstrap
assert 'pg_auth_members' in bootstrap and 'rolbypassrls' in bootstrap
assert not re.search(r'\b(?:GRANT|ALTER ROLE|CREATE USER|SET ROLE|BYPASSRLS|SUPERUSER|LOGIN)\b',bootstrap)
assert all("'"+role+"'" in bootstrap for role in stock | audit)
extensions = set(re.findall(r'CREATE EXTENSION IF NOT EXISTS "?([\w-]+)',text))
assert extensions == {'pg_stat_statements','pgcrypto','uuid-ossp','supabase_vault'}
assert all("'"+ext+"'" in bootstrap for ext in extensions | {'btree_gist'})
assert 'CREATE EXTENSION btree_gist WITH SCHEMA public;' in bootstrap
assert 'pg_available_extensions' in bootstrap and 'pg_database_owner' in bootstrap
`);
});

test('97B.3C preserves every source byte except reviewed wrapper statements in the stream', () => {
  offline(String.raw`
# Exercise the exact A1 schema from its immutable source. The pinned
# restore helper must refuse the newer application snapshot.
try:
    mac['restore_stream'](root)
except SystemExit as exc:
    assert 'unexpected transaction control in pinned stream' in str(exc), exc
else:
    raise AssertionError('A1 accepted a new transaction boundary')
schema = subprocess.check_output(['git','show',mac['PIN']+':database/schema.sql'], cwd=root)
expected = schema
for name in mac['MIGRATIONS']:
    migration = (root / 'database/migrations' / name).read_bytes()
    assert schema.count(migration) == 1
    expected = expected.replace(migration, b'      \n' + migration[7:-8] + b'       \n')
assert (root / 'database/schema.sql').read_bytes().startswith(schema.split(b'\\unrestrict ')[0].rstrip())
with tempfile.TemporaryDirectory() as temp:
    scratch = Path(temp)
    (scratch / 'database/migrations').mkdir(parents=True)
    for name in mac['MIGRATIONS']:
        (scratch / 'database/migrations' / name).write_bytes((root / 'database/migrations' / name).read_bytes())
    (scratch / 'database/schema.sql').write_bytes(schema)
    stream = mac['restore_stream'](scratch)
    assert stream == expected and stream.splitlines()[277] == b'ALTER TYPE realtime.action OWNER TO supabase_realtime_admin;'
    assert stream.count(b'\n') == schema.count(b'\n')
    assert stream.count(b'\\restrict ') == stream.count(b'\\unrestrict ') == 1
    assert (scratch / 'database/schema.sql').read_bytes() == schema
    for bad in [schema + b'\nCOMMIT;\n', schema + migration, schema.replace(migration, b'')]:
        (scratch / 'database/schema.sql').write_bytes(bad)
        try:
            mac['restore_stream'](scratch)
        except SystemExit:
            continue
        raise AssertionError('accepted an unreviewed transaction or migration')
`);
});

test('97B.3C uses one guarded transaction, checks both gates and redacts failure details', () => {
  offline(String.raw`
with tempfile.TemporaryDirectory() as temp:
    for phase, line, expected in [
        ('', 'ERROR:  P0001: missing image roles: dashboard_user', 'prerequisites SQLSTATE P0001'),
        ('wa97c:schema\n', 'psql:<stdin>:278: ERROR:  42704: private details', 'schema SQLSTATE 42704 schema.sql:278'),
        ('wa97c:schema\nwa97c:verify\n', 'ERROR:  P0001: private details', 'validation/commit SQLSTATE P0001'),
    ]:
        folder = Path(temp) / expected.split()[0]
        folder.mkdir(parents=True)
        def capture(cmd, **kwargs):
            assert cmd.count('--single-transaction') == 1 and 'ON_ERROR_STOP=1' in cmd
            assert cmd.index(mac['BOOTSTRAP']) < cmd.index('-f') < cmd.index(mac['VERIFY'])
            assert args_marker in cmd[cmd.index('-c') + 1] and 'wa97c_sandbox' in cmd[cmd.index('-c') + 1]
            assert cmd[cmd.index('-c') + 1].count("IS DISTINCT FROM 'off'") == 2
            assert kwargs['input'] == b'fixture'
            kwargs['stdout'].write(phase + line)
            return subprocess.CompletedProcess(cmd, 3)
        args_marker = 'a' * 48
        with patch.object(subprocess,'run',capture):
            try:
                mac['restore_snapshot'](folder, ['psql'], args_marker, b'fixture')
            except SystemExit as error:
                assert expected in str(error) and 'private details' not in str(error)
                assert line in (folder/'restore.log').read_text()
            else:
                raise AssertionError('failure reported as success')
assert all(check in mac['VERIFY'] for check in ('relowner','relrowsecurity','relforcerowsecurity',
                                               'has_function_privilege','has_table_privilege','pubowner'))
`);
});

test('97B.3C verifies the exact post-commit row inside a real multiline read-only transaction', () => {
  offline(String.raw`
from unittest.mock import Mock

restore = mac['restore']
admin = Mock(side_effect=['', '/etc/postgresql/pg_hba.conf', '', 't'])
expected = 'wa97c_sandbox|supabase_admin|wa97c|f|off|off|0|0|0|t|t|t|t'
cid = 'd' * 64
verify = Mock(return_value=expected)
with tempfile.TemporaryDirectory() as tmp:
    private = Path(tmp)
    (private / 'network.id').write_text('f' * 64)
    with patch.dict(restore.__globals__, docker=admin, check_isolation=Mock(),
                    restore_snapshot=Mock(), run=verify), patch.object(subprocess, 'run', return_value=subprocess.CompletedProcess([], 0)):
        restore(private, cid, b'fixture')
        verify.assert_called_once()
        args, kwargs = verify.call_args
        assert cid in args and 'psql' in args and 'PGREQUIREAUTH=scram-sha-256' in args
        assert args[args.index('-d') + 1] == 'wa97c_sandbox'
        assert kwargs['input'] == 'BEGIN READ ONLY;\n' + mac['EVIDENCE'] + '\nCOMMIT;'

        admin.side_effect = ['', '/etc/postgresql/pg_hba.conf', '', 't']
        verify.return_value = expected.replace('|off|off|', '|off|on|')
        try:
            restore(private, cid, b'fixture')
        except SystemExit as error:
            assert 'restore evidence' in str(error)
        else:
            raise AssertionError('accepted an enabled payment gate')
`);
});
