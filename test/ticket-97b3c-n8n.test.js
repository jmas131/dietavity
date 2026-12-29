'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const a2 = require('../docs/TICKET-97B3C-N8N.cjs');
const nodes = path.join(__dirname, '..', 'n8n');
// The operator-qualified A2 input predates the private receiver. Exercise the
// immutable Git blobs, and keep the packet's checkout-drift rejection intact.
const { execFileSync } = require('node:child_process');
const pin = fs.readFileSync(require.resolve('../docs/TICKET-97B3C-N8N.cjs'),'utf8').match(/const SOURCE = '([a-f0-9]{40})'/)[1];
const sources = fs.readdirSync(nodes).filter(n => /Ticket 10\)|Checkout Sandbox\.json|97B\.3B.*json/.test(n))
  .sort().map(file => JSON.parse(execFileSync('git',['show',pin+':n8n/'+file],{cwd:nodes,maxBuffer:16*1024*1024})));
const digest = 'sha256:' + 'b'.repeat(64);

test('A2 pins the reviewed workflows and emits credential-free, inactive disabled projections', () => {
  assert.throws(() => a2.offline(), /snapshot drift: .*97B\.3B/);
  const flows = a2.drafts(sources);
  assert.deepEqual(flows.map(f => f.nodes.length), [263,27,20]);
  const ids = new Set(sources.flatMap(w => w.nodes.flatMap(n => [n.id,n.webhookId])));
  for (const [i, f] of flows.entries()) {
    assert.equal(f.active, false);
    assert.deepEqual(f.connections, sources[i].connections);
    assert.deepEqual(Object.keys(f).sort(), ['active','connections','name','nodes','settings']);
    assert.ok(f.nodes.every(n => n.disabled && !n.credentials && !ids.has(n.id) &&
      (!n.webhookId || !ids.has(n.webhookId))));
    assert.ok(!f.settings.errorWorkflow && !f.settings.saveManualExecutions);
    const sql = f.nodes.filter(n => n.type.endsWith('.postgres'));
    if (i < 2) assert.ok(sql.every(n => !Object.keys(n.parameters).length));
    else assert.deepEqual(f.nodes.map(n => n.parameters), sources[i].nodes.map(n => n.parameters));
  }
  assert.deepEqual(flows[2].nodes.find(n => n.type.endsWith('.stripeTrigger')).parameters.events, a2.SESSIONS);
});

test('the two qualified schedules retain their complete A2 polling and notice graphs', () => {
  const original = sources[2];
  const current = JSON.parse(fs.readFileSync(path.join(nodes,original.name+'.json')));
  const unchanged = original.nodes.filter(n => !n.type.endsWith('.stripeTrigger') && !n.parameters.query?.includes('wake_wa_checkout'));
  assert.deepEqual(current.nodes.slice(3), unchanged);
  for (const node of unchanged) {
    assert.deepEqual(current.connections[node.name], original.connections[node.name], node.name);
  }
  assert.deepEqual(current.settings, original.settings);
});

test('A2 fails closed on active input, topology, JS syntax, offer drift, retries and async loss', () => {
  for (const alter of [
    ([sales]) => { sales.active = true; },
    ([,legacy]) => { Object.values(legacy.connections)[0].main[0][0].node = 'unknown node'; },
    ([sales]) => { sales.nodes.find(n => n.type.endsWith('.code')).parameters.jsCode = 'bad(' },
    ([,,w]) => { w.nodes.find(n => n.type.endsWith('.stripeTrigger')).parameters.events.pop(); },
    ([,,w]) => { w.nodes.find(n => n.type.endsWith('.httpRequest')).retryOnFail = true; },
    ([,,w]) => { w.nodes.find(n => n.type.endsWith('.httpRequest')).parameters.url = 'https://invalid.example/'; },
    ([,,w]) => { w.nodes.find(n => n.type.endsWith('.stripeTrigger')).parameters.extra = 'whsec_'+'offlineFixture'; },
  ]) {
    const copy = structuredClone(sources);
    alter(copy);
    assert.throws(() => a2.drafts(copy));
  }
});

test('A2 detects changes to disabled state, identity, versions, links, credentials and async events after import', () => {
  const flows = a2.drafts(sources);
  const rows = flows.map(({name,nodes,connections,settings}) => ({
    name,active:0,activeVersionId:null,isArchived:0,nodes:JSON.stringify(nodes),
    connections:JSON.stringify(connections),settings:JSON.stringify(settings),
  }));
  assert.equal(a2.verifyStored(rows,flows).length,3);
  for (const change of [{active:1},{activeVersionId:'not-null'},{connections:'{}'},{pinData:'{"x":[{}]}'},
    {settings:'{"errorWorkflow":"history"}'},{name:rows[0].name}]) {
    assert.throws(() => a2.verifyStored([rows[0],rows[1],{...rows[2],...change}],flows));
  }
  for (const change of [{disabled:false}, {typeVersion:0}, {credentials:{stripeApi:{id:'fixture'}}},
    {parameters:{events:[a2.SESSIONS[0]]}}]) {
    const fresh = structuredClone(flows[2].nodes);
    Object.assign(fresh.find(n=>n.type.endsWith('.stripeTrigger')),change);
    assert.throws(() => a2.verifyStored([rows[0],rows[1],{...rows[2],nodes:JSON.stringify(fresh)}],flows));
  }
});

test('A2 requests the full Config so Docker templates never dereference optional Volumes', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../docs/TICKET-97B3C-N8N.cjs'), 'utf8');
  assert.match(source, /selected\('image', IMAGE, 'Id Os Architecture RepoDigests Config'\)/);
  assert.doesNotMatch(source, /Config\.Volumes\b/);
});

test('A2 accepts absent, null, empty and n8n-only image volume declarations', () => {
  for (const config of [{}, { Volumes: null }, { Volumes: {} }, { Volumes: { [a2.HOME]: {} } }]) {
    assert.equal(a2.verifyImage([digest, 'linux', 'arm64', [a2.IMAGE], config]), digest);
  }
});

test('A2 rejects malformed Config, malformed Volumes and unexpected mount paths', () => {
  const verify = config => a2.verifyImage([digest, 'linux', 'arm64', [a2.IMAGE], config]);
  for (const config of [undefined, null, false, '', [], 0]) assert.throws(() => verify(config));
  for (const Volumes of [false, true, 0, 1, '', '/data', [], [a2.HOME], { '/data': {} },
    { [a2.HOME]: {}, '/tmp': {} }, { [a2.HOME + '/']: {} }, { [a2.HOME]: null },
    { [a2.HOME]: [] }, { [a2.HOME]: { driver: 'local' } }]) {
    assert.throws(() => verify({ Volumes }));
  }
});

test('A2 local logs retain one 4 MiB file with compression explicitly disabled', () => {
  const args = a2.createArgs('wa97c_a2_fixture', digest);
  const options = args.flatMap((arg, index) => arg === '--log-opt' ? [args[index + 1]] : []);
  assert.deepEqual(args.filter(arg => arg.startsWith('--log-driver')), ['--log-driver=local']);
  assert.deepEqual(options.sort(), ['compress=false', 'max-file=1', 'max-size=4m']);
  assert.ok(args.lastIndexOf('--log-opt') + 1 < args.indexOf(digest));
  assert.ok(!args.some(arg => arg.startsWith('--log-opt=')), 'no duplicate overrides');
});

function runProgram(task, flows = []) {
  const { spawnSync } = require('node:child_process');
  return spawnSync(process.execPath, ['-'], {
    input: a2.runtimeProgram(task, flows), encoding: 'utf8', timeout: 10000,
    env: { PATH: path.dirname(process.execPath) },
  });
}

// One synthetic procfs tree per sample. Only the runner title, PID, state and ticks
// come from the operator. Parent PID, parent ticks and executable paths are fixtures.
function runnerSnapshot({ pid = '68', ticks = '310442', state = 'S', parent = '7',
  title = 'n8n task-runner', editorParent = '1', editorState = 'S', editorTicks = '301000' } = {}) {
  const stat = (id, name, status, ppid, start) =>
    [id, '(' + name + ')', status, ppid, ...Array(17).fill('0'), start, '0'].join(' ');
  return {
    self: { exe: '/usr/local/bin/node' },
    7: { exe: '/usr/local/bin/node', cmdline: 'node\0/usr/local/bin/n8n\0start\0',
      stat: stat('7', 'n8n', editorState, editorParent, editorTicks) },
    [pid]: { exe: '/usr/local/bin/node', cmdline: title + '\0\0',
      stat: stat(pid, 'n8n task-runner', state, parent, ticks) },
  };
}

test('serialized health accepts both operator snapshots and rejects lookalikes or dead runners', () => {
  const foreign = runnerSnapshot();
  foreign[68].exe = '/bin/sh';
  const wrongEditor = runnerSnapshot();
  wrongEditor[7].exe = '/tmp/node';
  const duplicate = { ...runnerSnapshot(), ...runnerSnapshot({ pid: '69' }) };
  const cases = [
    runnerSnapshot(), runnerSnapshot(),
    runnerSnapshot({ title: '/usr/local/bin/node\0/app/@n8n/task-runner/dist/start.js' }),
    runnerSnapshot({ title: 'n8n task-runner copy' }), runnerSnapshot({ title: 'n8n task-runner\0extra' }),
    runnerSnapshot({ title: 'node\0-e\0process.env.task-runner' }),
    runnerSnapshot({ state: 'Z' }), runnerSnapshot({ state: 'T' }), runnerSnapshot({ ticks: 'missing' }),
    runnerSnapshot({ parent: '1' }), runnerSnapshot({ parent: '55' }), runnerSnapshot({ editorParent: '8' }),
    runnerSnapshot({ editorState: 'Z' }), runnerSnapshot({ editorTicks: '310443' }),
    foreign, wrongEditor, duplicate,
  ];
  const result = runProgram(`
    require('node:os').networkInterfaces = () => ({ lo: [] });
    const endpoints = [];
    globalThis.fetch = async url => {
      endpoints.push(url);
      return { status: 200, json: async () => ({ status: 'ok' }) };
    };
    const identities = [];
    for (const snapshot of flows) {
      fs.readdirSync = () => Object.keys(snapshot);
      fs.readlinkSync = file => snapshot[file.split('/')[2]].exe;
      fs.readFileSync = file => {
        if (file === '/proc/net/route') return 'Iface Destination\\n';
        const [, , pid, field] = file.split('/');
        return snapshot[pid][field];
      };
      try { identities.push(await health()); } catch { identities.push(null); }
    }
    console.log(JSON.stringify({ identities, endpoints }));
  `, cases);
  assert.equal(result.status, 0, result.stderr);
  const { identities, endpoints } = JSON.parse(result.stdout);
  assert.deepEqual(identities.slice(0, 3), Array(3).fill('68:310442:7:301000'));
  assert.ok(identities.slice(3).every(value => value === null));
  assert.deepEqual(endpoints.slice(0, 3), [
    'http://127.0.0.1:5678/healthz', 'http://127.0.0.1:5678/healthz/readiness', 'http://127.0.0.1:5679/healthz',
  ]);
});

test('read-only A2 status requires consecutive registration and matching runner and parent identities', async () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../docs/TICKET-97B3C-N8N.cjs'), 'utf8');
  const id = 'e'.repeat(64);
  const observed = '68:310442:7:301000';
  const samples = [
    observed, '69:310442:7:301000', observed, '68:310441:7:301000',
    observed, '68:310442:8:301000', observed, '68:310442:7:300999',
    observed, 'no registration', observed, 'failed health', observed, observed,
  ];
  const attempts = samples.length;
  const calls = [];
  const context = {
    __dirname, module: { exports: {} }, console: { log() {} },
    require: key => {
      assert.ok(key.startsWith('node:'));
      return key === 'node:child_process' ? { execFileSync: assert.fail } : require(key);
    },
    setTimeout: resolve => resolve(), samples, calls,
  };
  const status = require('node:vm').runInNewContext(source + `
    packet = desktop = existingDB = () => {};
    offline = () => [];
    verifyImage = () => 'image';
    selected = kind => kind === 'container' ? ['/' + PREFIX + 'a'.repeat(24)] : [];
    scoped = () => calls.push('scope');
    docker = action => {
      calls.push(action);
      if (action !== 'logs' || !samples.length) throw Error('unexpected Docker command or excess polling');
      if (samples[0] === 'no registration') { samples.shift(); return ''; }
      return 'Registered runner "JS Task Runner"';
    };
    inside = (id, task) => {
      if (task.includes('inventory(flows)')) { calls.push('inventory'); return []; }
      if (!task.includes('await health()')) throw Error('unexpected container command');
      const value = samples.shift();
      if (value === 'failed health') throw Error('not ready');
      return value;
    };
    qualify;
  `, context);
  await status('status', id);
  assert.deepEqual(calls, ['scope', ...Array(attempts).fill('logs'), 'scope', 'inventory', 'scope']);
});

test('serialized A2 program launches a real CLI from a fresh Node process', () => {
  const result = runProgram(`
    probe.phase = 'version';
    check(equal(flows, [{ fixture: true }]), 'payload mismatch');
    const version = command(process.execPath, ['--version'], { cwd: process.cwd() });
    console.log(JSON.stringify({ version, hash: sha(version) }));
  `, [{ fixture: true }]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    version: process.version, hash: crypto.createHash('sha256').update(process.version).digest('hex'),
  });
});

test('serialized probes distinguish JS errors, CLI exits and actual timeouts with sanitized phases', () => {
  for (const [phase, task, reason] of [
    ['version', 'missingBinding()', 'ReferenceError'],
    ['signature', 'throw new TypeError("fixture-private")', 'TypeError'],
    ['catalog', 'check(false, "fixture-private")', 'validation failed'],
    ['import', 'throw new Error("fixture-private")', 'unclassified failure'],
    ['import', `command(process.execPath, ['-e', 'console.error("fixture-private");process.exit(7)'], { cwd: process.cwd() })`, 'exit 7'],
    ['import', `command(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { cwd: process.cwd(), timeout: 150 })`, 'timeout'],
  ]) {
    const result = runProgram('probe.phase = "' + phase + '"; ' + task);
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr.trim(), 'Offline check blocked: ' + phase + ' ' + reason);
  }
});

function dockerFixture(fake) {
  const helper = path.resolve(__dirname, '../docs/TICKET-97B3C-N8N.cjs');
  const source = fs.readFileSync(helper, 'utf8');
  return require('node:vm').runInNewContext(source + '\ndocker;', {
    __dirname: path.dirname(helper), module: { exports: {} },
    require: key => key === 'node:child_process' ? fake : require(key),
  });
}

test('A2 forwards only recognized probe diagnostics from a failed container exec', () => {
  const id = 'a'.repeat(64);
  let failure;
  const client = dockerFixture({ execFileSync() { throw failure; } });
  for (const [stderr, state, message] of [
    ['Offline check blocked: version ReferenceError', { status: 1 }, 'A2 version failed (ReferenceError)'],
    ['Offline check blocked: signature validation failed', { status: 1 }, 'A2 signature failed (validation failed)'],
    ['Offline check blocked: catalog fixture-private', { status: 1 }, 'A2 runtime probe failed (exit 1)'],
    ['Offline check blocked: import exit 7', { status: 1 }, 'A2 import failed (exit 7)'],
    ['', { code: 'ETIMEDOUT' }, 'A2 runtime probe failed (timeout)'],
    ['fixture-private', {}, 'A2 runtime probe failed (unclassified failure)'],
  ]) {
    failure = Object.assign(new Error('fixture-private'), state, { stderr });
    assert.throws(() => client('exec', '-i', id, 'node', '-'), { message });
  }
});

test('Docker start reports the logging conflict without exposing IDs, logs, commands or secrets', () => {
  const id = 'a'.repeat(64);
  const original = 'failed to initialize logging driver:\ncompression cannot be enabled when max file count is 1';
  const secret = 'fixture-private-value';
  let failure;
  // Exercise the CLI error path with an in-memory child-process stub only.
  const fake = {
    execFileSync(bin, args) {
      assert.equal(bin, 'docker');
      assert.deepEqual([...args], ['--context', 'desktop-linux', 'start', id]);
      throw failure;
    },
  };
  const client = dockerFixture(fake);
  for (const [stderr, state, expected] of [
    [original, { status: 1 }, /max-file=1.*compress=false/],
    ['failed to initialize logging driver: ' + secret, { status: 125 }, /logging driver/],
    ['Offline check blocked: ' + secret, { status: 1 }, /unclassified/],
    ['', { code: 'ETIMEDOUT' }, /timeout/],
  ]) {
    failure = Object.assign(new Error(secret), state, {
      stderr: Buffer.from(stderr + '\nOffline check blocked: ' + secret + '\nhttps://invalid.example/' + secret),
      stdout: Buffer.from(secret),
    });
    assert.throws(() => client('start', id), error => {
      assert.match(error.message, /A2.*start/);
      assert.match(error.message, expected);
      if (state.status) assert.ok(error.message.includes('exit ' + state.status));
      assert.doesNotMatch(error.message, /fixture-private|invalid\.example|Offline check blocked|https:|[a-f0-9]{64}/);
      return true;
    });
  }
});

test('A2 requires a cached arm64 digest and zero published ports or nonlocal storage', () => {
  assert.equal(a2.DIGEST,'sha256:c3bbd8f0b599f729a494b6110e82f37ea7c3e3853ead29987942e9d5f5ef8efc');
  for (const image of [
    [digest, 'linux', 'amd64', [a2.IMAGE], {}],
    [digest, 'linux', 'arm64', ['wrong'], {}],
    [digest, 'windows', 'arm64', [a2.IMAGE], {}],
    ['invalid', 'linux', 'arm64', [a2.IMAGE], {}],
  ]) {
    assert.throws(() => a2.verifyImage(image));
  }
  const label = a2.createArgs('wa97c_a2_fixture',digest);
  for (const flag of ['--pull=never','--network','none','--cap-drop=ALL','--read-only','--platform','linux/arm64',
    'N8N_DIAGNOSTICS_ENABLED=false','N8N_LISTEN_ADDRESS=127.0.0.1','N8N_RUNNERS_MODE=internal','DB_TYPE=sqlite']) {
    assert.ok(label.includes(flag), flag);
  }
  assert.ok(!label.some(s => /^(-p|--publish|--env-file|--add-host|--privileged|--link|--device)/.test(s)));
  assert.doesNotMatch(label.join(' '), /docker.sock|\/private\/tmp|wa97c_net|wa97c_db|STRIPE_|TWILIO_|PGPASSWORD|secret_key/i);
  const name = 'wa97c_a2_fixture';
  const cfg = {LogConfig:{Type:'local'},NetworkMode:'none', CapDrop:['ALL'],SecurityOpt:['no-new-privileges'],
    ReadonlyRootfs:true,RestartPolicy:{Name:'no'},Tmpfs:{'/home/node/.cache':'rw','/tmp':'rw'}};
  const disk = {Name:name,Type:'volume',Destination:a2.HOME,RW:true};
  const record = ['cid','/'+name,digest,{[label[label.indexOf('--label')+1].split('=')[0]]:name},cfg,
    {none:{}},{'5678/tcp':null},[disk],true,0,'node'];
  a2.isolation(record,'cid',name,digest);
  for (const [i,value] of [[2,'wrong'],[4,{...cfg,Privileged:true}],[4,{...cfg,NetworkMode:'bridge'}],
    [5,{none:{},bridge:{}}],[6,{'5678/tcp':[{}]}],[7,[{...disk,Name:'historical'}]],
    [7,[disk,{Type:'bind'}]],[9,1],[10,'root']]) {
    const altered = record.slice(); altered[i]=value;
    assert.throws(() => a2.isolation(altered,'cid',name,digest));
  }
});

// Test doubles exercise the qualification logic, never installed provider code.
test('A2 distinguishes advertised event options, literal matching and verification without a signing secret', async () => {
  let registrations = 0;
  class Stub {
    description = { name:'stripeTrigger', version:1,
      webhooks:[{name:'default',httpMethod:'POST',responseMode:'onReceived'}],
      properties:[{name:'events',options:[{value:a2.SESSIONS[0]}]}, {name:'apiVersion'}] };
    webhookMethods = { default: { async create() {
      registrations++;
      const events = this.getNodeParameter('events');
      const data = {enabled_events: events};
      data.api_version = 'fixture';
      data.webhookSecret = 'fixture';
      return 'webhook_endpoints';
    } } };
    async webhook() {
      const body = this.getBodyData(), request = this.getRequestObject();
      const signing = this.getWorkflowStaticData('node').webhookSecret || (await this.getCredentials('stripeApi')).signatureSecret;
      if (signing) {
        const parts = Object.fromEntries((request.header('stripe-signature') || '').split(',').map(x => x.split('=')));
        const hmac = crypto.createHmac('sha256', signing).update(parts.t + '.').update(request.rawBody).digest('hex');
        if (hmac !== parts.v1 || Math.abs(Date.now()/1000 - Number(parts.t)) > 300) {
          this.getResponseObject().status(401);
          return {noWebhookResponse:true};
        }
      }
      if (!this.getNodeParameter('events').includes(body.type)) return {};
      return {workflowData:[this.helpers.returnJsonArray(body)]};
    }
  }
  const result = await a2.stripeProbe(Stub, a2.SESSIONS);
  assert.equal(registrations, 0);
  assert.deepEqual(result.missingOptions, a2.SESSIONS.slice(1));
  assert.deepEqual(result.advertised, a2.SESSIONS.slice(0,1));
  for (const event of a2.SESSIONS) assert.equal(result.fixtures[event], 'accepted');
  assert.equal(result.fixtures.unset,'accepted');
  assert.equal(result.fixtures.stale,'401');
  assert.equal(result.fixtures.tamper,'401');
  class Unsafe extends Stub {
    async webhook() {
      return { workflowData: [[{ json: this.getBodyData() }]] };
    }
  }
  await assert.rejects(() => a2.stripeProbe(Unsafe, a2.SESSIONS),/signature/);
  assert.equal(registrations,0);
});

test('A2 packet keeps the original read-only inventory, gates, network and operator hold', () => {
  const source = fs.readFileSync(path.resolve(__dirname,'../docs/TICKET-97B3C-N8N.cjs'),'utf8');
  const a1 = fs.readFileSync(path.resolve(__dirname,'../docs/TICKET-97B3C-MAC.py'),'utf8');
  assert.ok(a1.includes(source.match(/const SOURCE = '([a-f0-9]{40})'/)[1]));
  assert.match(source,/--activeState=false/);
  assert.match(source,/127\.0\.0\.1/);
  assert.match(source,/no secret|signatureSecret/);
  assert.match(source,/\/healthz\/readiness/);
  assert.match(source,/JS Task Runner/);
  assert.match(source,/Registered runner/);
  assert.doesNotMatch(source,/\b(?:execute:workflow|publish:workflow|activate:workflow|update:workflow|import:credentials|export:credentials)\b/);
  assert.doesNotMatch(source,/docker\(['"](?:rm|stop|restart|pull|kill|attach|update|connect|prune|publish)['"]/);
  assert.doesNotMatch(source,/\.webhookMethods\.default\.(?:create|delete|checkExists)(?:\.call|\s*\()/);
  assert.doesNotMatch(source,/SET app\.|\.wa_test_payments\s*=\s*'on'/);
  assert.ok(a1.includes('docs/TICKET-97B3C-N8N.cjs') && a1.includes('test/ticket-97b3c-n8n.test.js'));
});
