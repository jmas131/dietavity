"""Offline source and packet checks only. No workflow runtime, provider or database."""
import copy
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from prepare import (HERE, ACCOUNT, SENDER, STAFF, IDENTITY, V4, STAFF_GATE, TO_GUARD,
                     build, check, sources, snapshot, reachable, edges)


def reject(function, *args):
    try:
        function(*args)
    except ValueError:
        return
    raise ValueError('negative fixture unexpectedly accepted')


def verify_stream(files, sql):
    staged = snapshot(files)
    original = files['database/schema.sql']
    check(len(staged) == len(original) and sql.count(staged)==1, 'not one snapshot')
    changed = {i for i,(a,b) in enumerate(zip(original,staged)) if a != b}
    expected = set()
    for path in sorted(files):
        if not path.startswith('database/migrations/'):
            continue
        data = files[path]
        start = original.index(data)
        last = start + len(data) - 8
        expected.update(range(start,start+6))
        expected.update(range(last,last+7))
        check(sql.count(data[7:-8]) == 1, 'body duplication')
    check(changed == expected and len(changed)==52, 'schema payload changed')
    check(all(staged[i] == 32 for i in changed), 'non-whitespace wrapper')
    check(not re.search(rb'(?im)^\s*(BEGIN|COMMIT|ROLLBACK|START TRANSACTION)\s*;',sql), 'boundary')
    for bad in [original[:last-200], original+data, original+b'\nCOMMIT;\n']:
        reject(snapshot, dict(files,**{'database/schema.sql':bad}))
    check(sql.index(b'wrong C1 marker') < sql.index(b'CREATE EXTENSION btree_gist') <
          sql.index(staged) < sql.index(b'CREATE ROLE wa97c1_worker') < sql.index(b'DO $acl$'), 'order')
    check(not re.search(rb"(?i)(?:SET |set_config\(')app\.[^\n]*'on'",sql), 'enabled setting')
    print('Snapshot PASS: four ordered bodies once, exactly eight wrapper tokens blanked. Missing, duplicate and extra commit rejected.')


def verify_worker(source, output, acl):
    triggers = [n for n in output['nodes'] if n['type'].endswith('.scheduleTrigger')]
    check(len(triggers)==2 and len(output['nodes'])==18, 'worker boundary')
    originals = {n['name']:n for n in source['nodes']}
    calls = set()
    for node in output['nodes']:
        name = node['name']
        before = originals[name]
        check(output['connections'].get(name)==source['connections'].get(name), 'worker edge')
        after = copy.deepcopy(node['parameters'])
        if node['type'].endswith('.twilio'):
            check(after['to']==TO_GUARD and after['from']==SENDER, 'notice route')
            for k in ('from','to'):
                after[k] = before['parameters'][k]
        check(before['parameters']==after, 'worker logic drift: ' + name)
        if node['type'].endswith('.postgres'):
            calls.update(re.findall(r'public\.(\w+)\(',after['query']))
    check(all(n['parameters']['rule']['interval']==[{'field':'minutes','minutesInterval':1}]
              for n in triggers), 'minute schedule drift')
    grant = re.search(r'GRANT EXECUTE ON FUNCTION([^;]+)TO wa97c1_worker;',acl,re.S).group(1)
    authorized = set(re.findall(r'public\.(\w+)\(',grant))
    check(len(calls)==4 and calls==authorized and 'wake_wa_checkout' not in calls, 'worker permissions')
    for rpc in re.findall(r'public\.(\w+\(.*?\))',grant):
        check(acl.count("'" + 'public.'+rpc + "'::regprocedure::oid")==1, 'ACL assertion mismatch')
    check('REVOKE EXECUTE ON ALL ROUTINES IN SCHEMA public FROM PUBLIC' in acl and
          'has_any_column_privilege' in acl and 'pg_auth_members' in acl, 'ACL guards missing')
    check('wake_wa_checkout' not in grant and grant.count('public.')==4, 'worker grant drift')
    print('Worker PASS: 18 nodes, every edge and core parameter unchanged, two one-minute schedules, four matching grant signatures.')


def verify_sales(source, output, acl):
    nodes = {n['name']:n for n in output['nodes']}
    original = {n['name']:n for n in source['nodes']}
    triggers = [n['name'] for n in nodes.values() if n['type'].endswith('Trigger')]
    check(len(nodes)==54 and len(triggers)==1 and nodes[triggers[0]]['type'].endswith('.twilioTrigger'), 'sales entry')
    check(edges(output,triggers[0])==[IDENTITY] and nodes[IDENTITY]['parameters']['jsCode']==STAFF_GATE, 'early gate')
    check(set(nodes)==reachable(output,triggers), 'graph closure')
    check(set(nodes).isdisjoint(reachable(source,[source['nodes'][19]['name']])), 'legacy stripe path')
    check(not any(re.search(r'purchase|subscription|legacy|refund|reminder|portal|program|setup link|stripe|cancel|meal plan',name,re.I)
                  for name in nodes), 'legacy branch')
    rpcs=set()
    for name,node in nodes.items():
        if name in original:
            old_edges=source['connections'].get(name,{})
            actual=output['connections'].get(name,{})
            if name==source['nodes'][256]['name']:
                check(actual['main']==[[],old_edges['main'][1],[],[]], 'unexpected media output')
            elif name!=triggers[0]:
                check(actual==old_edges, 'unexpected edge change: '+name)
        params=node['parameters']
        if name==IDENTITY:
            continue
        before=original[name]['parameters']
        if node['type'].endswith('.twilio'):
            check(params['to']==TO_GUARD and params['from']==SENDER, 'unguarded Twilio')
            before={**before,'to':TO_GUARD,'from':SENDER}
        if node['type'].endswith('.httpRequest'):
            check(params['url']==V4,'unapproved HTTP target')
            before={**before,'url':V4}
        check(params==before, 'sales parameter drift')
        rpcs.update(re.findall(r'public\.(\w+)\(',params.get('query','')))
    grant=re.search(r'GRANT EXECUTE ON FUNCTION([^;]+)TO wa97c1_sales;',acl,re.S).group(1)
    check(rpcs <= set(re.findall(r'public\.(\w+)\(',grant)), 'missing Sales RPC grant')
    print('Sales PASS: single inbound, staff check first, 54 reachable nodes, zero historical Stripe descendants, unchanged retained SQL and V4 code.')


def main():
    files=sources()
    packet=build()
    check(packet==build(), 'nondeterministic artifact')
    check((HERE/'approved.sha256').read_bytes()==packet['SHA256SUMS'], 'unreviewed packet contents')
    check((HERE/'changes.txt').read_bytes()==packet['changes.txt'], 'unreviewed projection delta')
    if len(sys.argv)>1:
        directory=Path(sys.argv[1])
        check(set(p.name for p in directory.iterdir())==set(packet), 'unexpected packet inventory')
        for name,raw in packet.items():
            check((directory/name).read_bytes()==raw, 'output drift: '+name)
    verify_stream(files,packet['restore.sql'])
    schema = files['database/schema.sql'].decode()
    check('CREATE FUNCTION public.commercial_episode_feature_enabled()' in schema, 'policy predicate')
    for field in re.findall(r"'(app\.[a-z_]+)'", (HERE/'restore-guard.sql').read_text()):
        check(field in schema,'unknown commercial setting')
    acl=(HERE/'bindings.sql').read_text()
    for grant in re.findall(r'GRANT EXECUTE ON FUNCTION([^;]+)TO wa97c1_\w+;',acl,re.S):
        for fn,types in re.findall(r'public\.(\w+)\((.*?)\)',grant):
            defs=re.findall(r'CREATE (?:OR REPLACE )?FUNCTION public\.'+fn+r'\(([^)]*)\)',schema)
            check(defs and ','.join(arg.split()[1] for arg in defs[-1].split(',') if arg.strip()) == types, 'wrong signature '+fn)
    check('CREATE ROLE wa97c1_worker NOLOGIN NOINHERIT' in acl and
          'TO wa97c1_worker;' in acl and 'REVOKE ALL ON DATABASE wa97c_sandbox FROM PUBLIC' in acl,
          'worker login or implicit permissions')
    for columns,table in re.findall(r'GRANT ([^;]+) ON public\.(users|onboarding_sessions) TO wa97c1_sales;',acl):
        definition=schema.split('CREATE TABLE public.'+table+' (')[1].split('\n);')[0]
        for fields in re.findall(r'\(([^)]+)\)',columns):
            for key in fields.split(','):
                check(re.search(r'(?m)^ +'+key.strip()+r'\s', definition), 'missing Sales column: '+key)
    for path,data in files.items():
        if not path.endswith('.json'):
            continue
        kind='worker' if 'Payments' in path else 'sales'
        w=json.loads(packet[kind+'.json'])
        check(w['active'] is False and not w['pinData'] and 'errorWorkflow' not in w['settings'], 'active or bound')
        names={n['name'] for n in w['nodes']}
        raw=json.dumps(w)
        check(not re.search(r'"(?:credentials|webhookId|workflowId)"|\$env|\+[\d]{8,}|cs_(?:test|live)_\w{10,}',raw), 'private binding')
        check(not re.search(r'stripeTrigger|wake_wa_checkout|httpHeaderAuth.*webhook',raw), 'ingress remains')
        check(all(t in names for t in re.findall(r"""\$\(['"]([^'"]+)['"]\)""",raw)), 'dangling expression')
        check(not any(n.get('disabled') or n.get('alwaysOutputData') for n in w['nodes']), 'unsafe node state')
        if kind=='worker':
            verify_worker(json.loads(data),w,acl)
        else:
            verify_sales(json.loads(data),w,acl)
    mutated=json.loads(packet['worker.json'])
    next(n for n in mutated['nodes'] if n['type'].endswith('scheduleTrigger'))['parameters'].clear()
    source=json.loads(next(v for k,v in files.items() if 'Payments' in k))
    reject(verify_worker,source,mutated,acl)
    reject(verify_worker,source,json.loads(packet['worker.json']),acl.replace('TO wa97c1_worker;', ',public.wake_wa_checkout(text) TO wa97c1_worker;'))
    sales=json.loads(packet['sales.json'])
    source=json.loads(next(v for k,v in files.items() if 'Sales' in k))
    sales['nodes'].append(source['nodes'][19])
    reject(verify_sales,source,sales,acl)
    print('Drift PASS: extra worker grant, altered timer and legacy trigger rejected.')
    # Only the new isolation guards are evaluated, against synthetic identities.
    subprocess.run(['node',str(HERE/'identity-check.cjs')],input=json.dumps(
        [STAFF_GATE, TO_GUARD, STAFF,SENDER,ACCOUNT]),text=True,check=True)
    print(packet['SHA256SUMS'].decode(),end='')


if __name__=='__main__':
    main()
