# 97B.3B · Offline C1 preparation packet

**Section 2 PASS approved and closed.** [Section 3 is prepared for review](SECTION-3.md). Stop before provisioning. The historical restore command is closed. Both gates stay OFF. Stripe stays disabled with no public or private wake. PR #32 remains a draft. This bundle is for one disposable card case. Keep [A/B evidence](../TICKET-97B3C-SANDBOX-RUNBOOK.md#stage-b-evidence) and all prior storage, names and networks intact. [Case assertions and shutdown](../TICKET-97B3B-STAGE-C1.md) remain conditional on separate authority. A static pass cannot attest runtime isolation.

## 1. Rebuild and verify without services

Use the clean pinned PR checkout on the trusted local host. Check the reviewed commit and the source diff against `7936baa` first. Only C1 packet files and the handoff documentation may differ. Use Python 3.9+ and Node 20+. No package installation, Docker, network, database, credentials or import is needed.

```bash
set -euo pipefail
set +x
umask 077
kit=docs/ticket-97b3b-c1
git status --short --branch
git diff --name-status 7936baa HEAD
test -z "$(git status --porcelain)"
git diff --exit-code 7936baa HEAD -- database n8n scripts lib test
shasum -a 256 -c "$kit/inputs.sha256"
review_dir="$(mktemp -d /private/tmp/c1-review.XXXXXXXX)"
packet="$review_dir/packet"
python3 -IB "$kit/prepare.py" "$packet"
python3 -IB "$kit/verify.py" "$packet"
(cd "$packet" && shasum -a 256 -c SHA256SUMS)
diff -u "$kit/approved.sha256" "$packet/SHA256SUMS"
cat "$packet/changes.txt"
```

Use a new output path. The generator refuses overwrite and repository output. Preserve its directory privately. [Input hashes](inputs.sha256) cover the schema, migrations, helper and two inactive exports. [Expected packet hashes](approved.sha256) cover both projections, restore stream and the value-redacted graph diff. A modified input, missing wrapper, digest disagreement, unreviewed binding, unknown authority or ambiguity means BLOCKED. Keep the reviewed originals and private copies separate.

The [builder](prepare.py) reuses only the pinned A helper's prerequisite and verification SQL constants. It never enters the old CLI. Its [guard](restore-guard.sql) and [disposable grants](bindings.sql) are outside the canonical schema. [Offline checks](verify.py) compare each retained worker node and edge, Sales reachability and SQL, schedule intervals and the four grants. Only the new identity predicates see [synthetic staff controls](identity-check.cjs). No workflow code for payment or policy is invoked.

### Static review receipt

| Offline control | Result |
|---|---|
| Pinned inputs | 8/8 matched committed blobs, and two builds gave identical bytes |
| Restore shape | Four bodies exactly once in order, eight wrappers masked, no stray commit. Missing, duplicated and extra-commit fixtures were rejected |
| Payment copy | 18 retained nodes with identical internal edges, unchanged Stripe operations, SQL and timers, four worker grant signatures validated against the schema |
| Staff copy | 54 reachable nodes, one staff entry, no dangling named references, no Stripe-trigger descendants. Retained SQL and V4 policy parameters match |
| Isolation controls | Unbound, mixed batch, alias, media, wrong account and wrong recipient fixtures were rejected. Mutated timer, extra wake grant and restored legacy trigger each failed validation |
| Runtime | Section 2 PASS accepted on a fresh target after the guarded ACL correction. Preserve both DB targets and evidence. Section 3 still needs explicit approval. |

### PG17 relation privilege regression

PostgreSQL can reorder AND terms. The two pg_class predicates now guard sequence and table/column calls inside CASE. Their relation kinds and privilege lists are unchanged. The adjacent schema and routine checks operate directly on their own catalogs. No other relation-kind guard was needed.

Run `node docs/ticket-97b3b-c1/check-acl.mjs /absolute/path/to/pglite/dist/index.js` with a trusted local unpack of `@electric-sql/pglite@0.3.14` (PostgreSQL 17.5). This separate regression evaluates the two predicates from bindings.sql against synthetic in-memory objects only. It reproduces the original wrong-kind error and checks allowed Sales USAGE, prohibited worker SELECT, USAGE and UPDATE, PUBLIC access, table grants, column grants and revocation. It accepts no database URL. Section 2 is closed. Do not restore again.

## 2. DB-only preparation · completed and closed

These steps are for a separately authorized operator and independent observer. **Keep these instructions inert during offline review.** Recheck the OFF posture, staff scope, image approval, current input digests and collision inventory. Require exclusive control of a new namespace, a secret-free terminal history and private mode-0700 evidence storage. Block on Docker overrides, changed daemon or artifacts, old names, nonlocal context, existing data, a socket proxy or shared mounts. The target is a new isolated cluster. Existing A1 has the same logical database name. Never address it by name, current shell connection, host port or prior run ID.

From the root used in section 1 use Bash with failure-stop enabled and tracing disabled. Keep the private run marker off the public record. Pin the image to the [C1 inventory](../TICKET-97B3B-STAGE-C1.md) and compare the local digest with the separately approved candidate. The only future Docker target is the full ID from the new create. Do not publish ports or attach a bridge. The example uses the image's built-in stock cluster solely to create a separate pristine template0 database.

```bash
test -z "${DOCKER_HOST:-}${DOCKER_CONTEXT:-}${DOCKER_CONFIG:-}${DOCKER_API_VERSION:-}${DOCKER_TLS_VERIFY:-}${DOCKER_CERT_PATH:-}"
test "$(docker context show)" = desktop-linux
test "$(docker context inspect desktop-linux --format '{{.Endpoints.docker.Host}}')" = "unix://$HOME/.docker/run/docker.sock"
test "$(docker --context desktop-linux version --format '{{.Server.Version}}')" = 29.8.0
read -r -p 'Reviewed cached PG repository@sha256 reference: ' image
[[ "$image" == public.ecr.aws/supabase/postgres@sha256:6942962433a569e87f228b4d4ab7e11db5deca64e43babb3a038443ad6c4f1bb ]]
d() { docker --context desktop-linux "$@"; }
test "$(d image inspect --format '{{.Os}}/{{.Architecture}}' "$image")" = linux/arm64
marker="$(openssl rand -hex 24)"
run="wa97c1q-${marker:0:16}"
[[ "$marker" =~ ^[a-f0-9]{48}$ ]]
inventory="$(d ps -aq --filter "name=$run")"
test -z "$inventory"
inventory="$(d volume ls -q --filter "name=$run")"
test -z "$inventory"
inventory="$(d network ls -q --filter "name=$run")"
test -z "$inventory"
printf '%s\n' "$marker" > "$review_dir/run.marker"
tag="wa97c1.owner=$run"
d volume create --driver local --label "$tag" "${run}-data"
test "$(d volume inspect --format '{{index .Labels "wa97c1.owner"}}' "${run}-data")" = "$run"
test "$(d volume inspect --format '{{.Driver}} {{len .Options}}' "${run}-data")" = 'local 0'
inventory="$(d ps -aq --filter "volume=${run}-data")"
test -z "$inventory"
POSTGRES_PASSWORD="$(openssl rand -hex 32)"
[[ "$POSTGRES_PASSWORD" =~ ^[a-f0-9]{64}$ ]]
export POSTGRES_PASSWORD
export PGPASSWORD="$POSTGRES_PASSWORD"
cid="$(d create --pull=never --network none --name "${run}-db" --label "$tag" \
  --mount "type=volume,source=${run}-data,destination=/var/lib/postgresql/data,volume-nocopy" \
  -e POSTGRES_PASSWORD -e PGPASSWORD -e POSTGRES_DB=postgres -e PGDATABASE=postgres \
  -e POSTGRES_HOST=/var/run/postgresql -e PGPORT=55432 -e POSTGRES_PORT=55432 \
  "$image" postgres -c config_file=/etc/postgresql/postgresql.conf -c wal_level=logical -c port=55432)"
unset POSTGRES_PASSWORD PGPASSWORD
[[ "$cid" =~ ^[a-f0-9]{64}$ ]]
printf '%s\n' "$cid" > "$review_dir/db.id"
isolate() {
  test "$(d inspect --format '{{.Id}}' "$cid")" = "$cid"
  test "$(d inspect --format '{{.Config.Image}}' "$cid")" = "$image"
  test "$(d volume inspect --format '{{index .Labels "wa97c1.owner"}}' "${run}-data")" = "$run"
  test "$(d ps -aq --no-trunc --filter "volume=${run}-data")" = "$cid"
  test "$(d inspect --format '{{index .Config.Labels "wa97c1.owner"}}' "$cid")" = "$run"
  test "$(d inspect --format '{{.HostConfig.NetworkMode}} {{len .HostConfig.PortBindings}} {{len .Mounts}}' "$cid")" = 'none 0 1'
  test "$(d inspect --format '{{(index .Mounts 0).Name}}' "$cid")" = "${run}-data"
}
isolate
d start "$cid"
for i in {1..60}; do
  if d exec "$cid" pg_isready -q -h 127.0.0.1 -p 55432 -U supabase_admin -d postgres; then break; fi
  sleep 1
done
isolate
d exec "$cid" pg_isready -q -h 127.0.0.1 -p 55432 -U supabase_admin -d postgres
```

The DBA checks the stock role, PG17, empty target inventory and unique marker before restore. Restrict the loopback line to SCRAM before using the scratch database. The marker is an operator cross-check, never a substitute for isolation. No network connection to prior resources is permitted.

```bash
admin() {
  d exec -i "$cid" psql -X -qAtw -v ON_ERROR_STOP=1 -v marker="$marker" \
    -U supabase_admin -h /var/run/postgresql -p 55432 -d postgres "$@"
}
isolate
admin <<'SQL'
DO $$ BEGIN
 IF current_user <> 'supabase_admin' OR current_setting('server_version_num')::int / 10000 <> 17
    OR current_setting('wal_level') <> 'logical'
    OR EXISTS (SELECT FROM pg_database WHERE datname='wa97c_sandbox')
    OR EXISTS (SELECT FROM pg_roles WHERE rolname LIKE 'wa97c1%')
 THEN RAISE EXCEPTION 'wrong C1 bootstrap cluster'; END IF;
END $$;
\getenv disposable_password POSTGRES_PASSWORD
SET password_encryption='scram-sha-256';
ALTER ROLE supabase_admin PASSWORD :'disposable_password';
CREATE DATABASE wa97c_sandbox TEMPLATE template0;
ALTER DATABASE wa97c_sandbox SET app.wa97c_run = :'marker';
ALTER DATABASE wa97c_sandbox SET app.wa97c_disposable = 'wa97c';
ALTER DATABASE wa97c_sandbox SET app.wa97c1_stage = 'C1';
ALTER DATABASE wa97c_sandbox SET app.wa_test_payments = 'off';
ALTER DATABASE wa97c_sandbox SET app.dietavity_commercial_episode_enabled = 'off';
SQL
hba="$(admin -c 'SHOW hba_file')"
case "$hba" in /etc/postgresql/pg_hba.conf|/var/lib/postgresql/data/pg_hba.conf) ;; *) exit 1 ;; esac
d exec "$cid" sh -ec '
  test -f "$1" && test ! -L "$1" || exit 1
  previous=$(cat "$1")
  printf "%s\n" "host wa97c_sandbox all 127.0.0.1/32 scram-sha-256" "$previous" > "$1"
' sh "$hba"
test "$(admin -c 'SELECT pg_reload_conf()')" = t
localdb() {
  d exec -i -e PGREQUIREAUTH=scram-sha-256 "$cid" psql -X -qAtw -v ON_ERROR_STOP=1 \
    -U supabase_admin -h 127.0.0.1 -p 55432 -d wa97c_sandbox "$@"
}
for i in {1..10}; do
  if localdb -c 'SELECT 1' >/dev/null 2>&1; then break; fi
  sleep 1
done
test "$(localdb -c 'SELECT 1')" = 1
isolate
python3 -IB "$kit/verify.py" "$packet"
diff -u "$kit/approved.sha256" "$packet/SHA256SUMS"
localdb --single-transaction -v marker="$marker" -f - < "$packet/restore.sql" > "$review_dir/restore.log" 2>&1
isolate
```

The PostgreSQL 17 client must understand the snapshot's restricted mode. The stream includes the guard, prerequisites, one snapshot, stock object and RLS assertions, two NOLOGIN roles and the ACL check. Preserve the single psql transaction. The only masked text is each top-level BEGIN and COMMIT on 24, 25, 26 and 27 December. The four bodies stay byte-identical in order. Never run any payment migration afterward. Stop on nonzero exit or ambiguous commit and quarantine by ID. No retry into a partial target.

### Post-commit receipt

Use the same private shell with the observer. Effective DB proof is pending. Record result flags, counts and the run alias only. Retain the private log. Any nonzero count, false or NULL flag, wrong effective privilege or missing evidence blocks handoff.

```bash
isolate
localdb -v marker="$marker" <<'SQL'
BEGIN READ ONLY;
SELECT current_database()='wa97c_sandbox',
       current_setting('app.wa97c_run')=:'marker',
       current_setting('app.wa97c1_stage')='C1',
       current_setting('app.wa_test_payments')='off',
       current_setting('app.dietavity_commercial_episode_enabled')='off',
       public.commercial_episode_feature_enabled() IS FALSE,
       (SELECT count(*) FROM public.wa_checkout_attempts),
       (SELECT count(*) FROM public.messages),
       (SELECT count(*) FROM public.commercial_entitlements);
SELECT rolname, NOT rolcanlogin, NOT rolbypassrls, NOT rolsuper, NOT rolinherit
FROM pg_roles WHERE rolname IN ('wa97c1_worker','wa97c1_sales') ORDER BY 1;
SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='public'::regnamespace
  AND has_function_privilege('wa97c1_worker',oid,'EXECUTE') ORDER BY 1;
SELECT has_function_privilege('wa97c1_worker','public.wake_wa_checkout(text)','EXECUTE') IS FALSE,
       has_function_privilege('wa97c1_worker','public.reserve_wa_checkout(uuid,text,text)','EXECUTE') IS FALSE,
       has_function_privilege('wa97c1_worker','public.owner_wa_refund(uuid,uuid)','EXECUTE') IS FALSE;
ROLLBACK;
SQL
```

Require six true flags, three zeros, two locked roles with four true flags each, exactly the four worker signatures below and three final true denials. Compare the installed final wake definition privately with the atomic migration. Leave the cluster isolated, the workflows unimported and all credential slots empty. Close the authorized preparation window here. If ownership is unclear, stop without touching anything. A future separately approved disposal targets only the recorded immutable container ID and its verified detached run-owned volume after evidence handoff. No global cleanup, previous helper invocation, reused port publication or A/B retirement.

At this checkpoint the worker and Sales principals deliberately cannot log in. Test effective catalog rights from the owner and inspect SET LOCAL ROLE inside a read-only transaction if desired. The [future gate receipts](../TICKET-97B3B-STAGE-C1.md) for direct n8n connections apply only after separate credential and runtime approval. Keep both principals locked at handoff.

## 3. Inactive graph review and private dependencies

[Approval sheet and operator commands](SECTION-3.md) · pending approval. Use the previously accepted Section 2 receipt. Keep the sealed DB disconnected.

A later runtime review must compare [the graph delta](changes.txt) before any import. Recreate no source identity. Both copies omit credentials, workflow IDs, pin data, callback IDs, inherited error routing and historical account references. They are inactive, have no execution payload retention settings enabled, and use unbound values. Startup, import, private binding, provider contact, changing login status, publishing and test execution each remain subject to the execution hold.

| Projection | Expected topology and differences |
|---|---|
| Worker | 21 → 18 nodes. Only the hint receiver, validator and SQL wake go away. Both 1-minute schedules retain every edge. Claim and commit SQL, leases, Stripe API paths, request bodies, idempotency key, event and charge reads, evidence projection, timers, notice claim, notice text, no-retry setting and result write are unchanged. Only the WhatsApp From/To transport binding changes in retained parameters. |
| Sales | 263 → 54 nodes. Only the native inbound Twilio event enters. Its first hop replaces the business-destination-only check with exact account, sender, single consenting staff customer, canonical SID and zero-media text validation before normalization and the first write. Only the original zero-media lane survives. Preserve canonical inbound, session ownership and idempotency, V4 reply, commercial offer, reservation, reconciliation and FIFO recovery nodes. No native Stripe, historical Checkout, legacy trigger, subscription, fulfillment, setup, program, reminder, image retrieval, subscription cancellation or portal branch is reachable. The exposed conversation path terminates in V4 or commercial reservation. |
| Egress | Three Sales sends and the worker notice use the same exact recipient guard. Each checks the existing ledger identity. A different session fails instead of being redirected. Require staff in the private canonical format, the specific sandbox sender and the single approved subaccount. Both V4 HTTP calls point to a reserved invalid host. Only Stripe API request origins remain on the worker. |

### Binding map for future review

- **Database.** Same fresh database, direct private connections and separate identities for each graph. Bind worker Postgres only to `wa97c1_worker`. Its four business routines are `claim_wa_checkout()`, `record_wa_checkout(uuid,uuid,jsonb)`, `claim_wa_notice()` and `finish_wa_notice(uuid,text)`. There is no wake, reserve, refund, direct table or sequence grant. Dynamic SQL checks enforce the effective allowlist after revoking implicit PUBLIC access inside this one disposable DB. No membership, service role or bypass. Both settings remain OFF. The owner of the four reviewed definer routines stays supabase_admin. Reject any privilege drift, unexpected schema usage or previous history.
- **Sales.** Bind its Postgres nodes solely to `wa97c1_sales`. The exact ten routines and table and sequence grants are in [the binding overlay](bindings.sql). No restored customer fixture. The staff setting `app.wa97c1_staff` is intentionally absent. A later isolated connection must bind the normalized staff session privately and prove effective per-row access on every connection. This setting helps scope the disposable role. Privileged routines trust the backend. Keep its login inaccessible to clients. The unchanged FIFO stale-context reset references onboarding. It has no visible rows in C1 and no update policy. Any onboarding row, setup request or legacy delta stops the run.
- **Messaging.** Only future run-private copies may replace `__C1_TWILIO_ACCOUNT__`, `__C1_SANDBOX_E164__` and `__C1_STAFF_E164__`. Never put the values into this checkout or a review diff. The sandbox sender and consenting staff phone are different raw E.164 values. The current gate requires exactly one native event with canonical lower-camel fields under `data`, matching subaccount, WhatsApp prefixes, valid MessageSid, nonempty text and explicit zero media. Require authenticated Twilio signature verification over exact URL and payload before the native listener, account and route isolation, canonical replay protection, and protected gateway-to-editor transport. Never infer signature verification from the Code check. Reject any event shape mismatch. Send nodes add the WhatsApp prefix once. Bind one sender/recipient pair and no fallback. No native registration or staff messages during preparation.
- **Private V4.** Bind only the primary and recovery HTTP destinations to a disposable private HTTPS service at `/internal/conversation-engine/v4/resolve` with mutually reviewed routing, a run-only header credential using `x-dietavity-conversation-engine-secret` from [the V4 handler](../../lib/conversation-engine-v4/internal-route.js), the pinned [V4 service](../../lib/conversation-engine-v4/service.js), isolated model project and canonical knowledge. Keep credentials and endpoints out of the public packet. Reject any shared REST, Supabase, portal, payment provider, caller workflow, media or production fallback. The text-only projected graph uses direct SQL and the V4 service. The retained graph requires no legacy REST credential.
- **Sandbox reads.** Future worker HTTP nodes may bind only a dedicated test account through the original Stripe API credential type. Require the isolated one-time catalog, test-only success URL without fulfillment, API version and account proof. Keep every Stripe destination, CLI listener, private hint, signing secret and wake credential absent. Use a new private n8n 2.50.12 runtime, unique encryption key and isolated queue with no other consumers. Supply only run-scoped outbound allowlists and redacted observation. No credentials, sender, gate change, service, publication or web ingress is part of this packet.

Record the private binding diff by field and credential class. Preserve redacted hashes, receipts, timing and exact card ledger checkpoints. Halt on any unknown dependency or reference, missing role proof, marker mismatch, ACL drift, staff mismatch, inherited integration, error-route drift or runtime validation gap. Preserve the **fresh explicit purchase request while an OXXO voucher is payable** as DEFERRED and required for later qualification. Same-SID replay cannot close that requirement. No forced poll or shortcut is allowed.
