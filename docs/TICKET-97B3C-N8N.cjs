'use strict';

// Operator-side offline qualification. Uses only built-ins and the approved local image.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { isDeepStrictEqual: equal } = require('node:util');

const VERSION = '2.50.12';
const DIGEST = 'sha256:c3bbd8f0b599f729a494b6110e82f37ea7c3e3853ead29987942e9d5f5ef8efc';
const IMAGE = 'docker.n8n.io/n8nio/n8n@' + DIGEST;
const SOURCE = 'd333d874808d2f98be3fa2b45c8277852460bf72';
const CHECKPOINT = '2f888b48e4567c9ba50cbe9d436dcada281a02bc';
const ROOT = path.resolve(__dirname, '..');
const RUN = '/private/tmp/wa97c.z592njb1';
const LABEL = 'dietavity.wa97c.run';
const NAMES = [
  "Dietavity Sales Engine (Ticket 10)",
  "Dietavity Stripe Checkout Sandbox",
  "Dietavity WhatsApp Payments (Ticket 97B.3B)"
];
const SESSIONS = ['checkout.session.completed', 'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed'];
const PREFIX = 'wa97c_a2_';
const HOME = '/home/node/.n8n';

function check(ok, reason) {
  if (!ok) throw Object.assign(new Error(reason), { code: 'A2_CHECK' });
}

function sha(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function failureReason(error) {
  if (error?.code === 'A2_CHECK') return 'validation failed';
  if (error?.code === 'ETIMEDOUT') return 'timeout';
  if (Number.isInteger(error?.status)) return 'exit ' + error.status;
  if (error?.code === 'ENOENT') return 'missing executable or file';
  if (error instanceof ReferenceError) return 'ReferenceError';
  if (error instanceof TypeError) return 'TypeError';
  return 'unclassified failure';
}

function command(bin, args, options = {}) {
  try {
    return execFileSync(bin, args, {
      cwd: ROOT, encoding: 'utf8', timeout: 120000, maxBuffer: 16 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'pipe'], ...options,
    }).trim();
  } catch (error) {
    // The serialized entry point classifies CLI errors without exposing their contents.
    if (bin !== 'docker' && bin !== 'git') throw error;
    const status = failureReason(error);
    // Docker start errors are external input, even if they resemble our offline CLI marker.
    if (bin === 'docker' && args[2] === 'start') {
      const stderr = error.stderr?.toString() || '';
      let reason = 'unclassified failure';
      if (/compression cannot be enabled when max [a-z ]+ is 1\b/i.test(stderr)) {
        reason = 'local logging driver conflict. max-file=1 requires compress=false';
      } else if (/logging driver/i.test(stderr)) {
        reason = 'logging driver initialization failed';
      }
      throw new Error('A2 container start failed (' + status + '). ' + reason +
        '. Retain the recorded container ID and volume for review.');
    }
    if (bin === 'docker' && args[2] === 'exec' && args[3] === '-i') {
      // Accept only fixed diagnostics from the serialized program.
      const block = error.stderr?.toString().match(
        /^Offline check blocked: (version|signature|catalog|import|health|inventory) (timeout|exit \d+|missing executable or file|ReferenceError|TypeError|validation failed|unclassified failure)$/m);
      if (block) throw new Error('A2 ' + block[1] + ' failed (' + block[2] + ')');
      throw new Error('A2 runtime probe failed (' + status + ')');
    }
    throw new Error(bin + ' ' + args.slice(bin === 'git' ? 0 : 2, bin === 'git' ? 1 : 4).join(' ') +
      ' failed (' + status + ')');
  }
}

function git(...args) {
  return command('git', args, { env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' } });
}

function inspectGraph(w) {
  check(w.active === false && !w.activeVersionId && !w.isArchived, 'active or archived source');
  const byName = new Map(w.nodes.map(n => [n.name, n]));
  check(byName.size === w.nodes.length && new Set(w.nodes.map(n => n.id)).size === w.nodes.length, 'duplicate nodes');
  let edges = 0;
  for (const n of w.nodes) {
    check(n.id && n.name && n.type && n.typeVersion > 0 && n.parameters && n.position.length === 2, 'node shape');
    if (n.type.endsWith('.code')) {
      check((n.parameters.language ?? 'javaScript') === 'javaScript', 'unexpected runner language');
      // Parse the function body without evaluating any workflow, expression or Code node.
      try { new vm.Script('(async function () {\n' + n.parameters.jsCode + '\n})'); }
      catch { throw new Error('Code syntax in ' + w.name + '/' + n.name); }
    }
  }
  for (const [from, outputs] of Object.entries(w.connections)) {
    check(byName.has(from), 'dangling source');
    for (const [kind, ports] of Object.entries(outputs)) {
      for (const port of ports) {
        const unique = new Set();
        for (const edge of port) {
          check(byName.has(edge.node) && edge.type === kind && Number.isInteger(edge.index) &&
            edge.index >= 0 && !unique.has(edge.node + ':' + edge.index), 'invalid edge');
          unique.add(edge.node + ':' + edge.index);
          edges++;
        }
      }
    }
  }
  return { nodes: w.nodes.length, edges };
}

function drafts(sources) {
  return sources.map((w, i) => {
    const counts = inspectGraph(w);
    check(w.name === NAMES[i] && counts.nodes === [263, 27, 20][i] &&
      counts.edges === [298, 28, 20][i], 'unexpected graph size or identity');
    const stripes = w.nodes.filter(n => n.type.endsWith('.stripeTrigger'));
    check(stripes.length === 1 && equal(stripes[0].parameters.events,
      i === 2 ? SESSIONS : SESSIONS.slice(0, 1)), 'Stripe events changed');
    const next = w.connections[stripes[0].name].main;
    check(next.length === 1 && next[0].length === 1, 'Stripe must have a single consumer');
    const child = w.nodes.find(n => n.name === next[0][0].node);
    if (i < 2) {
      const code = child.parameters.jsCode;
      check(child.type.endsWith('.code') && code.includes('wa90') && code.includes('wa_attempt') &&
        code.includes('client_reference_id') && code.includes('return []'), 'legacy marker exclusion');
      if (i === 0) check(w.nodes.some(n => n.parameters.query?.includes('public.reserve_wa_checkout(')), 'sales reservation');
    } else {
      check(child.type.endsWith('.postgres') && child.parameters.query.includes('public.wake_wa_checkout(') &&
        !w.connections[child.name], 'wake must terminate after matching');
      const api = w.nodes.filter(n => n.type.endsWith('.httpRequest'));
      check(api.length === 5 && api.every(n => /^=?https:\/\/api\.stripe\.com\/v1\//.test(n.parameters.url) &&
        n.parameters.options.timeout === 20000 && n.retryOnFail === false &&
        n.parameters.nodeCredentialType === 'stripeApi'), 'Stripe read or write contract');
      const posts = api.filter(n => n.parameters.method === 'POST');
      check(posts.length === 1 && posts[0].parameters.url.endsWith('/checkout/sessions'), 'checkout POST');
      const headers = posts[0].parameters.headerParameters.parameters;
      const form = Object.fromEntries(posts[0].parameters.bodyParameters.parameters.map(x => [x.name,x.value]));
      check(headers.some(h => h.name === 'Idempotency-Key' && h.value.includes('$json.attempt')) &&
        form.mode === 'payment' && form['metadata[purchase_type]'] === 'wa90' &&
        form['payment_method_types[0]'] === 'card' && form['payment_method_types[1]'] === 'oxxo', 'offer binding');
      const schedules = w.nodes.filter(n => n.type.endsWith('.scheduleTrigger'));
      check(schedules.length === 2 && schedules.every(n => n.parameters.rule.interval[0].minutesInterval === 1),
        'recovery schedules');
      check(w.nodes.filter(n => n.type.endsWith('.postgres')).length === 5 &&
        w.nodes.some(n => n.type.endsWith('.twilio') && n.retryOnFail === false), 'worker ledger and notice');
      check(!/(?:[sr]k_(?:live|test)_|whsec_|Bearer\s+[\w-]{12}|-----BEGIN .*KEY-----)/i.test(JSON.stringify(w)),
        'unexpected literal in worker');
    }
    // Project by allowlist. Keep full worker parameters and the two legacy
    // Stripe guards; omit unrelated destinations, identities, prompts and data.
    const nodes = w.nodes.map(n => ({
      name: n.name, id: crypto.randomUUID(), type: n.type, typeVersion: n.typeVersion,
      position: n.position, disabled: true, retryOnFail: false,
      parameters: i === 2 || n === child || n === stripes[0] ? n.parameters : {},
      ...(n.webhookId ? { webhookId: crypto.randomUUID() } : {}),
    }));
    return {
      name: 'A2 offline ' + ['Sales', 'Legacy', 'Payments'][i], active: false, nodes,
      connections: w.connections, settings: {
        executionOrder: 'v1', saveManualExecutions: false, saveExecutionProgress: false,
        saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none', availableInMCP: false,
      },
    };
  });
}

function packet() {
  const editorFiles = ['docs/TICKET-97B3C-MAC.py', 'test/ticket-97b3c-mac.test.js',
    'docs/TICKET-97B3C-SANDBOX-RUNBOOK.md', 'docs/TICKET-97B3C-N8N.cjs', 'test/ticket-97b3c-n8n.test.js'];
  git('merge-base', '--is-ancestor', CHECKPOINT, 'HEAD');
  git('merge-base', '--is-ancestor', SOURCE, CHECKPOINT);
  const delta = git('diff', '--no-renames', '--name-only', SOURCE, 'HEAD').split('\n');
  check(delta.every(x => editorFiles.includes(x)) &&
    !git('status', '--porcelain', '--', ...editorFiles, ...NAMES.map(n => 'n8n/'+n+'.json')), 'review packet or checkout drift');
  console.log('Qualification commit:', git('rev-parse','HEAD'));
}

function offline() {
  const sources = NAMES.map(name => {
    const file = 'n8n/' + name + '.json';
    const source = fs.readFileSync(path.join(ROOT, file));
    check(git('rev-parse', SOURCE + ':' + file) === git('hash-object', '--no-filters', '--', file), 'snapshot drift: ' + file);
    const w = JSON.parse(source);
    console.log(JSON.stringify({ file, sha256: sha(source), ...inspectGraph(w) }));
    return w;
  });
  const flows = drafts(sources);
  const codeNodes = sources.flatMap(w => w.nodes.filter(n => n.type.endsWith('.code')));
  const eventNode = flows[2].nodes.find(n => n.type.endsWith('.stripeTrigger'));
  console.log(JSON.stringify({ source: SOURCE, pin: CHECKPOINT, codeParsed: codeNodes.length,
    candidateApi: eventNode.parameters.apiVersion, expectedEvents: SESSIONS, image: IMAGE }));
  return flows;
}

// Executed by the image's own Node runtime through stdin. No n8n API session,
// HTTP callback or provider client. The only inputs are synthetic bytes.
async function stripeProbe(type, events) {
  const trigger = new type();
  const desc = trigger.description;
  check(desc.name === 'stripeTrigger' && desc.version === 1 && typeof trigger.webhook === 'function',
    'unknown Stripe Trigger shape');
  const hook = desc.webhooks.find(w => w.name === 'default');
  check(hook.httpMethod === 'POST' && hook.responseMode === 'onReceived', 'unexpected acknowledgement mode');
  const advertised = desc.properties.find(p => p.name === 'events').options.map(o => o.value);
  check(advertised.includes(events[0]) && desc.properties.some(p => p.name === 'apiVersion'), 'missing Stripe fields');

  // Inspect the function as text ONLY. Never call the endpoint-management methods.
  const registration = Function.prototype.toString.call(trigger.webhookMethods.default.create);
  check(/getNodeParameter\(['"]events['"]/.test(registration) && /enabled_events:\s*events\b/.test(registration) &&
    /\.api_version\s*=/.test(registration) && /\.webhookSecret\s*=/.test(registration) &&
    /webhook_endpoints/.test(registration), 'registration path needs review');

  const secret = crypto.randomBytes(32).toString('hex');
  const other = crypto.randomBytes(32).toString('hex');
  const timestamp = Math.floor(Date.now()/1000);
  async function fixture(event, variant) {
    const body = { type: event, id: 'evt_offline_fixture' };
    const raw = Buffer.from(JSON.stringify(body, null, 2));
    const key = variant === 'credential' ? other : secret;
    const ts = variant === 'stale' ? timestamp - 3600 : timestamp;
    const signed = crypto.createHmac('sha256', key).update(String(ts) + '.').update(raw).digest('hex');
    const header = variant === 'missing' || variant === 'unset' ? undefined :
      't=' + ts + ',v1=' + (variant === 'bad' ? '0'.repeat(64) : signed);
    const request = {
      body, header: name => name.toLowerCase() === 'stripe-signature' ? header : undefined,
      rawBody: variant === 'tamper' ? Buffer.concat([raw, Buffer.from(' ')]) : raw,
    };
    let status;
    const response = {
      status(n) { status = n; return this; }, send() { return this; }, end() { return this; },
    };
    const result = await trigger.webhook.call({
      getBodyData: () => body, getRequestObject: () => request, getResponseObject: () => response,
      getWorkflowStaticData: () => ['unset','credential'].includes(variant) ? {} : { webhookSecret: secret },
      getCredentials: async () => ({ signatureSecret: variant === 'unset' ? '' : other }),
      getNodeParameter: name => { check(name === 'events', 'unknown fixture parameter'); return events; },
      helpers: { returnJsonArray: value => [{ json: value }] },
    });
    if (status === 401 && !result.workflowData && result.noWebhookResponse) return '401';
    if (!status && result.workflowData?.[0]?.length === 1 &&
        result.workflowData[0][0].json.type === event) return 'accepted';
    if (!status && !result.workflowData) return 'filtered';
    throw Error('unexpected synthetic response');
  }
  const fixtures = {};
  for (const event of events) {
    fixtures[event] = await fixture(event, 'valid');
    check(fixtures[event] === 'accepted', 'literal event filter');
  }
  for (const variant of ['bad', 'missing', 'stale', 'tamper']) {
    fixtures[variant] = await fixture(events[0], variant);
    check(fixtures[variant] === '401', 'signature rejection: ' + variant);
  }
  fixtures.unknown = await fixture('test.unsubscribed_event', 'valid');
  fixtures.credential = await fixture(events[0], 'credential');
  fixtures.unset = await fixture(events[0], 'unset');
  check(fixtures.unknown === 'filtered' && fixtures.credential === 'accepted', 'filter/credential behavior');
  return { trigger: desc.version, mode: hook.responseMode, advertised: events.filter(e => advertised.includes(e)),
    missingOptions: events.filter(e => !advertised.includes(e)), forwardsEventsInCode: true, fixtures };
}

// These functions are also sent to the pinned container, without host secrets or paths.
function installed(dir, type) {
  const root = fs.realpathSync(path.join(dir, 'node_modules', type));
  const json = relative => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
  return { root, pkg: json('package.json'), types: json('dist/types/nodes.json') };
}

function verifyCatalog(dir, flows) {
  const catalog = new Map();
  for (const pkg of ['n8n-nodes-base', '@n8n/n8n-nodes-langchain']) {
    const { types } = installed(dir, pkg);
    for (const d of types) {
      const name = d.name.startsWith(pkg + '.') ? d.name : pkg + '.' + d.name;
      if (!catalog.has(name)) catalog.set(name, new Set());
      for (const v of [d.version].flat()) catalog.get(name).add(v);
    }
  }
  const unsupported = new Set();
  for (const f of flows) for (const node of f.nodes) {
    if (!catalog.get(node.type)?.has(node.typeVersion)) unsupported.add(node.type + '@' + node.typeVersion);
  }
  check(!unsupported.size, 'installed registry mismatch: ' + [...unsupported].join(', '));
}

function verifyStored(actual, flows) {
  check(actual.length === 3 && new Set(actual.map(w => w.name)).size === 3, 'unexpected workflow inventory');
  return flows.map(flow => {
    const w = actual.find(row => row.name === flow.name);
    check(w && w.active === 0 && w.activeVersionId === null && !w.isArchived, 'workflow published, missing or archived');
    const clean = v => v == null || Object.keys(JSON.parse(v) ?? {}).length === 0;
    const settings = JSON.parse(w.settings || '{}');
    check(clean(w.staticData) && clean(w.pinData) && !settings.errorWorkflow &&
      settings.saveDataSuccessExecution === 'none' && settings.saveDataErrorExecution === 'none' &&
      settings.saveManualExecutions === false && settings.saveExecutionProgress === false, 'unexpected stored state');
    const nodes = JSON.parse(w.nodes);
    check(nodes.length === flow.nodes.length && nodes.every(n => n.disabled === true && !Object.keys(n.credentials || {}).length && !n.retryOnFail),
      'node enabled, retryable or bound');
    const projection = list => list.map(({ name, type, typeVersion, parameters }) =>
      ({ name, type, typeVersion, parameters })).sort((a,b) => a.name.localeCompare(b.name));
    check(equal(projection(nodes), projection(flow.nodes)) && equal(JSON.parse(w.connections), flow.connections),
      'round-trip topology or parameters changed: ' + flow.name);
    return { name: flow.name, nodes: nodes.length, active: false, published: false, credentials: 0 };
  });
}

function inventory(flows) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync('/home/node/.n8n/database.sqlite', { readOnly: true });
  try {
    const actual = db.prepare('SELECT name,active,activeVersionId,isArchived,nodes,connections,settings,staticData,pinData FROM workflow_entity').all();
    for (const table of ['credentials_entity','webhook_entity','execution_entity']) {
      check(db.prepare('SELECT count(*) AS n FROM ' + table).get().n === 0, 'nonempty ' + table);
    }
    return verifyStored(actual, flows);
  } finally {
    db.close();
  }
}

async function importOnly(flows, events, version) {
  probe.phase = 'version';
  check(process.arch === 'arm64' && process.platform === 'linux' && process.getuid() !== 0, 'expected non-root Linux arm64');
  const dir = '/usr/local/lib/node_modules/n8n';
  check(fs.readdirSync('/home/node/.n8n').length === 0, 'empty storage required');
  const reported = command('n8n', ['--version']).split('\n').at(-1);
  check(reported === version && JSON.parse(fs.readFileSync(path.join(dir, 'package.json'))).version === version,
    'CLI or package version mismatch');
  probe.phase = 'signature';
  const base = installed(dir, 'n8n-nodes-base');
  const file = base.pkg.n8n.nodes.find(f => f.endsWith('/Stripe/StripeTrigger.node.js'));
  check(file, 'Stripe Trigger absent from base package');
  const implementation = path.join(base.root, file);
  // Credential fixture only. There is no key or secret from a user or a provider.
  const loaded = require(implementation);
  const stripe = await stripeProbe(loaded.StripeTrigger, events);
  check(stripe.mode === 'onReceived', 'trigger acknowledgement changed');
  probe.phase = 'catalog';
  verifyCatalog(dir, flows);
  probe.phase = 'import';
  check(!fs.existsSync('/home/node/.n8n/database.sqlite'), 'unexpected database before import');
  const stage = '/tmp/wa97c-drafts.json';
  fs.writeFileSync(stage, JSON.stringify(flows), { mode: 0o600, flag: 'wx' });
  try {
    command('n8n', ['import:workflow', '--input=' + stage, '--activeState=false']);
  } finally {
    fs.unlinkSync(stage);
  }
  const stored = inventory(flows);
  console.log(JSON.stringify({ version: reported, arch: process.arch, node: process.versions.node,
    base: base.pkg.version, moduleHash: sha(fs.readFileSync(implementation)), stripe, stored }));
}

function runnerIdentity(proc) {
  const node = proc.readlinkSync('/proc/self/exe');
  check(path.basename(node) === 'node', 'unexpected probe executable');

  function live(pid) {
    const stat = proc.readFileSync('/proc/' + pid + '/stat', 'utf8');
    // The comm field can contain spaces and parentheses. Fields 3, 4 and 22 follow it.
    const fields = stat.slice(stat.lastIndexOf(') ') + 2).split(' ');
    check(stat.startsWith(pid + ' (') && ['R','S','D'].includes(fields[0]) &&
      /^[1-9]\d*$/.test(fields[19]) && proc.readlinkSync('/proc/' + pid + '/exe') === node,
      'invalid Node process or start ticks');
    return { parent: fields[1], ticks: fields[19] };
  }

  const matches = [];
  for (const pid of proc.readdirSync('/proc').filter(name => /^[1-9]\d*$/.test(name))) {
    let argv;
    try {
      argv = proc.readFileSync('/proc/' + pid + '/cmdline', 'utf8').split('\0').filter(Boolean);
    } catch (error) {
      if (error.code === 'ENOENT') continue; // An unrelated process exited during the scan.
      throw error;
    }
    const titled = argv.length === 1 && argv[0] === 'n8n task-runner';
    const script = argv.slice(1).find(arg => !arg.startsWith('-'));
    const original = path.basename(argv[0] || '') === 'node' &&
      /(?:^|\/)task-runner\/dist\/start\.js$/.test(script || '');
    if (!titled && !original) continue;

    const child = live(pid);
    check(/^[1-9]\d*$/.test(child.parent) && child.parent !== pid && child.parent !== '1',
      'missing runner parent');
    // --init owns PID 1 and the startup shell execs n8n start in place.
    const editor = live(child.parent);
    check(editor.parent === '1' && BigInt(editor.ticks) <= BigInt(child.ticks), 'unexpected editor ancestry');
    matches.push([pid, child.ticks, child.parent, editor.ticks].join(':'));
  }
  check(matches.length === 1, 'expected one live JavaScript task runner');
  return matches[0];
}

async function health() {
  check(fs.readFileSync('/proc/net/route','utf8').trim().split('\n').slice(1)
    .every(line => line.trim().split(/\s+/)[1] !== '00000000'), 'unexpected IPv4 default route');
  const interfaces = Object.keys(require('node:os').networkInterfaces());
  if (interfaces.length !== 1 || interfaces[0] !== 'lo') throw Error('loopback required');
  for (const endpoint of ['5678/healthz', '5678/healthz/readiness', '5679/healthz']) {
    const response = await fetch('http://127.0.0.1:' + endpoint, {
      signal: AbortSignal.timeout(2500), redirect: 'error',
    });
    if (response.status !== 200 || (await response.json()).status !== 'ok') throw Error('not ready');
  }
  return runnerIdentity(fs);
}


const ENV = {
  DB_TYPE: 'sqlite', N8N_USER_FOLDER: '/home/node',
  HTTP_PROXY: '', HTTPS_PROXY: '', ALL_PROXY: '', http_proxy: '', https_proxy: '', all_proxy: '',
  NO_PROXY: '*', no_proxy: '*',
  N8N_HOST: '127.0.0.1', N8N_LISTEN_ADDRESS: '127.0.0.1', N8N_PORT: '5678',
  N8N_PROTOCOL: 'http', WEBHOOK_URL: 'http://127.0.0.1:5678/',
  N8N_RUNNERS_ENABLED: 'true', N8N_RUNNERS_MODE: 'internal',
  N8N_RUNNERS_BROKER_LISTEN_ADDRESS: '127.0.0.1', N8N_RUNNERS_BROKER_PORT: '5679',
  N8N_PYTHON_ENABLED: 'false', N8N_DIAGNOSTICS_ENABLED: 'false',
  N8N_VERSION_NOTIFICATIONS_ENABLED: 'false', N8N_TEMPLATES_ENABLED: 'false',
  N8N_COMMUNITY_PACKAGES_ENABLED: 'false', N8N_PERSONALIZATION_ENABLED: 'false',
  N8N_PUBLIC_API_DISABLED: 'true', N8N_LOG_OUTPUT: 'console', N8N_BLOCK_ENV_ACCESS_IN_NODE: 'true',
  N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS: 'true', N8N_LOG_LEVEL: 'info',
  EXECUTIONS_DATA_SAVE_ON_SUCCESS: 'none', EXECUTIONS_DATA_SAVE_ON_ERROR: 'none',
  EXECUTIONS_DATA_SAVE_MANUAL_EXECUTIONS: 'false', EXECUTIONS_DATA_SAVE_ON_PROGRESS: 'false',
  GENERIC_TIMEZONE: 'America/Mexico_City', TZ: 'UTC',
};

function docker(...args) {
  return command('docker', ['--context', 'desktop-linux', ...args]);
}

function selected(kind, target, fields) {
  const fmt = '[' + fields.split(' ').map(key => '{{json .' + key + '}}').join(',') + ']';
  return JSON.parse(docker(kind, 'inspect', '--format', fmt, target));
}

function desktop() {
  check(process.platform === 'darwin' && process.arch === 'arm64' &&
    !Object.keys(process.env).some(k => k.startsWith('DOCKER_')), 'use a clean native Apple Silicon terminal');
  check(command('docker', ['context', 'show']) === 'desktop-linux' &&
    docker('context', 'inspect', 'desktop-linux', '--format', '{{.Endpoints.docker.Host}}') ===
      'unix://' + path.join(require('node:os').homedir(), '.docker/run/docker.sock') &&
    docker('version', '--format', '{{.Server.Version}}') === '29.8.0', 'local Desktop context/version');
}

function existingDB() {
  const st = fs.lstatSync(RUN);
  check(st.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o077) && fs.realpathSync(RUN) === RUN,
    'protected directory identity');
  function recorded(name) {
    const file = path.join(RUN, name);
    const info = fs.lstatSync(file);
    check(info.isFile() && info.uid === process.getuid() && info.size <= 65, 'invalid run ID file');
    const value = fs.readFileSync(file, 'utf8').trim();
    check(/^[0-9a-f]{64}$/.test(value), 'missing full run ID');
    return value;
  }
  const db = recorded('db.id'), net = recorded('network.id');
  const [id, running, owner, ports, endpoints, mounts] = selected('container','wa97c_db',
    'Id State.Running Config.Labels NetworkSettings.Ports NetworkSettings.Networks Mounts');
  const [volumeLabels] = selected('volume', 'wa97c_pgdata', 'Labels');
  check(volumeLabels?.[LABEL] === path.basename(RUN) && mounts.length === 1 && mounts[0].Type === 'volume' &&
    mounts[0].Name === 'wa97c_pgdata' && mounts[0].Destination === '/var/lib/postgresql/data', 'unexpected database storage');
  const [bridge, internal, members, options, labels, ipv6] = selected('network','wa97c_net',
    'Id Internal Containers Options Labels EnableIPv6');
  check(id === db && running && bridge === net && owner[LABEL] === path.basename(RUN) &&
    labels[LABEL] === path.basename(RUN) && internal === true && !ipv6 &&
    options['com.docker.network.bridge.gateway_mode_ipv4'] === 'isolated' &&
    equal(Object.keys(members), [db]) && Object.keys(endpoints).length === 1 &&
    endpoints.wa97c_net.NetworkID === net && !endpoints.wa97c_net.Gateway && !endpoints.wa97c_net.IPv6Gateway &&
    !Object.values(ports || {}).some(Boolean), 'database-only membership or context drift');
}

function verifyImage(image) {
  const [id, os, arch, digests, config] = image;
  check(typeof id === 'string' && /^sha256:[0-9a-f]{64}$/.test(id) && os === 'linux' && arch === 'arm64' &&
    Array.isArray(digests) && digests.some(d => d === IMAGE || d === 'n8nio/n8n@' + DIGEST),
    'cached digest or platform mismatch');
  // Docker Desktop may omit Volumes. Only the image's optional declaration can be absent.
  check(config && typeof config === 'object' && !Array.isArray(config), 'invalid image configuration');
  const volumes = config.Volumes ?? {};
  check(equal(volumes, {}) || equal(volumes, { [HOME]: {} }), 'unexpected image volume declarations');
  return id;
}

function isolation(info, id, name, image) {
  const [actual, container, img, labels, cfg, networks, published, mounts, running, restarts, user] = info;
  check(id === actual && container === '/' + name && img === image && labels[LABEL] === name &&
    running && restarts === 0 && user === 'node', 'unexpected editor owner, runtime or restart');
  check(cfg.NetworkMode === 'none' && equal(Object.keys(networks), ['none']) &&
    !Object.keys(cfg.PortBindings || {}).length && !cfg.PublishAllPorts &&
    !Object.values(published || {}).some(Boolean) && !cfg.Privileged &&
    !cfg.Binds?.length && !cfg.VolumesFrom?.length && !cfg.Devices?.length &&
    !cfg.ExtraHosts?.length && !cfg.Links?.length && cfg.PidMode !== 'host' && cfg.IpcMode !== 'host' &&
    cfg.LogConfig?.Type === 'local' && cfg.CapDrop?.includes('ALL') && cfg.SecurityOpt?.includes('no-new-privileges') &&
    cfg.RestartPolicy.Name === 'no' && cfg.ReadonlyRootfs, 'container isolation drift');
  check(Object.keys(cfg.Tmpfs || {}).sort().join(',') === '/home/node/.cache,/tmp', 'unexpected scratch paths');
  const disk = mounts.filter(m => m.Type !== 'tmpfs');
  check(disk.length === 1 && disk[0].Type === 'volume' && disk[0].Destination === HOME &&
    disk[0].Name === name && disk[0].RW, 'unexpected storage');
}

function scoped(id, name, image) {
  const keys = docker('container','inspect','--format',
    '{{range .Config.Env}}{{println (index (split . "=") 0)}}{{end}}',id);
  check(!keys.split('\n').some(k => /^(PG|SUPABASE|STRIPE|TWILIO|OPENAI|AWS_|DB_POSTGRESDB_|N8N_ENCRYPTION_KEY)/i.test(k)),
    'unexpected credential or external database environment');
  const info = selected('container', id, 'Id Name Image Config.Labels HostConfig NetworkSettings.Networks NetworkSettings.Ports Mounts State.Running RestartCount Config.User');
  isolation(info, id, name, image);
  const [labels, driver, options] = selected('volume', name, 'Labels Driver Options');
  check(labels[LABEL] === name && driver === 'local' && !Object.keys(options || {}).length &&
    docker('ps', '-aq', '--no-trunc', '--filter', 'volume=' + name) === id, 'storage ownership or attachment drift');
  existingDB();
}

function createArgs(name, image) {
  return ['create','--pull=never','--platform','linux/arm64','--name',name,'--label',LABEL+'='+name,
    '--user','node','--init','--network','none','--restart=no',
    '--log-driver=local','--log-opt','max-size=4m','--log-opt','max-file=1','--log-opt','compress=false',
    '--cap-drop=ALL','--security-opt','no-new-privileges','--read-only',
    '--mount','type=volume,src='+name+',dst='+HOME,
    '--tmpfs','/home/node/.cache:rw,nosuid,nodev,uid=1000,gid=1000,mode=0700,size=256m',
    '--tmpfs','/tmp:rw,nosuid,nodev,mode=1777,size=128m',
    ...Object.entries(ENV).flatMap(([k,v]) => ['--env', k+'='+v]),
    '--entrypoint','/bin/sh', image, '-ec',
    'i=0; while [ "$i" -lt 600 ]; do if [ -f /tmp/a2-approved ]; then exec n8n start; fi; sleep 1; i=$((i+1)); done; exit 1'];
}

function start(image) {
  const name = PREFIX + crypto.randomBytes(12).toString('hex');
  for (const [kind, fields] of [['ps',['-a','--format','{{.Names}}']],
    ['volume',['ls','--format','{{.Name}}']],['network',['ls','--format','{{.Name}}']]]) {
    const used = docker(kind,...fields);
    check(!used.split('\n').some(n => n.startsWith(PREFIX)), 'previous A2 resource: HOLD');
  }
  // docker volume create can return an existing volume. Verify our unpredictable label.
  check(docker('volume','create','--driver','local','--label',LABEL+'='+name,name) === name, 'named volume');
  const [labels,driver,opts] = selected('volume', name,'Labels Driver Options');
  check(labels[LABEL] === name && driver === 'local' && !Object.keys(opts || {}).length &&
    !docker('ps','-aq','--filter','volume='+name), 'volume collision');
  console.log('A2 clean local volume:', name);
  const id = docker(...createArgs(name,image));
  check(/^[0-9a-f]{64}$/.test(id), 'container ID');
  console.log('A2 container ID:', id);
  docker('start',id);
  scoped(id,name,image);
  return { id, name };
}

// Pass scripts and data to the sandbox through stdin. No bind mount, daemon
// socket, credential export, user file or provider address enters the command.
function runtimeProgram(task, flows) {
  const functions = [check, sha, failureReason, command, stripeProbe, installed, verifyCatalog,
    verifyStored, inventory, runnerIdentity, health, importOnly];
  return [
    "'use strict';",
    "const { execFileSync } = require('node:child_process');",
    "const probe = { phase: 'runtime' };",
    "const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');",
    "const equal=require('node:util').isDeepStrictEqual, ROOT='/home/node';",
    ...functions.map(fn => fn.toString()),
    'const flows=' + JSON.stringify(flows) + ';',
    '(async()=>{' + task + '})().catch(error => {',
    '  console.error("Offline check blocked:", probe.phase, failureReason(error));',
    '  process.exitCode = 1;',
    '});',
  ].join('\n');
}

function inside(id, task, flows) {
  const input = runtimeProgram(task, flows);
  const output = command('docker', ['--context','desktop-linux','exec','-i',id,'node','-'],
    { input, timeout: 300000 });
  try { return JSON.parse(output); }
  catch { throw Error('unexpected output from container-local probe'); }
}

async function qualify(mode, arg) {
  packet();
  const flows = offline();
  if (mode === 'plan') return console.log('PLAN only: source validation passed; imports and runtime untested.');
  desktop();
  existingDB();
  const image = verifyImage(selected('image', IMAGE, 'Id Os Architecture RepoDigests Config'));
  console.log(JSON.stringify({ imageId: image, digest: DIGEST, platform: 'linux/arm64', dbMembership: 'unchanged' }));
  let id = arg, name;
  if (mode === 'qualify') {
    ({ id, name } = start(image));
    console.log('A2: verifying version, registry and synthetic signatures before CLI import');
    const evidence = inside(id, 'await importOnly(flows,' + JSON.stringify(SESSIONS) + ',"' + VERSION + '");', flows);
    console.log(JSON.stringify(evidence));
    console.log('Offline checks complete. Signing material absent:', Object.entries(evidence.stripe.fixtures)
      .find(([key]) => ['unset', 'noSecret'].includes(key))?.[1] === 'accepted'
      ? 'unsigned accepted: HOLD ingress' : 'review unset case');
    scoped(id,name,image);
    docker('exec',id,'node','-e',"require('node:fs').writeFileSync('/tmp/a2-approved','1',{flag:'wx'})");
  } else {
    check(/^[a-f0-9]{64}$/.test(id || ''), 'provide the recorded full A2 ID');
    [name] = selected('container',id,'Name');
    name = name.slice(1);
    check(/^wa97c_a2_[0-9a-f]{24}$/.test(name), 'not an A2 container');
    scoped(id,name,image);
  }
  const deadline = Date.now() + 150000;
  let previous;
  while (Date.now() < deadline) {
    const logs = docker('logs','--tail','200',id);
    let identity;
    if (/Registered runner "JS Task Runner"/.test(logs)) {
      try { identity = inside(id, 'probe.phase="health"; console.log(JSON.stringify(await health()))', []); } catch { /* booting */ }
      if (identity && identity === previous) {
        scoped(id,name,image);
        const rows = inside(id, 'probe.phase="inventory"; console.log(JSON.stringify(inventory(flows)))', flows);
        scoped(id,name,image);
        console.log(JSON.stringify({version: VERSION, imageId: image, digest: DIGEST, network: 'none',
          at: new Date().toISOString(), hostPorts: 0, health: 'ok', readiness: 'ok', broker: 'ok', jsRegisteredAndLive: true, rows,
          credentials: 0, registeredWebhooks: 0, executions: 0, providerQualification: 'HOLD'}));
        return;
      }
    }
    previous = identity;
    await new Promise(resolve => setTimeout(resolve, 2500));
  }
  throw Error('editor, broker or registered JavaScript child unavailable');
}

if (require.main === module) {
  const [mode, arg, extra] = process.argv.slice(2);
  check(!extra && ((['qualify','plan'].includes(mode) && !arg) || mode === 'status'),
    'usage: plan | qualify | status FULL_ID');
  qualify(mode, arg).catch(error => { console.error('HOLD:', error.message); process.exitCode = 1; });
}
module.exports = { runtimeProgram, drafts, offline, verifyImage, isolation, verifyStored, stripeProbe, createArgs, DIGEST, IMAGE, SESSIONS, HOME };
