# Ticket 97B.3B · Section 3 approval sheet

**Approval pending. Runtime unqualified.** Section 2 PASS is accepted and closed. Keep the successful C1 DB, failed predecessor, original evidence and every A/B resource intact. The only proposed targets are one **new** n8n container and one **new** local volume. This procedure ends with two stopped, unpublished drafts. It cannot transition into payment execution.

## Decision requested

Approve the reviewed revision, cached digest, private packet and the following narrowly scoped actions together. First create a loopback-only sandbox and inspect its empty store. Then import two inactive workflow drafts once, using the CLI before the editor starts. After the draft audit, start the isolated n8n **process** for local readiness and inventory observation, then stop only this new container and retain its volume. A separately recorded approval is required before running any service commands below. If only the blank runtime is approved, stop at the blank checkpoint.

| Evidence available before approval | Observation |
|---|---|
| Base | Draft PR #32 at `946265a`, unchanged [C1 manifest](approved.sha256) and [source fingerprints](inputs.sha256) |
| Local Docker | Reviewed desktop-linux, engine 29.8.0, Linux arm64, node account, cached digest and version label matched. No pull or run. |
| Cached image | `docker.n8n.io/n8nio/n8n@sha256:c3bbd8f0b599f729a494b6110e82f37ea7c3e3853ead29987942e9d5f5ef8efc` |
| Installed bytes | Static inspection of local image layers found n8n and n8n-nodes-base 2.50.12. All 72 node type/version pairs matched the installed catalog. CLI reporting, database persistence and live health still require the approved run. |
| C1 boundary | The accepted Section 2 receipt records both commercial gates OFF and both roles NOLOGIN. Read-only Docker metadata matched its run-owned storage, no published ports and network none. No local n8n store can share its mount. The temporary Stripe webhook stays disabled. |

The image was streamed from local cache by exact repository digest. Installed package.json SHA-256 values are `d6d594135375bc765a58ef493cb1908b223164886bec03d31318ee3f1de557bc` for n8n and `0c12221102b200f3d61808aaef23fb0f305ce6874f66ab880668f8362eccbd21` for n8n-nodes-base. The first runtime check must independently confirm those bytes. The reviewed packet's legacy snapshot and all provider bindings stay outside the runtime.

### Projection review

Use only `worker.json` and `sales.json` from the corrected, private 946265a packet. The source files stay unmodified. The only proposed import-time overlay is `disabled: true` on the two payment schedule entry nodes and the native Sales inbound Twilio entry. The graph still contains the approved minute intervals. Disabling the entry nodes adds a second interlock to workflow-level inactivity. The drafts are qualification copies only. Omit all legacy flows, the old wake receiver, the A2 signing probes, the database stream and the canonical exports. Nothing is published, executed, pinned, retried, connected or opened in a browser.

| Input | Approved file SHA-256 | Nodes / edges | Temporary draft SHA-256 |
|---|---|---|---|
| Worker | `4f99696df077bad732a1b9105a86553aaafd46b8d15e3ff8fdb5ca07b14fd4af` | 18 / 19 | `cb72c2ae59346c78dfb1abad5e82bb5c4fa005d5eca5876fc9d3d007eb10d6a4` |
| Sales | `8f44ba3c8d7f1ab9309b9b0c6f6c6731ac2650a4818379dbd278135581a0aa6e` | 54 / 65 | `2945aa06f2eed44866ea427cd472db7bcd529487c059515c2a67ab99a0a9e524` |

Draft hashes cover the UTF-8 result of Node's JSON.stringify on each in-memory copy before n8n assigns local workflow/version IDs. The [projection and inventory helper](inactive.cjs) pins the existing A2 library by hash. It reuses the reviewed Desktop launch constraints, installed registry and loopback health checks. It never invokes the earlier launcher, signature fixtures or importer. The [offline controls](check-inactive.cjs) strip the three interlocks on a clone and require exact equality to the two originals. Every retained parameter, guard, ID, node version, setting, condition, expression and edge is protected. Compare stored history with the staged projection. Any additional normalization requires review.

**Local metadata versus routing.** C1 contains five real Stripe HTTP definitions, two private V4 requests with an invalid host, two waits, the unbound PG nodes and Twilio send/trigger definitions. Keep these exact parameters intact. Network none and an isolated local SQLite store keep them unreachable. Require zero scheduling opportunities, zero production or test registrations, no workflow publications, no references to credential records, no saved credentials and zero executions. The schedule nodes stay in the graph. Both are disabled, and the parent has no active version. There is no service credential, queue, worker consumer, tunnel, public route or forwarder.

## What was checked offline

All eight input hashes and all four packet hashes matched. The offline-only fixture run reversed all three draft interlocks and reproduced the source objects exactly. It rejected active, published, archived, pinned, credentialed, altered timer and unexpected history variants. Synthetic isolation checks rejected a default bridge, assigned IP, port mapping, shared storage, extra account settings, restart and host binding. The five Bash blocks and their Python heredocs were syntax-checked only. Docker was used exclusively for local metadata and cached layer reads. No container, volume, workflow or route was created. No credential, local service, gate, permission or provider setting was changed. Actual CLI, health, credential handling and webhook counts are future evidence.

## Operator procedure after explicit approval

The operator and observer record the approved scope and UTC expiry privately. The three terminal acknowledgements below are interlocks only. They cannot grant approval. Reconcile the prior resource inventory before and after. Verify the run-owned DB ID and volume from its successful receipt. Compare a private before/after inventory of A1, A2 and the failed C1 container, including IDs, membership, mount labels and running/stopped status. Keep all earlier states as found, including a stopped predecessor. Neither Postgres container is an execution target. No network, database owner RPC, incoming webhook, signing binding or provider resource may be modified.

Use Node 20+, Python 3.9+ and one private Bash 5 session on the trusted Mac from the reviewed checkout. Require independent observation, an exclusive Desktop window and a secure 0700 evidence directory. The operator supplies the full approved **packet revision** on the existing branch and the private Section 2 evidence directory with the accepted receipt. Do not type a marker, password, personal destination or provider key. Do not use the earlier run or a name-based DB lookup. Reject all ambient Docker overrides. Owner and observer must first verify the clean checkout and digest list. Never invoke the earlier A/B provisioning commands.

Operator and observer should privately compare a baseline of prior IDs, states, labels, mount ownership and memberships before and after. Verify the successful C1 receipt by full ID. Neither database is a session target. A stopped predecessor remains stopped. The independent observer must attest the OFF settings, locked principals, disabled Stripe destination and scope before releasing any gate. No database command, role probe, trigger callback, editor login or provider verification call belongs to this phase.

### 3A · Read-only preflight and empty runtime

**Approval boundary.** The commands below are future operator actions. The first block is local review only. The later provisioning and import blocks must each be covered explicitly. After the first unexpected result stop immediately, retain private evidence, and quarantine only this run. No repair, second import or fallback. Do not publish ports for a health probe.

```bash
set -euo pipefail
set +x
umask 077
kit=docs/ticket-97b3b-c1
tool="$kit/inactive.cjs"
read -r -p 'Approved full Section 3 source commit: ' reviewed
read -r -p 'Absolute private approved packet path: ' packet
read -r -p 'Successful Section 2 private receipt directory: ' prior
[[ "$reviewed" =~ ^[a-f0-9]{40}$ ]]
test "$(git rev-parse HEAD)" = "$reviewed"
git merge-base --is-ancestor 946265a "$reviewed"
[[ "$packet" = /* && "$prior" = /* && "$packet" != "$prior" ]]
test -d "$prior"
test ! -L "$prior"
test -d "$packet"
test ! -L "$packet"
test -z "${NODE_OPTIONS:-}${NODE_PATH:-}${PYTHONPATH:-}${PYTHONOPTIMIZE:-}"
test "$(git rev-parse @{u})" = "$reviewed"
test -z "$(git status --porcelain)"
git diff --exit-code 946265a HEAD -- "$kit/approved.sha256" "$kit/inputs.sha256" "$kit/prepare.py" "$kit/verify.py" "$kit/changes.txt" "$kit/bindings.sql" "$kit/restore-guard.sql"
git diff --exit-code 946265a HEAD -- database n8n lib scripts test docs/TICKET-97B3C-N8N.cjs
git diff --name-status 946265a HEAD
test "$(stat -f %Lp "$packet")" = 700
test "$(stat -f %Lp "$prior")" = 700
shasum -a 256 -c "$kit/inputs.sha256"
(cd "$packet" && shasum -a 256 -c SHA256SUMS)
diff -u "$kit/approved.sha256" "$packet/SHA256SUMS"
node "$kit/check-inactive.cjs" "$packet"
node "$tool" plan "$packet"
shasum -a 256 "$tool" "$kit/check-inactive.cjs" "$kit/SECTION-3.md"
```

Require exactly the image and two draft hashes above, 18/54 nodes, two disabled schedules and one disabled inbound. Confirm the caller's separate written scope with the observer. Private packet paths may contain spaces. Open only the approved local Desktop socket. Retain the run IDs in the evidence directory. Earlier resources are restricted to metadata reads.

```bash
test -z "${DOCKER_HOST:-}${DOCKER_CONTEXT:-}${DOCKER_CONFIG:-}${DOCKER_API_VERSION:-}${DOCKER_TLS_VERIFY:-}${DOCKER_CERT_PATH:-}"
test "$(docker context show)" = desktop-linux
test "$(docker context inspect desktop-linux --format '{{.Endpoints.docker.Host}}')" = "unix://$HOME/.docker/run/docker.sock"
d() { docker --context desktop-linux "$@"; }
test "$(d version --format '{{.Server.Version}}')" = 29.8.0
image='docker.n8n.io/n8nio/n8n@sha256:c3bbd8f0b599f729a494b6110e82f37ea7c3e3853ead29987942e9d5f5ef8efc'
image_id="$(d image inspect --format '{{.Id}}' "$image")"
[[ "$image_id" =~ ^sha256:[0-9a-f]{64}$ ]]
test "$(d image inspect --format '{{.Os}}/{{.Architecture}} {{index .Config.Labels "org.opencontainers.image.version"}}' "$image")" = 'linux/arm64 2.50.12'
test "$(d image inspect --format '{{json .RepoDigests}}' "$image" | grep -Fc "\"$image\"")" = 1
test "$(d image inspect --format '{{.Config.User}}' "$image")" = node
# Resolve the approved repository reference and the local image ID independently.
test "$(d image inspect --format '{{.Id}}' "$image_id")" = "$image_id"
d image inspect --format '{{json .RepoDigests}}' "$image_id" | python3 -IB -c 'import json,sys; assert json.load(sys.stdin).count(sys.argv[1]) == 1' "$image"
db="$(cat "$prior/db.id")"
marker="$(cat "$prior/run.marker")"
[[ "$db" =~ ^[0-9a-f]{64}$ && "$marker" =~ ^[0-9a-f]{48}$ ]]
db_run="wa97c1q-${marker:0:16}"
unset marker
test "$(head -n1 "$prior/post-commit.txt")" = 't|t|t|t|t|t|0|0|0'
test "$(cat "$prior/catalog-receipt.txt")" = 't|t|t|t|t|t|t|t'
test "$(sed -n '2,3p' "$prior/post-commit.txt")" = "$(printf '%s\n' 'wa97c1_sales|t|t|t|t' 'wa97c1_worker|t|t|t|t')"
protect_db() {
  test "$(d inspect --format '{{.Id}} {{index .Config.Labels "wa97c1.owner"}} {{.HostConfig.NetworkMode}} {{len .HostConfig.PortBindings}} {{len .Mounts}} {{(index .Mounts 0).Name}}' "$db")" = "$db $db_run none 0 1 $db_run-data"
  test "$(d volume inspect --format '{{index .Labels "wa97c1.owner"}}' "$db_run-data")" = "$db_run"
  test "$(d ps -aq --no-trunc --filter "volume=$db_run-data")" = "$db"
}
protect_db
test -z "$(git status --porcelain)"
test "$(git rev-parse HEAD)" = "$reviewed"
```

**Provisioning gate.** In the same shell, only after the named owner authorizes a fresh runtime. The run name contains a 128-bit local nonce. The single volume is private n8n state with an automatic local key. No key leaves that storage. An empty SQLite store runs in regular mode, without Redis, Postgres or previous editor state. Retain the execution ID and storage label privately. Allow ten minutes from container start to complete the staged pre-boot checks. Expiry is HOLD.

```bash
read -r -p 'Actual authorization for fresh 3A only (3A- prefix and reviewed commit): ' signed_a
test "$signed_a" = "3A-$reviewed"
evidence="$(mktemp -d /private/tmp/wa97c1-s3.XXXXXXXX)"
test "$(stat -f '%Lp' "$evidence")" = 700
name="wa97c1q_s3_$(openssl rand -hex 16)"
[[ "$name" =~ ^wa97c1q_s3_[a-f0-9]{32}$ ]]
tag="wa97c1.s3.owner=$name"
printf '%s\n' "$name" > "$evidence/name"
inventory="$(d ps -aq --filter "name=$name")"
test -z "$inventory"
inventory="$(d volume ls -q --filter "name=$name")"
test -z "$inventory"
inventory="$(d network ls -q --filter "name=$name")"
test -z "$inventory"
protect_db
node "$tool" args "$packet" "$name" "$image" > "$evidence/create.json"
d volume create --driver local --label "$tag" "$name" > "$evidence/volume"
test "$(cat "$evidence/volume")" = "$name"
test "$(d volume inspect --format '{{index .Labels "wa97c1.s3.owner"}} {{.Driver}} {{len .Options}}' "$name")" = "$name local 0"
inventory="$(d ps -aq --filter "volume=$name")"
test -z "$inventory"
cid="$(python3 -IB - "$evidence/create.json" <<'PY'
import json,sys,subprocess
args=json.load(open(sys.argv[1]))
assert args[0]=='create' and '--pull=never' in args and '--network' in args and args[args.index('--network')+1]=='none'
print(subprocess.check_output(['docker','--context','desktop-linux',*args],text=True).strip())
PY
)"
[[ "$cid" =~ ^[0-9a-f]{64}$ && "$cid" != "$db" ]]
printf '%s\n' "$cid" > "$evidence/container.id"
d start "$cid" > "$evidence/start"
scope() {
  protect_db
  test "$(cat "$evidence/container.id")" = "$cid"
  test "$(cat "$evidence/name")" = "$name"
  python3 -IB - "$cid" "$name" "$image" <<'PY' | node "$tool" scope "$packet" "$cid" "$name" "$image_id"
import json,subprocess as sp,sys
cid,name,image=sys.argv[1:]
def d(*args):
    return sp.check_output(['docker','--context','desktop-linux',*args],text=True).strip()
def one(*args):
    item,=json.loads(d(*args))
    return item
print(json.dumps(dict(container=one('container','inspect',cid),volume=one('volume','inspect',name),
                      owners=d('ps','-aq','--no-trunc','--filter','volume='+name),image=one('image','inspect',image))))
PY
}
probe() {
  scope
  test "$(git rev-parse HEAD)" = "$reviewed"
  test -z "$(git status --porcelain)"
  test ! -e "$evidence/$1.json"
  node "$tool" "$1" "$packet" | d exec -i --user node "$cid" node - > "$evidence/$1.json" 2> "$evidence/$1.err"
  scope
  cat "$evidence/$1.json"
}
probe blank
python3 -IB - "$evidence/blank.json" <<'PY'
import json,sys
r=json.load(open(sys.argv[1]))
assert r['version']=='2.50.12' and r['arch']=='arm64' and r['catalog']==72
PY
```

Require actual Linux arm64 uid 1000, CLI 2.50.12, matching installed manifest hashes and supported versions for all 72 nodes. Require an empty n8n data volume before CLI inspection. Only node types and versions enter the blank probe. Neither workflow body enters 3A. The process is waiting in a C1-specific shell. No editor, trigger or business SQL is started by this check. The [constructor](inactive.cjs) takes the [pinned A2 arguments](../TICKET-97B3C-N8N.cjs), substitutes a new owner label and C1-only boot sentinel and retains the reviewed local log rotation, init, `--pull=never`, nonroot, read-only root, dropped capabilities, scratch tmpfs and no-restart posture. Only a fresh named volume at `/home/node/.n8n` may be writable outside tmpfs. Check the returned immutable ID at every step. No bind mount, port, host IPC/PID, host alias, dashboard proxy, service socket, other container mount, shared project, network join or extra environment variable. Docker structured addresses must be empty on the sole `none` network. A null exposed port without a binding is not a publication.

## 3B · One inactive CLI import after approval

Require approval for **both** workflow names, both draft hashes and the three disabled entry flags. If only runtime provisioning was approved, end at the blank receipt and retain the run. A later import after timeout requires a fresh decision. Keep Bash tracing disabled. Use no UI, startup import directory, API key or editor registration.

```bash
read -r -p 'Explicit two-draft import release (3B- prefix and reviewed commit): ' signed_b
test "$signed_b" = "3B-$reviewed"
probe stage
python3 -IB - "$evidence/stage.json" <<'PY'
import json,sys
r=json.load(open(sys.argv[1]))
assert len(r['drafts'])==2 and all(f['inactive'] is True for f in r['drafts'])
assert [(f['nodes'],f['disabledEntries']) for f in r['drafts']]==[(18,2),(54,1)]
assert len(r['counts'])==6 and all(v==0 for v in r['counts'].values())
PY
```

Inside the held container, stdin carries the approved pair, staged once in private tmpfs with exclusive-create permissions. The exact CLI action is `n8n import:workflow --input=/tmp/c1-inactive.json --activeState=false`. The temporary input is unlinked even on error. Before any server can start, the probe requires the two reviewed drafts, valid distinct local IDs and matching history. No credentials are supplied. Require both rows inactive and unpublished, and counts of zero for every category below. Record the fingerprint. Any partial result or unexpected owner mapping blocks boot. No second import into that store.

## 3C · Local process readiness and stability after approval

Only after observer acceptance of the staged receipt allow the n8n **process** to start. No workflow is enabled by this action. The probe compares a second read-only inventory with the first receipt before releasing the C1-specific start latch. Leave the editor unclaimed and inaccessible to the host. Enable no scheduler, workflow, worker consumer, or listener outside loopback.

```bash
read -r -p 'Release local inactive observation only (3C- prefix and reviewed commit): ' signed_c
test "$signed_c" = "3C-$reviewed"
probe release
probe watch
python3 -IB - "$evidence" <<'PY'
from pathlib import Path
import json,sys
p=Path(sys.argv[1])
stage,release,watch=[json.loads((p/(f+'.json')).read_text()) for f in ('stage','release','watch')]
assert stage['fingerprint']==release['fingerprint']==watch['fingerprint']
assert watch['healthySamples']==6 and watch['observationMs']>=150000
assert sum(w['nodes'] for w in watch['drafts'])==72
assert all(n==0 for n in watch['counts'].values())
print('Three identical draft fingerprints, six healthy samples, zero activity')
PY
scope
# End only the approved, isolated editor after collecting its final receipt.
d stop --time 45 "$cid" > "$evidence/stopped"
test "$(d inspect --format '{{.State.Running}} {{.State.ExitCode}} {{.RestartCount}}' "$cid")" = 'false 0 0'
protect_db
```

The observer also compares the host resource inventory against the baseline. The only allowed additions are the uniquely labelled pair in the private record. Require identical protected IDs, attachment lists and prior container states. If an unrelated inventory change makes attribution ambiguous, retain the artifacts and mark HOLD.

## Pass criteria and failure handling

| Check | Required evidence |
|---|---|
| Health | Local-only readiness, editor and broker endpoints on 5678/5679. The same JavaScript runner and process ancestry survive six samples across at least 150 seconds, spanning more than two one-minute intervals. |
| Integrity | Exactly two draft rows and two matching current history entries. Compare every node including ID, type, version, parameters, retry policy, settings, fixed placeholders and connections. Preserve the 19 and 65 edges. Any unexpected rewrite, even by the importer, is HOLD for review. |
| Inactivity | Both active flags false and both active version pointers null. No archived rows, additional histories, static data, pin data, publication, inherited error workflow or credential reference. The two schedules and Twilio inbound are explicitly disabled. Waits have no executions to resume. |
| Registrations | Zero credential and shared-credential records, zero webhook rows, zero published versions, zero execution rows or execution payloads at entry and every sample. Disabled graph entries and the absence of an active revision exclude scheduled dispatch. An empty execution log alone is insufficient. |
| Isolation | Network mode and sole membership `none`, only loopback, no default route, no IPv4/IPv6 assignments, no host port mappings, private isolated storage, no secrets, no PG/provider egress or incoming public registration. The app contains unreachable API literals and an invalid V4 destination. Neither establishes an external route. |
| Close | The observer records UTC, reviewed commit, image and packet fingerprints, redacted inventory counts, disabled entries, health timings, zero resource deltas for historical inventory and stopped status. Require independent sign-off. Keep the new volume offline and retain evidence. Any teardown requires separate authority. |

On the first unexpected result, **HOLD**. Stop the procedure, preserve the private receipt folder and record the phase. If an authorized containment stop is needed, first verify the new full ID, exact owner label, image, run storage, no port bindings and exclusive attachment again. Stop only the newly authorized ID. Do not delete containers, truncate SQLite, reset credentials, recycle DB resources, restart an earlier environment, attach a network, send callbacks or repeat a partial import. No provider registration test, webhook probe, signing exercise, staff message or payment test belongs here.

## Dependencies for a separate connected review

Qualification uses a single local process with private SQLite and internal runners. A distinct connected runtime needs a reviewed network design, fresh run-private storage and encryption key, secrets custody and redacted logs. Both roles stay NOLOGIN in this phase. Treat binding, publishing and case traffic as separate decisions.

Require a new signed-off runtime copy and private diff before considering any binding. The qualification volume stays offline. No connection or switch is authorized by this list. See the [full binding map](README.md#binding-map-for-future-review).

| Owner | Remaining evidence |
|---|---|
| DBA | Preserve the accepted C1 database on its own volume. Any future topology needs an approved private, run-owned route, fresh role and tenancy receipts, private direct connections, no application owner or service role, and proof of scope on each pooled connection. Keep `wa97c1_worker` and `wa97c1_sales` NOLOGIN now. Later worker rights remain exactly four RPCs. Sales needs the restricted Sales routines, staff setting and private staff identity. Activation and commercial gate windows remain separately controlled. |
| V4 operator | Replace the two `c1-v4.invalid` targets only on the later private copy. Require the reviewed V4 path and header, private TLS, isolated model project, knowledge pin, signed request boundaries and bounded recovery. No shared Supabase project, historical API or production model keys. |
| Stripe owner | A later dedicated test account credential must cover creation, retrieval and the approved read scopes for intents, charges and events. Require reviewed test-only $499 MXN one-time catalog, correct account, version, success URL and idempotency evidence. Keep the temporary Stripe endpoint disabled and every hint, CLI listener and signing binding absent. Qualify scheduled reads independently. |
| Twilio owner | Require one isolated account, consenting staff recipient, distinct sandbox sender, staff-scoped inbound event contract, verified Twilio signature at the boundary, replay protection, open messaging window, consent, recipient guard and redacted dispatch evidence. Keep all account and E.164 markers unbound here. No external callbacks or Twilio registration in this phase. |
