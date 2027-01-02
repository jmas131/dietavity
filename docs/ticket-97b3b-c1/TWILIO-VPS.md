# C1 · Temporary Twilio ingress on the Stage B VPS

**HOLD for operator approval.** This is an offline handoff. Nothing here is an instruction to send a message now. The account owner reports independent subaccount GET verification. The public origin, socket permissions, sink, effective v8 subscription and rollback remain unverified.

The [C1 worksheet](TWILIO.md) controls the single staff inbound and the redacted decision. Stage B's [retirement record](../TICKET-97B3C-SANDBOX-RUNBOOK.md#stage-b-evidence) is the precedent for reusing TLS and proving restoration. The Stripe route and old process were retired. Use a new path and a private Unix socket. The terminal receiver only returns an empty HTTP response. It never calls the editor, a queue, an application or a provider.

## Approval boundary

One change owner and an independent observer record the reviewed package hash, exact Stage B SSH alias and pinned host key, exact TLS origin and vhost file, ingress insert line, two existing healthy website URLs, UTC cutoff and rollback owner **privately**. Record a private traffic baseline and a configuration freeze. Require direct original TLS termination, valid chain, TLS 1.2+, accurate UTC, the approved nonproduction account and unique joined staff pair, current consent, open session, and one inbound left. Confirm the signed CloudEvent source from independent account-specific evidence. Hold if unknown. Never trust a source discovered from the test body.

Authority requested covers one temporary exact HTTPS POST location in the existing TLS server, one transient systemd process and socket, the reviewed sink/subscription pair only if needed, their removal, a deny-only interval, byte restoration and evidence. Keep both controls OFF, both roles NOLOGIN, PostgreSQL disconnected, all workflows stopped and the Stripe destination disabled. Never change a production workflow, existing provider setting, callback, shared account, DNS, certificate, listener, firewall, dependency installation or A/B resource. No laptop tunnel. Stop on any variance. Independent readiness acceptance is still required before any staff release.

**What exists locally.** Review the separate private code bundle, not an application deployment. Its six VPS files are the original receiver and SDK, `adapter.py`, `start.sh`, `nginx_guard.py` and `route.in`. The approved local control program is `control.py`. The external path is generated on the VPS only after approval. Signed traffic must never be used as a readiness probe. A delivery attempt before confirmed readiness cancels the case.

## Operator steps after written approval only

All commands below are future actions. Use trusted unrecorded terminals. On the Mac, open the custodian's private kit directory. The file `account.py` stays on the Mac. Source and output must never contain real credentials. Stage on the already approved VPS only after the change window starts.

### Control and custody details

- Stage B retired its temporary resources. Privately retrieve its TLS host and two health checks from the original operator ledger. Use the actual effective configuration and worker account as the final authority. If this server cannot support the specified Unix socket group, current regular file or isolation model, return HOLD for a separately reviewed adjustment. No change to a production service, site default or legacy webhook.
- Count Nginx workers before and after each graceful reload by PID and start time, verify the master's reload status, and prove old workers drained. A successful reload command or on-disk checksum alone is insufficient. Keep the request, token, raw endpoint, signature and content out of logs. A hash of the entire Nginx dump can be stored. Never publish the dump.
- Confirm the service has no capabilities, default route, IP socket permission or ability to connect to other local sockets. The systemd sandbox blocks new IP sockets and client connect calls. Its only operational descriptor besides operator pipes is a group-limited AF_UNIX listener. No internet client or provider access belongs on that process. Keep coredumps, persistent stdout capture, debug traces, buffered bodies, request capture and TLS interception disabled.
- The sole successful result is one valid original pre-approved staff message. The signature helper checks the exact preconfigured URL and original raw UTF-8. Require one body hash query, one signature, one item and zero media. Validate the signed CloudEvent and SID before consumption. Empty HTTP 200 is a transport acknowledgement. A late retry stays outside the application. Zero forwarding, replies and executions require independent counts and isolation evidence.
- The fresh random path is the proposed production-style C1 **test** callback only. Keep the inactive runtime offline even during provider registration. Do not expose a generic webhook prefix. If source, destination or sign-off cannot be matched exactly, leave the staff window closed.

### 1. Preflight and stage

On the VPS as the authorized administrator, require Linux x86_64, systemd with seccomp, systemd-run --pipe, trusted /usr/bin/python3 3.9+, Nginx managed by the stock nginx unit, www-data workers, writable private tmpfs /run and no preexisting C1 paths, unit or socket. Verify service unit arguments use the default config read by /usr/sbin/nginx -T. Confirm no session capture, command tracing, input auditing, request sampling, debug log, mirror, WAF export, upstream fallback, broad rewrite, inherited error redirect or third-party logging on this origin. Do not disable shared controls to make this work. Check that local Unix sockets are permitted and that `/etc/nginx/.c1tw-custody` lies outside all include globs. Hold if any condition is unknown.

In a root Bash session on the approved VPS set `HOME_A` and `HOME_B` to the two Stage B public website check URLs from the private custody record. These two variables hold ordinary public website origins only. Require no cookies, redirects or credentials. Use this function in this shell throughout.

~~~bash
set -Eeuo pipefail
set +x
umask 077
test "$(id -u)" = 0
test "$(uname -m)" = x86_64
test "$(findmnt -T /run -n -o FSTYPE)" = tmpfs
test "$(timedatectl show -p NTPSynchronized --value)" = yes
/usr/bin/python3 -ISB -c 'import sys; assert sys.version_info >= (3,9)'
systemctl is-active --quiet nginx
nginx -t >/dev/null 2>&1
for target in /run/c1tw-bundle /run/c1-tw-qualified /etc/nginx/.c1tw-custody; do
  test ! -e "$target" && test ! -L "$target" || exit 1
done
sites() {
  for u in "${HOME_A:?}" "${HOME_B:?}"; do
    test "$(curl -q -s --noproxy '*' --proto '=https' --max-time 8 --output /dev/null --write-out '%{http_code}' "$u")" = 200 || return 1
  done
}
sites
~~~

Check the manifest independently on the Mac against the private handoff digest. Transfer only six fixed assets plus the manifest over the already trusted SSH alias. The remote sudo path must already be authorized with no input logging. No new privilege policy. No approval to alter the VPS or account is implied by this document. The transfer is the only write in this step.

~~~bash
# Original Mac, reviewed kit as cwd, Bash. Set VPS to the verified Stage B SSH alias.
set -euo pipefail
set +x
umask 077
shasum -a 256 -c SHA256SUMS
shasum -a 256 SHA256SUMS
COPYFILE_DISABLE=1 tar -cf - receiver.py twilio-sdk.whl adapter.py start.sh route.in nginx_guard.py SHA256SUMS |
  ssh -aTx -o BatchMode=yes -o StrictHostKeyChecking=yes -o ClearAllForwardings=yes "$VPS" \
  'sudo -n /bin/bash -ec "umask 077; mkdir -m 0755 /run/c1tw-bundle; cd /run/c1tw-bundle; tar --no-same-owner -xf -; sha256sum -c SHA256SUMS; chmod 0444 receiver.py adapter.py start.sh route.in nginx_guard.py twilio-sdk.whl SHA256SUMS"'
~~~

The package uses the original offline receiver and its exact approved SDK wheel. No pip, image pull, Docker run or database client is needed. Only the SSH-connected control helper stays on the Mac. Never transfer the local account checker, fixtures, session state or a secret file.

### 2. Freeze the baseline and render the one location

On the VPS lock deployment changes until restoration, including the retry period. Verify effective TLS vhost and insertion line privately. The file must be a single regular root-owned file with one canonical enabled path under /etc/nginx. If the vhost has alias includes, shared path owners, off-box termination, dynamic configuration or any change outside the exact location, HOLD.

~~~bash
cd /run/c1tw-bundle
sha256sum -c SHA256SUMS
sha256sum SHA256SUMS
guard() { /usr/bin/python3 -ISB /run/c1tw-bundle/nginx_guard.py "$1"; }
guard snapshot
D=/etc/nginx/.c1tw-custody
origin=$(cat "$D/origin")
probe() {
  local expected="$1" code
  code=$(curl -q -s --noproxy '*' --proto '=https' --max-time 4 -o /dev/null -w '%{http_code}' \
    -H 'Content-Type: application/json' --data-binary '[]' \
    "$origin?bodySHA256=4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945")
  test "$code" = "$expected"
}
probe 404
~~~

At the prompts enter the resolved existing TLS file, exact lowercase hostname and one-based closing-brace line of the reviewed HTTPS server. The guard saves a metadata-preserving original plus file and full effective configuration hashes. It renders exactly one random 48-hex path. Review both candidates **privately** against the original. Never capture the effective configuration dump or a raw URL in the transcript. Require the previously approved static location template. Require an isolated POST with local TLS checks, 64 KiB bound, three-second read limit, no body spooling, logging, fallback, redirection, retries or caching. Nginx passes untouched bytes, raw request target and signature solely to `/run/c1-tw-qualified/receive.sock`. The receiver consumes the request locally. No production location, editor path, application upstream or public TCP listener is added to the application. [Nginx socket proxy semantics](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_pass)


**Kit custody.** Transfer from a trusted, encrypted Mac. Before use, archive a private copy of the reviewed files outside temporary storage. Independently pin `control.py` and `SHA256SUMS` from the approval receipt. Compare both pins and inspect the exact six expected names before invoking any helper. Hold if the private kit has expired. Never fall back to downloading executable code on the server. Keep a root-only evidence area outside the served tree for redacted observations. The duty operator must own an independent rollback session and keep a change freeze through the final check.

**Readiness is separate from dispatch.** The unit has 900 seconds for the closed phase, a 1,200-second process ceiling, no restart and no default activation. Keep the operator pipe open. Any disconnect, startup stderr, blocked probe, provider inventory drift, missing control or unexpected request cancels the run. After an outcome the local adapter exits immediately. Require a fresh closed-only response target for any possible provider retry. A duplicate is never a second authorized staff message. Do not restart or rearm to obtain a different result.

### 3. Supply secrets, keep admission closed

On the original Mac, first verify the SSH host key out of band, confirm no SSH session recording, sudo input recording, packet capture, terminal logging, shell tracing, clipboard history, swap exposure or third-party access. A failure is HOLD. Use the reviewed credentials in the local OS credential manager. Avoid clipboard sharing, command-line switches, environment variables, .env, heredocs and persistent provider profiles.

~~~bash
python3 -ISB ./control.py
~~~

The operator enters the exact alias and six **hidden** fields in a trusted Terminal. They are the exact private HTTPS destination without query, subaccount SID, matching subaccount Auth Token, raw staff and Sandbox E.164 values, and independently verified source. The control program streams them once inside a verified non-PTY SSH pipe to a fixed root-owned launcher. The command line contains no credential fields. No provider data enters a shell or a recorded session. Use FileVault, the already trusted host key, no swap or memory snapshots and no SSH I/O recording. Avoid any agent, privilege helper or terminal profile that logs stdin. The transient nonroot process receives them in memory only. Cancel on prompt mismatch, lost custody or any warning. Keep this terminal open at BOUND_CLOSED. An empty response at the later interlock closes the attempt.

### 4. Verify before subscription

Use a second trusted root shell. Require the constrained transient unit, a private AF_UNIX listener and a process in a distinct network namespace. Require an effective system call filter denying connect, IPv4/IPv6 denied, no mounted host service socket in the private input directory, no public ports, no restart and a zero application traffic baseline. The run uses one process, no persistent unit and no business dependencies. [systemd isolation](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html#RestrictAddressFamilies=)

~~~bash
systemctl show c1tw-check.service -p MainPID -p PrivateNetwork -p RestrictAddressFamilies \
  -p SystemCallFilter -p IPAddressDeny -p Restart -p DynamicUser -p LimitCORE
pid=$(systemctl show -p MainPID --value c1tw-check.service)
test "$pid" -gt 1
test "$(readlink /proc/"$pid"/ns/net)" != "$(readlink /proc/1/ns/net)"
test "$(awk '/^Seccomp:/{print $2}' /proc/"$pid"/status)" = 2
test -S /run/c1-tw-qualified/receive.sock
test "$(stat -c '%G:%a' /run/c1-tw-qualified/receive.sock)" = www-data:660
test "$(systemctl show c1tw-check.service -p NRestarts --value)" = 0
guard install
sites
probe 403
~~~

Require a fresh Nginx worker generation and drained former workers after each reload. The guard checks the approved baseline, inserts only the reviewed location, checks `nginx -t`, requests a graceful reload and attempts byte restoration if installation fails. Never run a full server restart. Require 403 **and** exactly one CLOSED_PROBE_DENIED in the control terminal for the same harmless unsigned, empty-array POST while closed. This proves the refusal reached the new socket. It cannot prove a signed provider event. No further live negative, sink-test or staff traffic for readiness. Compare redacted Nginx reload status, listener ownership, no payload logs, two site 200s, protected routes, zero upstream counters and prior private offline denial evidence. Any mismatch means stop and restore.

### 5. One provider-owned pair after isolation

On the operator Mac, use the already authorized provider administration channel for the same verified child account. Do not place the Auth Token in curl arguments, shell variables or exports. Use a trusted SDK session with no wire tracing and hidden interactive input. Store only run-owned identifiers privately. Set the API origin to https://events.twilio.com/v1. Resolve every path against that literal origin without redirects. No production credentials, account-wide changes, standard Sandbox callback, status callback, native registration or automatic reply. A sink-creation control message or test notification has no release value.

1. Immediately repeat the **inventory reads only** on the exact child. GET `/Sinks`, `/Subscriptions` and `/Types/{type}`. Require the independent identity receipt, empty baseline through every page, correct schema family, permission and explicit v8 support. Verify the staff join, consent, 24-hour window and original empty Sandbox settings privately. If a previous attempted creation is uncertain, reconcile privately before any retry. Never reuse a shared object.
2. Create exactly one webhook sink and one subscription using these form fields. Each JSON value below is one form value. Replace private placeholders in memory. The reviewed destination is the exact opaque HTTPS URL from the custody file. The provider will append the signed query. Do not sign, proxy or normalize a new URL yourself.

~~~text
POST /Sinks
Description=C1-<unique-run-alias>-edge
SinkType=webhook
SinkConfiguration={"destination":"<private-exact-https-url>","method":"POST","batch_events":false}

POST /Subscriptions
Description=C1-<unique-run-alias>-inbound-v8
SinkSid=<new-run-sink-id>
Types={"type":"com.twilio.messaging.inbound-message.received","schema_version":8}
~~~

3. Stop between the POSTs. Privately record the first returned ID and verify `GET /Sinks/{sink}` for the exact account, owner, status active, POST destination and batching false. If the provider needs another validation operation or an unapproved callback, HOLD. After the subscription POST, record the second ID and require exact `GET /Subscriptions/{subscription}`, `GET /Subscriptions/{subscription}/SubscribedEvents` and full inventory. Require one subscription, one event, schema_version integer 8, no other destination. Never default to latest or patch an existing subscription. [Sink](https://www.twilio.com/docs/events/event-streams/sink-resource) · [Subscription](https://www.twilio.com/docs/events/event-streams/subscription) · [Inbound contract](https://www.twilio.com/docs/events/event-types/messaging/inbound-message)

The expected CloudEvent schema URI is `https://events-schemas.twilio.com/Messaging.InboundMessageV1/8`. Pin the account first. Require the original signature and signed bodySHA256 before decoding. Match one JSON array element, specversion 1.0, approved source, exact type and data event name, UTC, canonical SID, exact WhatsApp sender and Sandbox destination, exact staff text and explicit zero media. Reject variants unchanged. No event transformation. See [edge predicates](TWILIO.md#3-decide-at-the-edge).

Require the provider's stored destination to have the exact host and path, TLS, no fragment and no extra parameters. Independently read back a single subscribed type at version 8 in the signed-off child inventory. Preserve run alias, receipt times and the comparison booleans. If a requested provider value is unavailable or not echoed in the effective inventory, stop and close. No silent schema fallback.

### 6. Stop for independent readiness

The operator and observer privately match the two ownership records, effective v8 and destination, closed edge, exact time/source, staff scope, prior denial fixtures, stopped editor and DB, inactive workflows, zero side effects and rollback capability. Require both gates OFF, roles NOLOGIN, disabled Stripe webhook, elapsed setup under nine minutes since BOUND_CLOSED, one unused staff allowance and signed release. Stop here before arming until an explicit readiness decision. Missing data, noncanonical source or any unsolicited traffic means HOLD. Never retry or substitute a callback.

Only a later confirmed release may use the control interlock. The adapter admits one event in at most 299 seconds. It verifies the configured external origin, exact query hash, raw bytes and signature using the original SDK, then the approved v8 shape, staff pair, session, SID, time and body. It does not store or forward the payload. The first result, interruption, cutoff or malformed request ends admission. Require an empty local 200 within five seconds, one unique authenticated provider delivery, zero upstreams, workflow activity and sends, and verified cleanup for PASS. The local CONSUMED flag alone is insufficient. A second unique event, identity drift, credential exposure, logging or other unexpected activity means BLOCKED. [Signature contract](https://www.twilio.com/docs/events/webhook-quickstart)

## Shutdown and rollback on every outcome

1. Close admission immediately. Cancel the control input if still closed. Stop only the verified run unit if still present. Keep the route fail-closed. In the approved operator session DELETE `/Subscriptions/{owned-subscription}` first then DELETE `/Sinks/{owned-sink}` by private, reconciled IDs only. Require the expected deletion results, 404 on direct lookup and inventory equality to the original empty lists. No shared resources. On partial setup remove only the confirmed test-owned subset. Never repeat uncertain creates or blind deletes.
2. Keep the same exact path in deny-only mode through the four-hour delivery retry horizon, measured conservatively from the later of final delivery and provider shutdown. No staff admission after cutoff. If no provider resource was ever created and there was no possible delivery, skip deny mode and restore directly. If installation never happened, verify the untouched baseline without attempting to replace it. Any cleanup uncertainty is BLOCKED. Retain the deny location until resolved.

~~~bash
# VPS root, same freeze, custody and functions
if systemctl is-active --quiet c1tw-check.service; then systemctl stop c1tw-check.service; fi
test ! -e /run/c1-tw-qualified/receive.sock
guard deny
sites
probe 403
~~~

3. **After the retry horizon and account reconciliation**, restore only from the protected original. Require the current bytes to equal this run's approved candidate. Drift or failed restoration means freeze and escalate. Never overwrite a concurrent change. The deny-only phase retains the temporary path without a socket.

~~~bash
guard restore
guard verify
sites
probe 404
~~~

4. Compare both printed hashes against the original baseline. Verify mode, owner and xattrs, active Nginx and drained old workers. Confirm both original sites still return 200 and the temporary path returns its baseline 404 over a fresh TLS connection. Require no remaining socket, unit, temporary access, provider objects, new routing, shared-setting drift or dispatch. Record UTC, hashes, aliases, counts and redacted comparison results before disposal. Invalidate the run-specific secret access. Retain the original and private evidence. After owner confirmation remove only the verified temporary assets listed below. Never delete unrelated files, glob or recursively delete a directory.

~~~bash
cd /
test ! -e /run/c1-tw-qualified/receive.sock
test "$(systemctl show -p LoadState --value c1tw-check.service)" = not-found
(cd /run/c1tw-bundle && sha256sum --status -c SHA256SUMS)
D=/etc/nginx/.c1tw-custody
rm -- "$D"/{base,baseline.sha,original,live,deny,file,origin,once,live.sha,deny.sha}
rmdir -- "$D"
B=/run/c1tw-bundle
rm -- "$B"/{adapter.py,receiver.py,twilio-sdk.whl,nginx_guard.py,route.in,start.sh,SHA256SUMS}
rmdir -- "$B"
~~~

For a partial run, the DBA and reviewer inventory only files actually created and positively identified by this release. Omit absent files individually. Keep any ambiguous object quarantined. No modification to prior evidence or resources. Leave both gates OFF, both roles NOLOGIN, editor stopped, PostgreSQL disconnected, Stripe disabled and PR #32 in draft.
