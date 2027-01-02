"""Deterministic, offline C1 packet. Reads pinned local files only. Never imports workflows."""
import argparse
import copy
import hashlib
import json
from pathlib import Path
import re
import runpy
import uuid

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
PINS = HERE / 'inputs.sha256'
IDENTITY = 'C1 staff WhatsApp only'
STAFF = '__C1_STAFF_E164__'
SENDER = '__C1_SANDBOX_E164__'
ACCOUNT = '__C1_TWILIO_ACCOUNT__'
V4 = 'https://c1-v4.invalid/internal/conversation-engine/v4/resolve'
STAFF_GATE = r"""
const staff = '__C1_STAFF_E164__';
const sender = '__C1_SANDBOX_E164__';
const account = '__C1_TWILIO_ACCOUNT__';
const items = $input.all();
const phone = /^\+[1-9][0-9]{7,14}$/;
if (items.length !== 1 || !phone.test(staff) || !phone.test(sender) ||
    staff === sender || !/^AC[0-9a-fA-F]{32}$/.test(account)) return [];
const data = items[0]?.json?.data;
if (!data || typeof data.messageSid !== 'string' || data.from !== 'whatsapp:' + staff || data.to !== 'whatsapp:' + sender ||
    data.accountSid !== account || typeof data.body !== 'string' || !data.body.trim() ||
    !/^((SM)|(MM))[0-9a-fA-F]{32}$/.test(data.messageSid || '') ||
    ![0, '0'].includes(data.numMedia)) return [];
for (const alias of ['From', 'To', 'AccountSid', 'MessageSid', 'sid', 'NumMedia']) {
  if (Object.hasOwn(data, alias)) return [];
}
return items;
""".strip()

# Preserve the actual staff destination from the canonical ledger. Never redirect a mismatch.
TO_GUARD = r"""={{ (() => {
  const staff = '__C1_STAFF_E164__';
  const sender = '__C1_SANDBOX_E164__';
  const valid = /^\+[1-9][0-9]{7,14}$/;
  if (!valid.test(staff) || !valid.test(sender) || staff === sender || $json.session_id !== staff)
    throw new Error('C1_RECIPIENT_BLOCKED');
  return $json.session_id;
})() }}"""


def check(ok, why):
    if not ok:
        raise ValueError(why)


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def sources():
    files = {}
    for line in PINS.read_text().splitlines():
        expected, name = line.split('  ', 1)
        path = ROOT / name
        data = path.read_bytes()
        check(digest(data) == expected, 'unreviewed input: ' + name)
        files[name] = data
    check(len(files) == 8, 'input inventory changed')
    return files


def snapshot(files):
    raw = files['database/schema.sql']
    stream = bytearray(raw)
    end = 0
    migrations = sorted(name for name in files if name.startswith('database/migrations/'))
    dates = [name.split('/')[-1][:8] for name in migrations]
    check(dates == ['20261224','20261225','20261226','20261227'], 'migration order')
    for name in migrations:
        sql = files[name]
        start = raw.find(sql)
        check(start >= end and start == raw.rfind(sql), 'migration missing, repeated or out of order')
        check(sql.startswith(b'BEGIN;\n') and sql.endswith(b'COMMIT;\n'), 'migration wrapper')
        end = start + len(sql)
        for offset, width in [(start, 6), (end - 8, 7)]:
            stream[offset:offset + width] = b' ' * width
    check(not re.search(rb'(?im)^[ \t]*(?:BEGIN|COMMIT|ROLLBACK|START TRANSACTION)[ \t]*;', stream),
          'unexpected transaction boundary')
    return bytes(stream)


def restore(files):
    # Load only reviewed constants. Never enter the historical launcher or its CLI.
    helper = next(k for k in files if k.endswith('-MAC.py'))
    parts = runpy.run_path(str(ROOT / helper))
    marker = (HERE / 'restore-guard.sql').read_bytes()
    sql = (HERE / 'bindings.sql').read_bytes()
    return b'\n'.join([marker, parts['BOOTSTRAP'].encode(), snapshot(files),
                       parts['VERIFY'].encode(), sql, b"SELECT 'C1 restore checks passed inside transaction';\n"])


def edges(workflow, name):
    return [target['node'] for output in workflow['connections'].get(name, {}).get('main', [])
            for target in output]


def reachable(workflow, roots):
    todo = list(roots)
    retained = set()
    while todo:
        name = todo.pop()
        if name not in retained:
            retained.add(name)
            todo.extend(edges(workflow, name))
    return retained


def project(source, kind):
    sales = kind == 'sales'
    by_name = {n['name']: n for n in source['nodes']}
    check(len(by_name) == len(source['nodes']) and source['active'] is False, 'unsafe source')
    graph = copy.deepcopy(source['connections'])
    gate = 'Authorize Production WhatsApp Recipient'
    if sales:
        # Preserve Switch output ordinals. Only the original zero-media lane remains.
        media = 'Route Media Enrichment'
        lanes = graph[media]['main']
        check(len(lanes) == 4 and lanes[1][0]['node'] == 'Get V4 Conversation Context', 'media routing')
        graph[media]['main'] = [[], lanes[1], [], []]
        starts = ['Incoming Message']
        keep = reachable({'connections': graph}, starts)
        check(len(keep) == 54 and gate in keep, 'unexpected staff graph')
    else:
        starts = [n['name'] for n in source['nodes'] if n['type'].endswith('.scheduleTrigger')]
        keep = reachable(source, starts)
        check(len(starts) == 2 and len(keep) == 18 and
              set(by_name) - keep == reachable(source, ['Receive Private Hint']), 'unexpected worker graph')

    def local(name):
        return IDENTITY if name == gate else name

    result = {'name': 'C1 disposable ' + kind, 'active': False, 'nodes': [], 'connections': {},
              'pinData': {}, 'settings': {'executionOrder': 'v1', 'saveDataErrorExecution': 'none',
                  'saveDataSuccessExecution': 'none', 'saveExecutionProgress': False,
                  'saveManualExecutions': False}}
    for key in ('executionOrder', 'binaryMode', 'timezone', 'callerPolicy', 'availableInMCP'):
        if key in source['settings']:
            result['settings'][key] = source['settings'][key]
    bindings = {}
    for name, original in by_name.items():
        if name not in keep:
            continue
        node = copy.deepcopy(original)
        node['name'] = local(name)
        node['id'] = str(uuid.uuid5(uuid.NAMESPACE_URL, 'wa97c1/' + kind + '/' + name))
        for field in ('credentials', 'notes', 'webhookId'):
            node.pop(field, None)
        if original.get('credentials'):
            bindings[node['name']] = list(original['credentials'])
        p = node['parameters']
        if name == gate:
            p['jsCode'] = STAFF_GATE
        if node['type'].endswith('.twilio'):
            check(p['toWhatsapp'] is True and p['to'] == '={{ $json.session_id }}', 'unexpected Twilio mapping')
            p.update({'from': SENDER, 'to': TO_GUARD})
        if sales and node['type'].endswith('.httpRequest'):
            check(p['url'].endswith('/internal/conversation-engine/v4/resolve'), 'unexpected dependency')
            p['url'] = V4
        result['nodes'].append(node)
        if name in graph:
            for lane in graph[name]['main']:
                for edge in lane:
                    check(edge['node'] in keep, 'projection edge escapes')
                    edge['node'] = local(edge['node'])
            result['connections'][node['name']] = graph[name]
    check(reachable(result, starts) == {n['name'] for n in result['nodes']}, 'orphaned node')
    return result, bindings


def encode(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


def diff(source, output, bindings):
    before = {n['name']: n for n in source['nodes']}
    after = {n['name']: n for n in output['nodes']}
    # Only paths and names appear in the review copy, never original field values.
    lines = [source['name'] + ' -> ' + output['name'],
             'Nodes: %d -> %d' % (len(before), len(after)),
             'Top-level fields removed: ' + ', '.join(sorted(set(source)-set(output))),
             'Old settings removed/replaced: ' + ', '.join(sorted(set(source['settings'])-set(output['settings']))),
             'New settings: ' + json.dumps(output['settings'],sort_keys=True),
             'All retained local ids regenerated. Drop source credentials, notes and callback IDs.']
    if IDENTITY in after:
        lines.append('Replace the destination-only Code gate with ' + IDENTITY + ' before persistence.')
    for name in sorted(before.keys() - after.keys()):
        lines.append('- ' + json.dumps(name, ensure_ascii=False))
    for name in sorted(after):
        original = before.get(name)
        if original is None:
            lines.append('+ ' + name)
            continue
        a, b = original['parameters'], after[name]['parameters']
        delta = sorted(k for k in set(a)|set(b) if a.get(k) != b.get(k))
        if delta:
            lines.append('~ ' + name + ' parameters: ' + ', '.join(delta))
        check(all(original[k] == after[name][k] for k in original
                  if k not in ('credentials','id','notes','webhookId','parameters')), 'node drift')
    for name in sorted(after):
        old = source['connections'].get(name, {})
        new = output['connections'].get(name, {})
        if old != new:
            lines.append('edges ' + name + ': ' + json.dumps(old,ensure_ascii=False)
                         + ' -> ' + json.dumps(new,ensure_ascii=False))
    lines.append('All removed nodes lose every edge. Only changed retained edges are listed above.')
    lines.append('Unbound credential types by node: ' + json.dumps(bindings,sort_keys=True,ensure_ascii=False))
    return '\n'.join(line.rstrip() for line in lines)


def build():
    files = sources()
    packet = {'restore.sql': restore(files)}
    changes = ['DB: one guarded stream, 4 embedded bodies, 8 outer tokens masked. Sandbox-only role overlay after snapshot assertions.']
    for name,data in files.items():
        if name.endswith('.json'):
            kind = 'worker' if 'Payments' in name else 'sales'
            source = json.loads(data)
            projected, bindings = project(source, kind)
            packet[kind + '.json'] = encode(projected)
            changes.append(diff(source, projected, bindings))
    packet['changes.txt'] = ('\n\n'.join(changes) + '\n').encode()
    packet['SHA256SUMS'] = ''.join(digest(raw) + '  ' + name + '\n'
                                    for name,raw in sorted(packet.items())).encode()
    return packet


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('new_directory',type=Path)
    dest = parser.parse_args().new_directory
    check(dest.is_absolute() and not dest.exists() and not dest.is_symlink(), 'new absolute output directory required')
    check(ROOT not in dest.resolve().parents, 'write the disposable packet outside the repository')
    packet = build()
    dest.mkdir(mode=0o700)
    for name,data in packet.items():
        with (dest/name).open('xb') as output:
            output.write(data)
    print(packet['SHA256SUMS'].decode(), end='')


if __name__ == '__main__':
    main()
