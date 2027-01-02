'use strict';

// This file only reads review inputs and emits plans or programs on stdout.
// Docker commands are deliberately separate, operator-only steps in SECTION-3.md.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { isDeepStrictEqual: equal } = require('node:util');
const helper = path.join(__dirname, '../TICKET-97B3C-N8N.cjs');
const digest = data => crypto.createHash('sha256').update(data).digest('hex');
if (digest(fs.readFileSync(helper)) !== 'cb908c48007154cd0fb74b95787ea2c07241e4658e3ed3670e91b3760ff1c8b4') {
  throw Error('A2 source drift');
}
const a2 = require(helper);
const { HOME, IMAGE } = a2;
const label = 'wa97c1.s3.owner';
const version = '2.50.12';
const entries = {
  'n8n-nodes-base.scheduleTrigger': ['Reconcile Payments', 'Recover Notices'],
  'n8n-nodes-base.twilioTrigger': ['Incoming Message'],
};

function requireCheck(ok, message) {
  if (!ok) throw Error(message);
}

function packet(directory) {
  const manifest = fs.readFileSync(path.join(__dirname, 'approved.sha256'), 'utf8');
  requireCheck(digest(manifest) === 'cca0cd62298f19427b6c41fa6c1211cb7dc4d86b5f270a6dfd015073baf142e2', 'reviewed manifest drift');
  requireCheck(fs.readFileSync(path.join(directory, 'SHA256SUMS'), 'utf8') === manifest, 'receipt drift');
  const names = ['worker', 'sales'];
  return names.map((key, i) => {
    const bytes = fs.readFileSync(path.join(directory, key + '.json'));
    requireCheck(manifest.split('\n').includes(digest(bytes) + '  ' + key + '.json'), 'input drift');
    const w = JSON.parse(bytes);
    requireCheck(w.name === 'C1 disposable ' + key && w.active === false && !w.id && !w.activeVersionId &&
      !w.settings.errorWorkflow && !Object.keys(w.pinData).length, 'not an inactive C1 source');
    const triggers = w.nodes.filter(n => n.type.endsWith('Trigger'));
    const expected = Object.entries(entries)[i];
    requireCheck(equal(triggers.map(n => n.name), expected[1]) &&
      triggers.every(n => n.type === expected[0] && !Object.hasOwn(n, 'disabled')), 'entry mismatch');
    requireCheck(w.nodes.every(n => !n.credentials && !n.disabled && !n.webhookId), 'binding or state drift');
    const targets = Object.values(w.connections).flatMap(v => v.main.flat().map(e => e.node));
    requireCheck(w.nodes.length === [18,54][i] && targets.length === [19,65][i] &&
      equal(w.nodes.filter(n => !targets.includes(n.name)).map(n => n.name),expected[1]), 'root or graph drift');
    // Temporary draft interlock only. Never rewrite a file in the approved packet.
    for (const n of triggers) n.disabled = true;
    return w;
  });
}

function verifyRows(rows, flows) {
  requireCheck(rows.length === 2 && new Set(rows.map(w => w.name)).size === 2, 'inventory');
  const empty = s => s == null || Object.keys(JSON.parse(s) ?? {}).length === 0;
  return flows.map(flow => {
    const row = rows.find(r => r.name === flow.name);
    requireCheck(row && row.active === 0 && row.activeVersionId === null && row.isArchived === 0 &&
      row.id && row.versionId && empty(row.staticData) && empty(row.pinData), 'workflow state drift');
    const nodes = JSON.parse(row.nodes);
    requireCheck(equal(nodes, flow.nodes) && equal(JSON.parse(row.connections), flow.connections) &&
      equal(JSON.parse(row.settings),flow.settings), 'stored graph or settings drift');
    requireCheck(equal(JSON.parse(row.historyNodes),nodes) &&
      equal(JSON.parse(row.historyConnections),flow.connections), 'history graph drift');
    return { name: row.name, nodes: nodes.length, inactive: true, disabledEntries: nodes.filter(n => n.disabled).length };
  });
}

// Serialized into the future sandbox using the reviewed A2 stdin harness.
function audit(flows) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync('/home/node/.n8n/database.sqlite', { readOnly: true });
  try {
    db.exec('PRAGMA query_only = ON; BEGIN');
    const counts = {};
    for (const t of ['credentials_entity','shared_credentials','webhook_entity','execution_entity',
      'execution_data','workflow_published_version']) {
      counts[t] = db.prepare('SELECT count(*) AS n FROM ' + t).get().n;
      check(counts[t] === 0, 'unexpected ' + t);
    }
    const rows = db.prepare(
      'SELECT w.id,w.versionId,w.name,w.active,w.activeVersionId,w.isArchived,w.nodes,w.connections,' +
      'w.settings,w.staticData,w.pinData,h.nodes AS historyNodes,h.connections AS historyConnections ' +
      'FROM workflow_entity w LEFT JOIN workflow_history h ON h.workflowId=w.id AND h.versionId=w.versionId ORDER BY w.id'
    ).all();
    check(db.prepare('SELECT count(*) AS n FROM workflow_history').get().n === 2 &&
      new Set(rows.map(r => r.id)).size === 2 && new Set(rows.map(r => r.versionId)).size === 2, 'unexpected history');
    const drafts = verifyRows(rows,flows);
    return { drafts, counts, fingerprint: sha(JSON.stringify(rows)) };
  } finally {
    db.close();
  }
}

function platform(flows, expected) {
  check(process.arch === 'arm64' && process.platform === 'linux' && process.getuid() === 1000, 'image account');
  check(equal(Object.keys(require('node:os').networkInterfaces()), ['lo']), 'loopback required');
  check(fs.readFileSync('/proc/net/route','utf8').trim().split('\n').slice(1)
    .every(row => row.trim().split(/\s+/)[1] !== '00000000'), 'default route');
  const dir = '/usr/local/lib/node_modules/n8n';
  check(sha(fs.readFileSync(path.join(dir, 'package.json'))) === 'd6d594135375bc765a58ef493cb1908b223164886bec03d31318ee3f1de557bc' &&
    sha(fs.readFileSync(path.join(installed(dir, 'n8n-nodes-base').root,'package.json'))) === '0c12221102b200f3d61808aaef23fb0f305ce6874f66ab880668f8362eccbd21', 'manifest drift');
  const cli = command('n8n',['--version']).split('\n').at(-1);
  const pkg = JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8'));
  check(cli === expected && pkg.version === expected && installed(dir,'n8n-nodes-base').pkg.version === expected,
    'version mismatch');
  check(Number(process.versions.node.split('.')[0]) >= 24, 'image node version');
  verifyCatalog(dir, flows);
  return { version: cli, node: process.version, arch: process.arch, catalog: 72 };
}

function permitInertBoot(flows) {
  const stored = audit(flows);
  check(equal(stored, JSON.parse(fs.readFileSync('/tmp/c1-receipt','utf8'))), 'draft drift before boot');
  fs.writeFileSync('/tmp/c1-reviewed', 'inactive-only', {flag:'wx', mode:0o600});
  return { boot: 'drafts only', fingerprint: stored.fingerprint };
}

function runImport(flows) {
  const file = '/tmp/c1-inactive.json';
  check(!fs.existsSync('/home/node/.n8n/database.sqlite') && !fs.existsSync('/tmp/c1-reviewed'), 'used store');
  fs.writeFileSync(file, JSON.stringify(flows), { mode: 0o600, flag: 'wx' });
  try {
    command('n8n',['import:workflow','--input=' + file,'--activeState=false']);
  } finally {
    fs.unlinkSync(file);
  }
  const receipt = audit(flows);
  fs.writeFileSync('/tmp/c1-receipt', JSON.stringify(receipt), {flag:'wx', mode:0o600});
  return receipt;
}

async function observe(flows) {
  const deadline = Date.now() + 150000;
  let live;
  while (!live && Date.now() < deadline) {
    try { live = await health(); } catch {
      await new Promise(resolve => setTimeout(resolve, 2500));
    }
  }
  check(live, 'local health missing');
  const start = process.hrtime.bigint();
  const first = audit(flows);
  check(equal(first,JSON.parse(fs.readFileSync('/tmp/c1-receipt','utf8'))), 'restart drift');
  for (let offset = 30000; offset <= 150000; offset += 30000) {
    const elapsed = Number((process.hrtime.bigint() - start) / 1000000n);
    await new Promise(resolve => setTimeout(resolve, Math.max(0, offset - elapsed)));
    check(await health() === live, 'runner restart');
    check(equal(audit(flows), first), 'draft, webhook, credential or execution drift');
  }
  return { ...first, healthySamples: 6, observationMs: Number((process.hrtime.bigint() - start) / 1000000n) };
}

function render(mode, flows) {
  const tasks = {
    blank: "check(fs.readdirSync('/home/node/.n8n').length===0,'storage not empty'); console.log(JSON.stringify(platform(flows,'2.50.12')));",
    stage: "probe.phase='import'; platform(flows,'2.50.12'); console.log(JSON.stringify(runImport(flows)));",
    release: "console.log(JSON.stringify(permitInertBoot(flows)));",
    watch: "probe.phase='inventory'; console.log(JSON.stringify(await observe(flows)));",
  };
  requireCheck(Object.hasOwn(tasks, mode), 'unrecognized probe');
  const utilities = [requireCheck,verifyRows,audit,platform,permitInertBoot,runImport,observe].map(fn => fn.toString()).join('\n');
  const input = mode === 'blank'
    ? flows.map(flow => ({nodes:flow.nodes.map(({type,typeVersion})=>({type,typeVersion}))}))
    : flows;
  const common = a2.runtimeProgram(utilities + '\n' + tasks[mode], input);
  requireCheck(['async function stripeProbe(', 'function installed(', 'function verifyStored(',
    'function runnerIdentity(', 'async function importOnly(', 'const flows='].every(k => common.includes(k)),
    'incompatible reviewed serializer');
  // Do not ship A2's signature fixtures, original inventory or historical importer.
  return common.slice(0,common.indexOf('async function stripeProbe(')) +
    common.slice(common.indexOf('function installed('), common.indexOf('function verifyStored(')) +
    common.slice(common.indexOf('function runnerIdentity('), common.indexOf('async function importOnly(')) +
    common.slice(common.indexOf('const flows='));
}

function createSpec(name, image) {
  requireCheck(/^wa97c1q_s3_[a-f0-9]{32}$/.test(name) && image === IMAGE, 'wrong namespace or image');
  const args = a2.createArgs(name,image);
  const key = args.indexOf('--label');
  requireCheck(key > 0 && args.at(-1).includes('/tmp/a2-approved'), 'unknown Desktop launcher');
  args[key+1] = label + '=' + name;
  args[args.length-1] = args.at(-1).replace('/tmp/a2-approved','/tmp/c1-reviewed');
  return args;
}

function checkIsolation(snapshot, id, name, imageId) {
  const { container: c, volume: v, owners, image } = snapshot;
  requireCheck(/^[a-f0-9]{64}$/.test(id) && c.Id === id && c.Config.Image === IMAGE &&
    imageId === image.Id && c.Image === imageId && c.Config.Labels[label] === name, 'wrong owner or image');
  requireCheck(image.Os === 'linux' && image.Architecture === 'arm64' && image.RepoDigests.includes(IMAGE) &&
    image.Config.User === 'node' && (image.Config.Labels || {})['org.opencontainers.image.version'] === version &&
    !Object.keys(image.Config.Volumes || {}).length, 'image drift');
  const disk = c.Mounts.filter(m => m.Type !== 'tmpfs');
  requireCheck(v.Name === name && v.Labels[label] === name && v.Driver === 'local' &&
    !Object.keys(v.Options || {}).length && owners === id && disk.length === 1 &&
    disk[0].Type === 'volume' && disk[0].Name === name && disk[0].Destination === HOME && disk[0].RW,
    'storage scope');
  const h = c.HostConfig, ns = c.NetworkSettings;
  requireCheck(c.Name === '/' + name && c.Config.User === 'node' && c.State.Running &&
    c.RestartCount === 0 && h.NetworkMode === 'none' && equal(Object.keys(ns.Networks), ['none']) &&
    !ns.Networks.none.IPAddress && !ns.Networks.none.GlobalIPv6Address &&
    !Object.keys(h.PortBindings || {}).length && !Object.values(ns.Ports || {}).some(Boolean) &&
    !h.PublishAllPorts && !h.Privileged && !h.Binds?.length && !h.VolumesFrom?.length &&
    !h.ExtraHosts?.length && !h.Links?.length && !h.Devices?.length && h.PidMode !== 'host' &&
    h.IpcMode !== 'host' && h.RestartPolicy.Name === 'no' && h.ReadonlyRootfs && h.CapDrop.includes('ALL') &&
    h.SecurityOpt.includes('no-new-privileges') && h.LogConfig.Type === 'local' &&
    equal(Object.keys(h.Tmpfs).sort(), ['/home/node/.cache','/tmp']), 'isolation drift');
  const args = createSpec(name, IMAGE);
  requireCheck(equal(c.Config.Entrypoint, ['/bin/sh']) && equal(c.Config.Cmd, args.slice(-2)) &&
    h.Init === true && !h.CapAdd?.length && !h.DeviceRequests?.length &&
    !h.Dns?.length && !h.DnsSearch?.length, 'unexpected launcher');
  const expected = [...image.Config.Env, ...args.filter((v,i) => args[i-1] === '--env')];
  const actual = c.Config.Env;
  requireCheck(!actual.some(v => /^(PG|SUPABASE|STRIPE|TWILIO|OPENAI|AWS_|DB_POSTGRESDB_|N8N_ENCRYPTION_KEY|QUEUE_|WA_TEST|.*_TOKEN=|.*_PASSWORD=|.*_SECRET=)/i.test(v)),
    'unexpected private settings');
  const byKey = entries => Object.fromEntries(entries.map(line =>
    [line.split('=',1)[0],line.slice(line.indexOf('=')+1)]));
  requireCheck(equal(byKey(actual),byKey(expected)) && new Set(actual.map(s => s.split('=',1)[0])).size === actual.length,
    'unexpected environment');
}

// No service calls in plan or render. Host creation and docker exec require the separate operator procedure.
function main([mode, root, ...extra]) {
  const flows = packet(root);
  if (mode === 'plan') {
    for (const name of ['blank','stage','release','watch']) new Function(render(name,flows));
    const args = createSpec('wa97c1q_s3_' + '0'.repeat(32), IMAGE);
    requireCheck(args.includes('--pull=never') && args.includes('none') && args.includes('--read-only') &&
      args.includes('DB_TYPE=sqlite') && !args.some(a => a.includes('a2-approved')), 'launcher drift');
    console.log(JSON.stringify({ image:IMAGE, version, drafts:flows.map(w=>({
      name:w.name, nodes:w.nodes.length, disabled:w.nodes.filter(n=>n.disabled).map(n=>n.name),
      digest:digest(JSON.stringify(w)),
    })), materialized:false }));
  } else if (mode === 'args') {
    process.stdout.write(JSON.stringify(createSpec(extra[0],extra[1])));
  } else if (mode === 'scope') {
    checkIsolation(JSON.parse(fs.readFileSync(0,'utf8')), ...extra);
    console.log('Storage, ownership, environment and network checks passed.');
  } else {
    requireCheck(['blank','stage','release','watch'].includes(mode) && !extra.length, 'unknown action');
    process.stdout.write(render(mode, flows));
  }
}

if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch { console.error('HOLD: C1 projection, isolation or packet mismatch'); process.exitCode = 1; }
}
module.exports = {packet, verifyRows, createSpec, checkIsolation, render};
