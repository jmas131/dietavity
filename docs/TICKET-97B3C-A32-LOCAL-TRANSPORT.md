# Ticket 97B.3C A3.2 · Mac loopback transport

**PASS · operator verified on draft PR #32 at `8eba58a`.** The installed Node ingress and isolated n8n receiver passed TLS verification, Header Auth, signature controls, all three event types and the receiver-down retry check. The operator temporarily selected OpenSSL 3.6.3 through the qualification shell’s `PATH` for certificate generation. The selection lasted only for that shell. For reproducibility, the temporary selection pattern is `export PATH="$OPENSSL3_BIN:$PATH"` with `OPENSSL3_BIN` pointing to the existing 3.6.3 binary directory. Verify `openssl version` in that shell and close it afterward. Preserve the original A1 and A2 baselines and both commercial gates OFF.

The operator reported the following evidence.

```text
Transport checks complete 5 handoff attempts.
```

The reviewed procedure below is retained for provenance. It exercised the disconnected receiver. The guarded payment worker and the provider endpoint require separate qualification.

Use a clean native Apple Silicon terminal at the reviewed PR root, local Docker Desktop 29.8.0, Node 20+, npm with a complete offline lockfile cache and OpenSSL 3 on PATH. Require the cached [A2 digest](TICKET-97B3C-N8N.cjs) `sha256:c3bbd8f0b599f729a494b6110e82f37ea7c3e3853ead29987942e9d5f5ef8efc` and installed n8n 2.50.12. Missing inputs mean HOLD. Keep tracing off. Retain only the evidence listed below.

One disposable container provides both processes with the same loopback. The clients run inside it too. Only the temporary copy of the private receiver is published to register its local webhook. Approval covers temporary n8n SQLite metadata in this container’s RAM for synthetic credentials and local workflow registration. Application and payment database access stays prohibited.

### Historical operator block · completed

The block uses Bash on macOS. The [n8n CLI](https://docs.n8n.io/hosting/cli-commands/) imports only the synthetic credential and the private projection. It copies the reviewed ingress module, the generated receiver and offline dependencies. It supplies no dotfiles, real keys or database settings. The local Express harness mounts the actual route with its default HTTPS handoff. Starting the whole website would load unrelated application clients.

```bash
/bin/bash <<'MAC'
set -euo pipefail
trap 'echo "HOLD at Mac line $LINENO" >&2' ERR
umask 077
test "$(uname -sm)" = "Darwin arm64"
test -z "$(env | grep '^DOCKER_' | cut -d= -f1)"
test "$(docker context show)" = desktop-linux
d() { docker --context desktop-linux "$@"; }
test "$(d context inspect desktop-linux -f '{{.Endpoints.docker.Host}}')" = "unix://$HOME/.docker/run/docker.sock"
test "$(d version -f '{{.Server.Version}}')" = 29.8.0
base=ef3df57c6caa83bf72b110146441d9a43ce31427
git merge-base --is-ancestor "$base" HEAD
img='docker.n8n.io/n8nio/n8n@sha256:c3bbd8f0b599f729a494b6110e82f37ea7c3e3853ead29987942e9d5f5ef8efc'
d image inspect "$img" -f '{{.Id}} {{.Os}}/{{.Architecture}} {{json .RepoDigests}}'
d image inspect "$img" -f '{{range .RepoDigests}}{{println .}}{{end}}' | grep -F "${img#*@}"
test "$(d image inspect "$img" -f '{{.Os}}/{{.Architecture}}')" = linux/arm64
openssl version | grep '^OpenSSL 3\.'
dir=$(mktemp -d /private/tmp/wa97a32.XXXXXXXX)
cid=
trap 'if [[ -n "$cid" ]]; then d rm -f "$cid" >/dev/null; fi; rm -rf "$dir"' EXIT
git archive "$base" package.json package-lock.json lib/stripe-sandbox-ingress.js \
  'n8n/Dietavity Private Sandbox Wake (Ticket 97B.3C).json' | tar -xf - -C "$dir"
cd "$dir"
npm ci --offline --ignore-scripts --omit=dev --no-audit --no-fund
host=n8n-wa97.internal
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=$host" \
  -addext "subjectAltName=DNS:$host" -keyout key.pem -out cert.pem 2>/dev/null
cid=$(d run -d --rm --pull=never --network none --add-host "$host:127.0.0.1" \
  --user node --init --read-only --cap-drop ALL --security-opt no-new-privileges \
  --log-driver none --tmpfs /tmp:rw,mode=1777 --tmpfs /home/node/.n8n:rw,uid=1000,gid=1000,mode=700 \
  --tmpfs /home/node/.cache:rw,uid=1000,gid=1000,mode=700 \
  -e N8N_HOST="$host" -e N8N_LISTEN_ADDRESS=127.0.0.1 -e N8N_PORT=443 \
  -e N8N_PROTOCOL=https -e N8N_SSL_KEY=/tmp/key.pem -e N8N_SSL_CERT=/tmp/cert.pem \
  -e N8N_USER_FOLDER=/home/node -e DB_TYPE=sqlite -e N8N_DIAGNOSTICS_ENABLED=false -e N8N_VERSION_NOTIFICATIONS_ENABLED=false \
  -e N8N_PUBLIC_API_DISABLED=true -e N8N_TEMPLATES_ENABLED=false -e N8N_COMMUNITY_PACKAGES_ENABLED=false \
  -e N8N_RUNNERS_ENABLED=true -e N8N_RUNNERS_MODE=internal -e N8N_PYTHON_ENABLED=false \
  -e N8N_RUNNERS_BROKER_LISTEN_ADDRESS=127.0.0.1 -e N8N_BLOCK_ENV_ACCESS_IN_NODE=true \
  -e EXECUTIONS_DATA_SAVE_ON_SUCCESS=none -e EXECUTIONS_DATA_SAVE_ON_ERROR=none \
  --entrypoint node "$img" -e 'setTimeout(()=>process.exit(1), 900000)')
echo "Disposable ID $cid"
d inspect "$cid" -f '{{.Image}} {{.HostConfig.NetworkMode}} {{json .NetworkSettings.Ports}} {{json .Mounts}}'
test "$(d inspect "$cid" -f '{{.Image}}')" = "$(d image inspect "$img" -f '{{.Id}}')"
test -z "$(d inspect "$cid" -f '{{range .Mounts}}{{if ne .Type "tmpfs"}}unexpected{{end}}{{end}}')"
test "$(d inspect "$cid" -f '{{.HostConfig.NetworkMode}} {{len .HostConfig.PortBindings}}')" = 'none 0'
x() { d exec -i --user node -w /tmp "$cid" "$@"; }
chmod 600 key.pem
# Extract as node in the live tmpfs. Preserve modes and omit macOS metadata.
COPYFILE_DISABLE=1 tar -cf - node_modules lib n8n cert.pem key.pem | x tar -xpf -
rm key.pem
x node <<'BIND'
const fs = require('node:fs'), assert = require('node:assert/strict')
assert.equal(process.getuid(),1000,'expected node user')
assert.equal(fs.statSync('key.pem').mode & 0o777,0o600,'private TLS key mode')
assert.deepEqual(Object.keys(require('node:os').networkInterfaces()), ['lo'])
assert.ok(+fs.readFileSync('/proc/sys/net/ipv4/ip_unprivileged_port_start','utf8') <= 443,'node cannot bind TCP 443')
assert.equal(require('/usr/local/lib/node_modules/n8n/package.json').version,'2.50.12')
assert.deepEqual(fs.readdirSync('/home/node/.n8n'), [])
assert.equal(process.env.NODE_TLS_REJECT_UNAUTHORIZED,undefined)
const w = require('./n8n/Dietavity Private Sandbox Wake (Ticket 97B.3C).json')
assert.equal(w.active, false)
assert.equal(w.nodes[0].parameters.authentication,'headerAuth')
assert.equal(w.nodes[0].parameters.path,require('./lib/stripe-sandbox-ingress').PRIVATE_PATH)
assert.deepEqual(w.nodes.map(n=>n.type), ['n8n-nodes-base.webhook','n8n-nodes-base.code'])
const auth = w.nodes[0].credentials.httpHeaderAuth
auth.id = 'WA97PrivateKey01'
w.id = 'WA97Receiver0001'
const value = require('node:crypto').randomBytes(32).toString('hex')
const cred = { ...auth, type:'httpHeaderAuth', data:{name:'x-wa97-token',value} }
fs.writeFileSync('cred.json',JSON.stringify([cred]),{mode:0o600})
fs.writeFileSync('flow.json',JSON.stringify([w]))
for (const args of [
  ['import:credentials', '--input=/tmp/cred.json'],
  ['import:workflow', '--input=/tmp/flow.json', '--activeState=false'],
  ['publish:workflow', '--id=WA97Receiver0001'],
]) {
  const result = require('node:child_process').spawnSync('n8n',args,{encoding:'utf8',timeout:90000})
  if (result.status !== 0) {
    const fault = (result.stderr + result.stdout).match(/\b(EACCES|ENOENT|EPERM|EROFS|ENOSPC|SQLITE_[A-Z_]+)\b/)
    console.error('HOLD n8n',args[0],result.status,result.signal,result.error?.code || fault?.[0] || 'unknown')
    process.exit(1)
  }
}
BIND
d exec -i --user node -w /tmp -e NODE_EXTRA_CA_CERTS=/tmp/cert.pem "$cid" node <<'PROBE'
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { setTimeout: wait } = require('node:timers/promises')
const { randomBytes } = require('node:crypto')
const { webhooks } = require('stripe')
const { mountStripeSandboxIngress, ROUTE, PRIVATE_PATH, API_VERSION, EVENTS } = require('./lib/stripe-sandbox-ingress')
const host = 'n8n-wa97.internal'
assert.deepEqual(EVENTS, ['checkout.session.completed','checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed'])
const token = require('./cred.json')[0].data.value
const secret = 'whsec_' + randomBytes(32).toString('hex')
const env = { WA97_STRIPE_INGRESS:'sandbox', WA97_SANDBOX_ACCOUNT:'acct_synthetic',
  WA97_SANDBOX_SIGNING_SECRET:secret, WA97_SANDBOX_HANDOFF_TOKEN:token }
const origin = 'https://' + host
const receiver = spawn('n8n',['start'],{stdio:['ignore','pipe','pipe']})
receiver.once('error', e=>{ console.error('HOLD n8n spawn',e.code); process.exit(1) })
let fault='none', readiness='waiting for Express'
for (const stream of [receiver.stdout,receiver.stderr]) {
  stream.on('data',chunk=>{
    const code=chunk.toString().match(/\b(EACCES|EADDRINUSE|ENOENT|EPERM|EROFS|ENOSPC|SQLITE_[A-Z_]+|ERR_OSSL_[A-Z_]+)\b/)
    if (code) fault=code[0]
  })
}
const stopped = once(receiver,'exit')
const app = require('express')()
mountStripeSandboxIngress(app, env)
const server = app.listen(0,'127.0.0.1')
const json = {'content-type':'application/json'}
async function probe() {
  await once(server,'listening')
  for (let i=0; i<90; i++) {
    const r = await fetch(origin+'/healthz/readiness',{signal:AbortSignal.timeout(2000)}).catch(e=>e.cause?.code || e.name)
    readiness=typeof r==='string' ? r : r.status
    if (readiness === 200) break
    if (i===89 || receiver.exitCode !== null || receiver.signalCode) {
      console.error('HOLD n8n readiness',readiness,'attempt',i+1,
        'exit',receiver.exitCode,'signal',receiver.signalCode,'fault',fault)
      process.exit(1)
    }
    await wait(1000)
  }
  console.log('trusted readiness 200')
  for (const [options, codes] of [
    [{ca:[]}, ['DEPTH_ZERO_SELF_SIGNED_CERT','SELF_SIGNED_CERT_IN_CHAIN']],
    [{servername:'wrong.invalid'}, ['ERR_TLS_CERT_ALTNAME_INVALID']]
  ]) {
    const socket = require('node:tls').connect({host,port:443,servername:host,rejectUnauthorized:true,...options})
    await assert.rejects(once(socket,'secureConnect'), e=>{
      console.log('TLS rejection', e.code)
      return codes.includes(e.code)
    })
  }
  const hint = {event_id:'evt_1',type:EVENTS[0],session_id:'cs_test_1'}
  async function direct(key) {
    const r = await fetch(origin+'/webhook/'+PRIVATE_PATH,{method:'POST',redirect:'error',
      signal:AbortSignal.timeout(10000),body:JSON.stringify(hint),
      headers:{...json,...(key ? {'x-wa97-token':key} : {})}})
    if (key === token) {
      assert.equal(r.status,200)
      assert.ok(await r.text() === '{"accepted":true}')
    } else assert.ok([401,403].includes(r.status))
    console.log('direct',key===token?'correct':key?'wrong':'absent',r.status)
  }
  await direct(token)
  await direct()
  await direct((token[0]==='0'?'1':'0')+token.slice(1))
  await direct(token)
  let hops=0
  require('node:diagnostics_channel').subscribe('http.client.request.start',()=>{ hops++ })
  function body(type) {
    return JSON.stringify({id:'evt_'+randomBytes(8).toString('hex'),object:'event',type,
      api_version:API_VERSION,livemode:false,data:{object:{id:'cs_test_1',object:'checkout.session',
      livemode:false,metadata:{ignored:'café'}}}},null,2)
  }
  function sign(payload,age=0,key=secret) {
    return webhooks.generateTestHeaderString({payload,secret:key,timestamp:Math.floor(Date.now()/1000)-age})
  }
  async function check(label,payload,signature,status,count) {
    const before=hops
    const r=await fetch('http://127.0.0.1:'+server.address().port+ROUTE,{method:'POST',redirect:'error',
      signal:AbortSignal.timeout(6000),body:payload,headers:{...json,...(signature?{'stripe-signature':signature}:{})}})
    console.log(label,r.status,hops-before)
    assert.equal(r.status,status)
    assert.equal(hops-before,count)
  }
  for (const type of EVENTS) {
    const p=body(type)
    await check(type,p,sign(p),200,1)
  }
  const p=body(EVENTS[0])
  await check('missing',p,null,401,0)
  await check('wrong key',p,sign(p,0,'whsec_'+randomBytes(32).toString('hex')),401,0)
  await check('stale',p,sign(p,600),401,0)
  await check('tampered',p+' ',sign(p),401,0)
  delete env.WA97_SANDBOX_SIGNING_SECRET
  await check('unconfigured',p,sign(p),503,0)
  env.WA97_SANDBOX_SIGNING_SECRET=secret
  await check('restored',p,sign(p),200,1)
  assert.ok(receiver.kill('SIGTERM'))
  await stopped
  console.log('n8n exited')
  const fresh=body(EVENTS[0])
  await check('receiver down',fresh,sign(fresh),503,1)
  assert.equal(hops,5)
  console.log('Transport checks complete',hops,'handoff attempts')
}
probe().then(()=>process.exit(0),e=>{ console.error('HOLD probe',e.code||e.name,'readiness',readiness,'fault',fault); process.exit(1) })
PROBE
MAC
```

### Read the transcript

On startup failure retain the failing CLI stage or readiness result, exit status or signal and any recognized error code. For example, `EADDRINUSE` identifies a bind conflict and `EROFS` identifies a write to a read-only path. Keep raw logs, credentials and request data out of the evidence.

Require a trusted TLS readiness response, rejection of both untrusted chain and wrong DNS identity, and direct **200, denial, denial, 200**. Each denial must be HTTP 401 or 403. A different 64-hex token passes the Code node's shape check. Its rejection with the same valid body between two exact acknowledgements tests installed Header Auth. A generic Code error, redirect or webhook 404 fails this check.

The last column counts actual Node HTTPS requests per ingress POST. The local test client uses Fetch separately. Each of the three event names and the restored binding must yield **200 / 1**. The verifier requires the receiver's exact acknowledgement. All four bad signatures must yield **401 / 0**, missing configuration **503 / 0**, and a signed delivery after n8n exits **503 / 1**. Expect five attempts total, four acknowledged. A 503 means the caller can retry.

Record UTC, reviewed source, local image ID and digest, network mode, empty port bindings, event labels, statuses, counts, successful cleanup and observer verdict only. The two-node allowlist, isolated loopback, fresh settings and absence of application clients establish the zero application SQL and provider boundary. Both gates stay off by construction. Stop for review on any mismatch, timeout, extra mount, non-loopback interface or incomplete output. Keep the first failing stage. Never bypass certificate checks, change the workflow or join a network to recover.

On exit the trap removes only the returned container ID and private temporary directory. The container also expires after 15 minutes. If interrupted, confirm removal with `docker --context desktop-linux ps -a --no-trunc --filter id=FULL_DISPOSABLE_ID` using the printed full ID. Preserve A1 and A2. End at independent review. Provider transport and the atomic wake gate remain separate decisions.