"""Review sealed C1 receipts and stopped Docker metadata. No runtime or database access."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys


def require(ok, reason):
    if not ok:
        raise SystemExit('HOLD: ' + reason)


def read(root, name):
    path = root / name
    require(path.is_file() and not path.is_symlink(), 'missing or redirected receipt')
    return path.read_bytes()


def docker(*args):
    return subprocess.check_output(['docker', '--context', 'desktop-linux', *args], text=True).strip()


def inspect(kind, key):
    # Filter at the CLI boundary. PostgreSQL's environment contains private values.
    fields = ['Labels', 'Driver'] if kind == 'volume' else [
        'Id', 'Image', 'Config.Image', 'Config.Labels', 'State.Status', 'State.ExitCode',
        'RestartCount', 'HostConfig.NetworkMode', 'HostConfig.PortBindings',
        'HostConfig.PublishAllPorts', 'Mounts',
    ]
    fmt = '\n'.join('{{json .' + field + '}}' for field in fields)
    values = docker(kind, 'inspect', '--format', fmt, key).splitlines()
    require(len(values) == len(fields), 'inspect fields')
    result = {}
    for field, value in zip(fields, values):
        parent, _, child = field.partition('.')
        if child:
            result.setdefault(parent, {})[child] = json.loads(value)
        else:
            result[parent] = json.loads(value)
    return result


def review(inventory, prior):
    run = Path(read(inventory, 'path').decode().strip())
    require(len({inventory, prior, run}) == 3, "overlapping evidence")
    for folder in (inventory, prior, run):
        require(folder.is_absolute() and not folder.is_symlink() and folder.is_dir()
                and folder.stat().st_mode & 0o777 == 0o700, 'private directory')
    commit, image, image_id = read(inventory, 'source').decode().splitlines()
    require(commit == 'a2e2ba44fec62d3b4ea009f1a04271a4b4065e1e'
            and image == 'docker.n8n.io/n8nio/n8n@sha256:c3bbd8f0b599f729a494b6110e82f37ea7c3e3853ead29987942e9d5f5ef8efc', 'source pin')
    require(re.fullmatch(r'sha256:[0-9a-f]{64}', image_id), 'local image ID')
    baseline = read(inventory, 'before.json')
    for point in ('blank', 'stage', 'after'):
        require(read(inventory, point + '.json') == baseline, 'prior inventory drift')
    snapshot = json.loads(baseline)
    require(len(snapshot['prior']) == 6, 'prior records')
    for file, expected in snapshot['prior'].items():
        require(Path(file).name == file and hashlib.sha256(read(prior, file)).hexdigest() == expected,
                'Section 2 evidence changed')
    db = read(prior, 'db.id').decode().strip()
    require(db in snapshot['containers'], 'Section 2 identity')
    require(all(not read(run, phase + '.err') for phase in ('blank', 'stage', 'release', 'watch')), 'probe stderr')
    blank, stage, release, watch = [json.loads(read(run, phase + '.json'))
                                    for phase in ('blank', 'stage', 'release', 'watch')]
    require(blank['version'] == '2.50.12' and blank['catalog'] == 72 and blank['arch'] == 'arm64', 'catalog')
    require(stage['fingerprint'] == release['fingerprint'] == watch['fingerprint']
            and re.fullmatch('[0-9a-f]{64}', watch['fingerprint']), 'draft drift')
    require(stage['drafts'] == watch['drafts'] and
            [(w['nodes'], w['inactive'], w['disabledEntries']) for w in watch['drafts']] ==
            [(18, True, 2), (54, True, 1)], 'drafts or entries')
    require(stage['counts'] == watch['counts'] == dict.fromkeys((
        'credentials_entity', 'shared_credentials', 'webhook_entity',
        'execution_entity', 'execution_data', 'workflow_published_version'
    ), 0), 'activity')
    require(watch['healthySamples'] == 6 and watch['observationMs'] >= 150000, 'observation')
    cid = read(run, 'container.id').decode().strip()
    owner = read(run, 'name').decode().strip()
    require(re.fullmatch('[0-9a-f]{64}', cid) and cid not in snapshot['containers']
            and owner not in snapshot['volumes'] and read(run, 'volume').decode().strip() == owner
            and read(run, 'start').decode().strip() == cid
            and read(run, 'stopped').decode().strip().splitlines()[-1:] == [cid], 'run receipts')
    require(not any(os.getenv(k) for k in ('DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_CONFIG',
            'DOCKER_API_VERSION', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH')), 'Docker override')
    require(docker('context', 'inspect', 'desktop-linux', '--format', '{{.Endpoints.docker.Host}}')
            == 'unix://' + str(Path.home() / '.docker/run/docker.sock'), 'local context')
    c = inspect('container', cid)
    v = inspect('volume', owner)
    require(c['Id'] == cid and c['Image'] == image_id and c['Config']['Image'] == image
            and c['Config']['Labels']['wa97c1.s3.owner'] == v['Labels']['wa97c1.s3.owner'] == owner
            and c['State']['Status'] == 'exited' and c['State']['ExitCode'] == c['RestartCount'] == 0,
            'identity or stop')
    require(c['HostConfig']['NetworkMode'] == 'none' and not c['HostConfig']['PortBindings']
            and not c['HostConfig']['PublishAllPorts'] and len(c['Mounts']) == 1
            and c['Mounts'][0]['Name'] == owner and v['Driver'] == 'local'
            and docker('ps', '-aq', '--no-trunc', '--filter', 'volume=' + owner) == cid, 'isolation')
    cluster = inspect('container', db)
    db_owner = 'wa97c1q-' + read(prior, 'run.marker').decode().strip()[:16]
    data = db_owner + '-data'
    require(cluster['Id'] == db and cluster['Config']['Labels']['wa97c1.owner'] == db_owner
            and cluster['State']['Status'] == snapshot['containers'][db][0]
            and cluster['HostConfig']['NetworkMode'] == 'none' and not cluster['HostConfig']['PortBindings']
            and len(cluster['Mounts']) == 1 and cluster['Mounts'][0]['Name'] == data
            and inspect('volume', data)['Labels']['wa97c1.owner'] == db_owner
            and docker('ps', '-aq', '--no-trunc', '--filter', 'volume=' + data) == db, 'C1 custody')
    print('Receipt checks OK. Compare privately with the original record before signing.')
    print('Source:', commit, image, image_id)
    print('UTC', *(read(inventory, t + '.utc').decode().strip() for t in ('start', 'end')))
    print('Prior containers, volumes, networks:', *(len(snapshot[k]) for k in ('containers', 'volumes', 'networks')))
    print('Inactive nodes 18 + 54, disabled entries 2 + 1, six zero counts, six samples, ms:', watch['observationMs'])
    print('Draft fingerprint:', watch['fingerprint'])
    print('Final receipt SHA-256:', hashlib.sha256(read(run, 'watch.json')).hexdigest())


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('Supply the private observation directory and accepted Section 2 directory.')
    review(Path(sys.argv[1]), Path(sys.argv[2]))
