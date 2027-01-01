# Ticket 97B.3B · Stage C1 operator handoff

**BLOCKED at read-only preflight.** Stage C scope and O4 limits are approved for planning. Execution has no authorization. Both commercial gates stay OFF. Keep the temporary Stripe webhook disabled, route absent and signing binding removed. Preserve all existing A/B resources. [Transport and cleanup evidence](TICKET-97B3C-SANDBOX-RUNBOOK.md#stage-b-evidence)

This packet covers the first card case only. No OXXO issuance, voucher timing run, new event destination, webhook redelivery, legacy tests or production actions. The [Stage C plan](TICKET-97B3B-STAGE-C.md) controls identity, entitlement, reconciliation and shutdown. Use only the C-specific procedure for a future fresh case.

## Read-only isolation record

At source `45c5ecc` the draft head matched the clean upstream. The diff from the reviewed implementation at `a62e4b7` was limited to three qualification documents. The owner must recheck the eventual candidate against this pin before any future execution. Require a clean, draft PR with a documented docs-only diff. Record a new run ID, fresh UTC and a unique owner label on the private manifest. Inventory was observed on 2027-01-01 UTC. Recheck immediately before use. These results reserve nothing.

| Check | Observation | Disposition |
|---|---|---|
| Local Desktop | No Docker environment overrides. Active desktop-linux, expected per-user Unix socket and server 29.8.0. Both cached image references resolved locally as linux/arm64. | Inventory PASS. Independent digest approval required before use. |
| Separation | Existing A1/A2 names detected and excluded. No observed container, volume, network or temporary-directory collision under proposed prefix `wa97c1q`. No Docker mapping or visible local TCP listener on 55432 or 15678. | No reservation. Recheck full namespace, ownership and all listeners immediately before future allocation. |
| Database source | Four 97B.3 payment migrations occur byte-for-byte once in the schema, in order. The older Mac launcher omits atomic wake and restricts its prior diff. | Static PASS. **BLOCKED** on an independently reviewed fresh restore and isolation path. Never run its preparation mode or bypass its pins. |
| Payment source | Inactive, no pinned items. Three-node hint branch has zero cross-edges. Excluding it leaves 18 nodes, two one-minute schedules and four SQL routines. Automatic retry on the Twilio node is off. The export carries an external error workflow reference. | **BLOCKED** until the disposable diff removes that reference, private branch and all non-run bindings. The source export remains inactive. |
| Sales source | Inactive, no pinned items. The full graph contains native Stripe, messaging, program and scheduled entries. | **BLOCKED** until the signed staff-only inbound projection and private dependencies are reviewed. Never activate the entire export. |
| Runtime and providers | No run-owned DB, role sessions, private services, merchant credentials, sender, real staff consent or observer evidence was established in this check. | Effective gate values, installed grants, signed routing, account mode, endpoint inventory, baseline and scheduler proof remain pending. Retain the operator-confirmed OFF and disabled posture. |

### Reproducible input fingerprint

SHA-256 of the original local inputs, before any disposable binding or projection. A changed digest requires re-review. Pin the reviewed snapshot and private mappings separately. A cache match alone cannot approve an image.

| Local input | SHA-256 |
|---|---|
| `schema.sql` | `e716740be5addebdbd8b6def3c806fd6c63bef1a3beb888b184a56d2a2836e48` |
| `20261224_ticket_97b3b_payments.sql` | `159b30d384c9eb8952ac8d76df9ae6835e56464505edb29d71b13f61f68eed2d` |
| `20261225_ticket_97b3b_review.sql` | `e1a76fa577fa1e3809ad9b4b477a3c5756ddaa42b79c7b2d8695d5f6903d40a5` |
| `20261226_ticket_97b3c_oxxo_terminal_failure.sql` | `c3fcfcfcbb9afc86163b30b323ec78b77fd7214636f9bf5636d2750ced88fb34` |
| `20261227_ticket_97b3c_atomic_wake.sql` | `857bcf40717dd566fd0f3867b612e9d9faac364792524f8db7b55999ef6c8db5` |
| `Dietavity WhatsApp Payments (Ticket 97B.3B).json` | `f1591c74a269bbb6147f98f72ae81f1a26355574addc9ac05a34f110d6efa03e` |
| `Dietavity Sales Engine (Ticket 10).json` | `15494db512dc6e21476fe7006a7a0a67c2899fe436db46d1dbec99b744b8d375` |
| `TICKET-97B3C-EVIDENCE.sql` | `ae7cbad8afaacf4b0f0b29740c50af3dbe21fe5f1c7c83dec7f9b39f396f9fff` |

| Cached artifact | Repository digest |
|---|---|
| PG17 candidate | `sha256:6942962433a569e87f228b4d4ab7e11db5deca64e43babb3a038443ad6c4f1bb` |
| n8n 2.50.12 | `sha256:c3bbd8f0b599f729a494b6110e82f37ea7c3e3853ead29987942e9d5f5ef8efc` |

## Checkpoint ledger for C1

The observer reads the [guarded evidence query](TICKET-97B3C-EVIDENCE.sql) privately and compares the exact prior keys and UTC instants in fresh snapshots. Use the approved observer role only. Match the link and notice on the staff device. The counts are cumulative in the fresh C1 case.

| Checkpoint | Attempts / Sessions / payable | Accepted links | Declines / captures | Paid grants / confirmations accepted | Owner / control paid |
|---|---|---:|---|---|---|
| Offer, then weak response | 0 / 0 / 0 | 0 | 0 / 0 | 0 / 0 | false / false |
| Explicit inbound reserved | 1 / 0 / 0 | 0 | 0 / 0 | 0 / 0 | false / false |
| Link accepted and original inbound replayed | 1 / 1 / 1 | 1 | 0 / 0 | 0 / 0 | false / false |
| Decline followed by scheduled unpaid read | 1 / 1 / 1 | 1 | 1 / 0 | 0 / 0 | false / false |
| Captured before settlement read | 1 / 1 / 0 | 1 | 1 / 1 | 0 / 0 | false / false |
| Committed grant before notice acceptance | 1 / 1 / 0 | 1 | 1 / 1 | 1 / 0 | true / false |
| Accepted confirmation, replay and paid food turn | 1 / 1 / 0 | 1 | 1 / 1 | 1 / 1 | true / false |

All rows require zero legacy writes and zero connected Stripe deliveries. Use the same owner, inbound, attempt, Price and Session throughout. A declined provider transaction may have separate evidence from the final charge. Preserve only their comparison results. Activation and access start are identical. Expiry is exactly 2,160 hours later. Both stay fixed across replay. No confirmation obligation before activation. Exactly one obligation at activation and one accepted SID afterward. Unknown send state requires immediate stop.

## Private handoff sheet

The sandbox owner and a second observer must complete the following outside the PR. Use aliases and checkmarks in the general report. Keep secret values, raw identities, provider payloads and links private. Require a distinct execution decision.

1. Record the separate execution decision, exact revision, case alias, run label, time window, hard stop, operator, observer, approved test account and staff consent. Cap C1 at two hours, one staff recipient, one Checkout, one decline, one successful test capture of $499 MXN, one payment confirmation, ten distinct staff inbounds and twenty total outbound messages. No real funds. No second link.
2. Supply a reviewed PG17 initialization and atomic restore method for the four embedded payment migrations with new names, ownership, effective ACLs, RLS and a run-specific target check. Use the evidence file guard on a dedicated host. Keep PostgreSQL private with no host publication. If the evidence connection uses loopback, require a reviewed isolated client binding inside the run. Require a private read-only observer, UTC error ≤1 second and ordered, redacted DB transaction times. Require evidence of both gates OFF before any authorized window, and fresh OFF checks after shutdown. Preserve every old database, volume, editor and bridge.
3. Attach the reviewed disposable workflow diff and credential-to-role map. Verify unchanged minute schedules and core node parameters. Require denial of wake for the worker login, no Stripe subscription, no hint route or credential, and no inherited error destination. Require a sandbox-only test Price, approved static return page, allowlisted provider account, dedicated test sender, sole consenting staff recipient and canonical deduplication path. Isolate every legacy branch. Check upstream failure and notice handling without retaining card, message or URL data. Resolve effective session privileges with the [Stage C preflight](TICKET-97B3B-STAGE-C.md#isolation-preflight).
4. Confirm the stop owner can immediately block inbound, both schedules and dispatch egress, restore OFF on both commercial settings, retire existing sessions, reconcile ambiguous writes and preserve evidence. List all disposable IDs and approved disposal boundaries privately. Missing ownership or any drift keeps the case BLOCKED.

**Read-only gate receipt for the future isolated DB.** After separate preparation approval the DBA and observer independently run the following from fresh, direct Sales and worker connections on the verified new run only. Replace the placeholder with the privately agreed disposable run marker. A missing value, false result or uncertain host mapping blocks progression. Record the two result booleans by role. Repeat after shutdown before retiring the disposable target.

```sql
BEGIN TRANSACTION READ ONLY;
SELECT current_database() = 'wa97c_sandbox'
       AND current_setting('app.wa97c_disposable', true) IS NOT DISTINCT FROM 'wa97c'
       AND current_setting('app.wa97c_run', true) ~ '^[0-9a-f]{48}$'
       AND current_setting('app.wa97c_run', true) IS NOT DISTINCT FROM '<approved-run-marker>'
       AS target_ok,
       current_setting('app.dietavity_commercial_episode_enabled', true) IS NOT DISTINCT FROM 'off'
       AND current_setting('app.wa_test_payments', true) IS NOT DISTINCT FROM 'off' AS both_off;
ROLLBACK;
```

On the Sales login additionally require `SELECT public.commercial_episode_feature_enabled() IS FALSE AS policy_off` to return true. Require both target and gate columns true on each connection. Grant no additional rights for this check.

**Hold point.** No case traffic, role changes, imports, resource creation or gate changes before explicit sandbox execution authorization. The steps below are the future case script. Only that separate decision can authorize the disposable runtime window.

## Card execution sequence

Use the [C1 and C2 test card rows](TICKET-97B3C-SANDBOX-RUNBOOK.md#settlement-and-delivery-matrix) for decline and retry respectively. C2 in the older matrix names the card success fixture. The only integrated case here is Stage C1. Compare the [checkpoint counts and ownership predicates](TICKET-97B3B-STAGE-C.md#deterministic-evidence-contract) at every step.

| Step | Operator and required observation |
|---|---|
| 0. Baseline | After authorized sandbox preparation, observer verifies zero legacy activity, empty queue and two healthy idle ticks. Tester consumes the free episode and receives the current accepted payment offer. Owner and unrelated control both have false paid access. Record pre-order counts. |
| 1. Authorization | Tester sends “ok”. Observe two ticks and zero reservations, Sessions, links or grants. Tester sends “Quiero comprar los 90 días por $499 MXN” once on a new SID. Require one reservation before the scheduled create. Verify one accepted usable link within four minutes and one test Session for this attempt. Replay its exact verified inbound once. All effect counts must remain unchanged. |
| 2. Decline | Open the original verified hosted Session. Within one minute use the decline fixture once. Require the provider decline, zero captured funds, zero entitlement and zero confirmation. Keep the browser on the same Checkout. Record its current due time from the ledger. |
| 3. Wait for proof | If the first natural claim predates the decline, wait for the next scheduled read. Require a matching post-decline GET and committed unpaid state within 23 minutes of decline. Confirm open, unpaid, same Checkout, lease cleared and no other payable object. Verify retry remains available and there is no paid access. An absent intermediate read is BLOCKED. Never request another link. |
| 4. Same-Session success | Within 60 seconds of that verified read, use the success fixture once on that same Session. Record one captured test payment. Browser return grants no access. Observe the next scheduled claim, authenticated Stripe read and successful evidence commit within 23 minutes of the success event. Preserve the decline as a separate provider observation. |
| 5. Access and notice | Require one matching owner, one paid attempt, one grant for exactly 2,160 hours starting at DB activation, one accepted canonical confirmation within three minutes and one approved device receipt. Control access stays false. Match the receipt to its ledger entry privately. |
| 6. Replay and close | Replay the same inbound SID again. Observe two complete minute ticks of both jobs and unchanged identities, payment counts, activation, grant boundaries, notice SID and grant source. Confirm paid access on one ordinary food turn. Require zero wake calls, zero Stripe ingress, zero legacy differences and no second payment effect. Stop both schedules and complete the [shutdown checklist](TICKET-97B3B-STAGE-C.md#stop-handoff-and-disposal). No progression to OXXO under the C1 handoff. |

**Decision.** PASS requires all checkpoints and cleanup sign-off. Missing evidence, a lost retry window or a Session that cannot be retried is BLOCKED. Wrong owner, duplicate capture or send, early access, unexpected egress, a forced wake or any legacy effect is FAIL. On either outcome stop immediately, isolate, return both gates to OFF and reconcile uncertain sends privately. Do not retry or repair the ledger. Seal only UTC, case aliases, count deltas, booleans, evidence digests and sign-off.
