# Dietavity — Project Summary

**Updated:** 2026-12-30
**Purpose:** Primary technical and product handoff for future ChatGPT/Codex work. This summary distinguishes verified production state from repository-only work and proposals.

## Current product

Dietavity is a WhatsApp nutrition and food-decision assistant for people using GLP-1 medication. A person can describe what they ate, appetite, a restaurant/menu, available ingredients, or send an eligible food image; Dietavity provides concise, practical guidance in Mexican Spanish.

| Area | Status |
| --- | --- |
| Customer experience | WhatsApp-first V4 conversation engine; no current customer portal. |
| Acquisition | Meta Click-to-WhatsApp. |
| Trial | The approved experiment is one meaningful food-decision episode free; it is not implemented or deployed. Previously promised free trials remain honored. |
| Monetization | The approved experiment is 499 MXN for 90 days as a one-time payment with no automatic renewal. It is not implemented, deployed, or publicly activated. |
| Medical boundary | General nutrition support only. Do not prescribe, sell, supply, or modify medication, dose, or treatment. |

The historical 28-day meal-plan/PDF/portal/Stripe-checkout product, subscription concepts, and longevity positioning remain technical and commercial history. They are not the current offer, customer journey, or claim set. Do not let retained legacy workflows cause the V4 product to promise plans, PDFs, checkout, a subscription, or medication services.

### Ticket 97B.1 — approved commercial specification, not implemented

[`TICKET-97B1-COMMERCIAL-RULES.md`](TICKET-97B1-COMMERCIAL-RULES.md) records
the approved one-free-episode/90-day-prepaid experiment. Its conceptual access
states (`free_available`, `free_consumed`, `paid_active`, and `paid_expired`)
are not an approved schema. Commercial authority must be deterministic; pending
payment cannot activate access, expiration cannot restore the free allowance,
and the LLM cannot decide price, payment, entitlement, or expiration.

Allowance consumption requires normal processing completion and durable provider
acceptance of every recommendation part. Failed, superseded, or ambiguous
outcomes do not consume it before reconciliation. Provider acceptance is not
proof of handset delivery; a later confirmed non-delivery correction policy is
reserved for Ticket 97B.2. The experiment permits refinements to the original
episode after consumption, but gates a new independent food decision.

Paid proactive contact remains subject to Ticket 98 safeguards; routine
nutritional proactive contact is suppressed after free consumption or paid
expiry. Honor previously promised trials and do not retroactively consume
historical free allowances. The public paywall remains inactive until the
payment and entitlement paths are operational and refund, dispute, cancellation,
and final checkout policies are resolved.

## Production architecture and invariants

```text
Twilio WhatsApp inbound
→ canonical messages ledger / provider-SID deduplication
→ ordered session claim and 10-second logical-turn batching
→ authoritative policy + bounded V4 context
→ OpenAI reasoning and response validation
→ durable outbound reservation / idempotent Twilio delivery / completion
```

- Node.js 20/Express 5 and the PM2-hosted V4 engine serve the application; Supabase/PostgreSQL is the durable data layer; self-hosted n8n orchestrates WhatsApp and operational workflows; Twilio transports WhatsApp; OpenAI supplies bounded model reasoning; legacy Stripe supports historical payment records. Nginx protects private routes; Docker hosts n8n/Gotenberg on the qualified private network.
- `public.messages.session_id` is the canonical normalized WhatsApp conversation identity. A WhatsApp identity is not authentication, and a conversation may exist before a `users` row.
- Preserve provider-SID inbound reservation, `processing_order`, atomic per-session claims/leases, FIFO ordering, output gating, durable outbound reservation, deterministic idempotency keys, and shared completion semantics. Provider API acceptance is not handset delivery.
- A logical turn batches adjacent fragments only after the 10-second sliding quiet window. Do not add generic n8n retries: recovery must remain bounded and same-owner.
- Proactive eligibility is separately guarded against newer inbound activity, unresolved processing/reconciliation, the 24-hour WhatsApp window, opt-out suppression, and its own durable reservation. Accepted proactive copy belongs in canonical history so a reply has context.
- Source control, workflow import, workflow activation, migration, and production rollout are separate facts. Import-ready n8n JSON remains inactive by default; generated artifacts and their generators/tests must stay synchronized. Never treat a merged PR or passing test as deployment evidence.

### 2026-12-30 — Production Nginx outage

Nginx started before Docker restored the bridge address `172.18.0.1`, so the
private listener could not bind and both public websites went offline.
The production systemd drop-in
`/etc/systemd/system/nginx.service.d/99-dietavity-docker-order.conf` adds
`Wants=docker.service` and `After=docker.service`. The
[Nginx deployment baseline](../deployment/TICKET-89-NGINX-BASELINE.md)
links to the preserved override.

**Production recovery verified.** Operators confirmed both effective
dependencies, checked that Docker and Nginx were active, ran `nginx -t`
successfully, and verified that both public websites recovered.
**Reboot qualification remains pending.**

### Tickets 99A/99B — V4 request payload alignment, production verified

**Production verified (2026-12-20, Mexico City):** `Call V4 Conversation
Engine` received repeated HTTP `413` responses. The private Nginx listener on
port `12751` had a server-level `client_max_body_size 16k`, while rejected V4
requests were 16,684–17,592 bytes. The Express JSON parser remains limited to
32 KB. Valid V4 requests may still exceed the new 32 KB endpoint limit; this
hotfix resolves the confirmed 16 KB proxy mismatch only.

**Ticket 99B production verified:** release
`2502193f08d5a07347afbe1bb6967b745256ca0e` was deployed and PM2 restarted
successfully. The V4 route-local Express parser and the exact private Nginx V4
location now both use 1 MiB. The global Express JSON limit remains 32 KB and
the private Nginx server-level limit remains 16 KB. A 40,010-byte loopback
request and 40,010-byte and 674,010-byte private n8n-to-Nginx-to-Express
requests each returned `401`, proving those bodies reached the authenticated
V4 boundary without invoking the LLM. An operator also completed a successful
live WhatsApp conversation.

Public V4 isolation was absent during the release and was corrected in both
public HTTP and HTTPS virtual hosts with:

```nginx
location ~* ^/internal/conversation-engine/v4/resolve/?$ {
    return 404;
}
```

The production public-host configuration is not version-controlled; the
repository tracks only the private listener template. Verified public HTTPS
tests return `404` for standard, trailing-slash, and uppercase V4 paths. The
canonical `dietavity.com` HTTPS host is operational. A `www.dietavity.com`
certificate hostname mismatch remains a separate maintenance item and must not
be changed as part of Ticket 99B.

For the controlled recovery, the operator temporarily unpublished the Recovery
Poller, applied the Nginx change, and republished the Poller. The pending
message recovered without a manual execution replay or database repair.
Verification found 42/42 terminal inbound messages (38 normally completed and
4 superseded), no unfinished messages or active leases, 41/41
provider-accepted outbound messages, and no duplicate outbound provider SIDs
or bodies.

**Ticket 99A and Ticket 99B status: completed and production verified.**
Ticket 97B is ready to resume, but no Ticket 97B implementation or production
change is included here.

## Media

### Ticket 96B — single-image enrichment, production verified

Public image enrichment is active behind its controlled production configuration. The canonical Sales Engine accepts and records attachment descriptors without storing raw media; only a bounded derived observation may be persisted. The private Express/Nginx enrichment route authorizes retrieval and model access, while the workflow supplies only a claimed attachment, normalized sender, inbound message ID, and processing owner.

Admission and safety limits are authoritative:

- Exactly one attachment is eligible for enrichment in a logical turn; Ticket 96C handles more than one image before V4/enrichment.
- PostgreSQL admission is atomic and idempotent, with a 90-second reservation lease, at most 5 admitted images per sender in a rolling 24 hours, 100 globally per UTC day, and 2 active reservations.
- Ledger metadata retains identifier-only attachment material and bounded derived text (1–1,200 characters). It must never retain raw binary, Base64, credentials, or full media URLs.
- Retrieval authorization/redirect failures and unavailable configured models fail closed to the existing operator/error path. Transient media failures use bounded recovery; ambiguous outbound delivery is never blindly resent.
- A media-only turn that cannot be enriched receives a deterministic clarification. Meaningful text accompanying a non-security media fallback can continue through the text/V4 path without inventing media content.

### Ticket 96C — multi-image clarification, deployed

A grouped turn with multiple images is routed to a count-aware Spanish clarification reserved in the canonical outbound ledger, before V4 or enrichment. It asks the user to send one relevant image (typically the label/product of interest); it preserves single-image enrichment, recipient authorization, and outbound idempotency. Verified published production revision: `1ab74aba-193e-4986-a7fa-474a82f5213c`.

### Voice notes / audio — implementation is not public-activation evidence

The repository supports an `audio` derived-enrichment kind, and the validated Ticket 96B baseline included recoverable Ogg/Opus media enrichment behind controlled feature gates and focused media regressions. However, the available verified record does **not** establish a public voice-note rollout, an enabled production voice flag, or real-user voice processing. Treat voice notes as not publicly available until those three facts are independently verified. Do not imply that image activation automatically enables audio.

Remaining media limits: no multi-image analysis in one turn; image understanding remains bounded to admitted single attachments; model/retrieval failures may require clarification, recovery, or operator action rather than a generated answer.

## OpenAI model migration

The current model for the three verified published workflow revisions is `gpt-6.1-terra`:

| Workflow | Merged PR | Verified production revision |
| --- | --- | --- |
| Weekly Product & Conversation Intelligence Auditor | #22 | `4f2526a6-c695-4e7c-b6c7-369add15c278` |
| Sales Engine | #23 | `eda11cd9-87b4-465c-81fc-9cb226b8a8ac` |
| WhatsApp Proactive Follow-up | #24 | `e6dc9958-0d31-4ddf-9f27-fe21fa38bd30` |

PRs #22–#24 synchronize source control to those verified production baselines; the PRs themselves did not perform production mutation. Preserve the OpenAI endpoint, structured-output contracts, prompts, roles, validation, and guarded dispatch when changing models.

This is not a repository-wide assertion that every historical/ancillary OpenAI node uses Terra. The Sales Engine still contains other model references (including `gpt-4.1-mini` and `gpt-5.1`) for retained legacy or specialized paths. Inventory the reachable path before changing or documenting any model.

## Product intelligence and commercial learning

The **Weekly Product & Conversation Intelligence** workflow reconstructs chronological, session-level canonical-ledger activity and combines deterministic facts with bounded LLM classifications: activation, food-decision need, recommendation quality, GLP-1/appetite patterns explicitly supported by the conversation, safety-boundary quality, friction, willingness-to-pay signals, and priorities. It redacts direct identifiers, uses HMAC-anonymized conversation labels, follows Mexico City weekly scheduling, and reports through the operational error path.

Important measurement limits:

- It is not a unique-user cohort system and cannot infer D1/D3/D7 retention, Meta impressions/clicks/spend/CTR/CAC, or causal campaign performance.
- The first manual production report (2026-10-18 to 2026-10-24) was a legacy-contaminated baseline: 17 conversations, 111 messages, 15 first-observed conversations, 2 prior-observed conversations, and 2 LLM-classified activated conversations. It is not a V4 performance or retention result.
- Recent evidence supports that early V4 conversations and proactive follow-up mechanics are useful enough to continue learning, not a conclusion about retention, conversion, willingness to pay, or product-market fit.
- Proactive follow-up has measurement and sample-size limits. It must remain non-commercial, identity-scoped, opt-out aware, and independently eligible; do not interpret a sent message or model classification as engagement lift.

The approved next commercial test is specified in Ticket 97B.1. It is not a
current paywall, purchase flow, recurring subscription, or billing system; no
public activation is authorized until its operational and policy prerequisites
are met.

Ticket 97B.2B implementation is complete in the reviewed PR, including the
commercial episode and paywall policy, reservation and finalization paths,
and offer recovery integration. This is repository evidence, not evidence of
production deployment or commercial activation. Commercial enforcement stays
default-off. The operator reported the disposable PostgreSQL integration suite
passed at checkpoint `dce1c57` (1 passed, 0 failed, 0 skipped); the subsequent
policy consistency correction did not change database transactions. The full
repository suite at `18823cf` passed 1,394 tests with 0 failures and 26 skips,
including database-dependent tests skipped in that run.

The Ticket 97B.2B API and Sales Engine exchange a validated commercial
candidate in the V4 response. Their closed response contracts require a
coordinated rollout or a separately reviewed compatibility stage: an older
workflow rejects the added field, and the new workflow rejects an older API
response without it. Before commercial activation, update and review the V4
commercial product authority to match the approved experiment; payment and
entitlement paths must be operational and approved, as must refund, dispute,
cancellation and final checkout policies. Paid proactive eligibility and the
limited pre-activation contextual assistance policy must be enforced with
Ticket 98 safeguards before rollout. No available checkout is implied by this
implementation.

## Status and priorities

### Completed and deployed

- V4 WhatsApp engine is active and qualified, including authenticated end-to-end processing.
- Ticket 89 private Docker-to-V4 networking is deployed: stable n8n/Gotenberg addresses, narrow Nginx access, retained data volume/bind mount, and PM2 V4 on loopback.
- Canonical ledger ordering, claims, batching, reservation, idempotency, completion, Recovery Poller, and Global Error Handler remain the operating safety baseline.
- Ticket 96B public image enrichment and Ticket 96C multi-image clarification are deployed as described above.
- The three Terra workflow revisions listed above are verified in production.

### Implemented but inactive or not publicly activated

- The import-ready proactive workflow artifact is inactive by design; activation must be established from the live workflow, not repository JSON.
- Voice-note/audio enrichment has repository implementation and tests but no verified public activation.
- Historical portal, program, checkout, and recurring-subscription machinery is retained for integrity/legacy operations, not active product behavior.

### In progress

- Accumulate clean post-cutover evidence of first useful decision, repeat use, safety, practical recommendation quality, and operational reliability.
- Keep source-controlled workflow artifacts aligned with their published n8n revisions and verify activation separately.

### Proposed or awaiting validation

- Ticket 97B.1 implementation: entitlement/payment path, paywall, and prepaid
  offer remain unimplemented and publicly inactive.
- Retention, conversion, and proactive-engagement hypotheses beyond the currently bounded measurement.
- Public voice-note rollout.

### Known risks and technical debt

- Product-market fit, repeat behavior, retention, conversion, and sustainable acquisition economics remain unproven.
- Users may seek medication/dosing/clinical advice; preserve the nutrition-only boundary and explicit escalation language.
- Low-volume data and LLM classifications can overstate trends; keep deterministic facts, classifications, and recommendations distinct.
- Generic retries, lost session ownership, bypassed reservations, or ambiguous Twilio outcomes can create duplicate/incorrect messages.
- Media is a controlled, bounded feature; multi-image analysis and verified public voice are not available.
- Legacy portal/payment/program paths and older model nodes create maintenance risk. Preserve them safely, but do not allow them to redefine the current product.

## Maintenance rule

Update this document only when the live offer, a verified production revision/activation, a materially relevant workflow or safety invariant, or validated learning changes. Record evidence category precisely; never promote plans, source code, tests, or a PR into production fact.
