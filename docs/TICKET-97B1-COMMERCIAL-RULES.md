# Ticket 97B.1 — Commercial Rules and Customer Lifecycle

## Status and scope

This document records the approved Dietavity monetization experiment. It is a
product and commercial specification only. It does not implement an
entitlement, payment, paywall, database schema, Stripe product, workflow,
prompt, or production behavior.

Tickets 99A and 99B remain completed and production-verified. This ticket
does not change that production baseline, Ticket 96C media behavior, Ticket 98
proactive eligibility, or the Terra migration.

## Approved experiment

Dietavity will allow one meaningful food-decision episode for free. It will
present a paid offer immediately after delivering the first meaningful
recommendation. The customer may continue to refine that original
recommendation.

The initial paid offer is **499 MXN for 90 days**, as a one-time payment with
no automatic renewal. Paid customers may receive proactive follow-ups only when
they also satisfy the existing Ticket 98 eligibility safeguards. Before
activation, contextual proactive assistance may be limited; it is not routine
nutritional follow-up. Routine nutritional proactive follow-up must be
suppressed after the free allowance is consumed and after paid access expires.

The prospective preferential renewal of **249 MXN for another 90 days** is an
internal strategy, not a public offer or launch commitment.

## Commercial lifecycle

The following names describe product access states. They are not an approved
database schema, enum, table, or migration plan. Payment-processing status is
separate from access state.

| Conceptual access state | Meaning | Food-decision permission | Proactive permission |
| --- | --- | --- | --- |
| `free_available` | The one free meaningful episode remains available. | One new meaningful episode may be served. Clarification, social interaction, administrative questions, medical-only escalation, and refinements do not consume it. | Only limited contextual assistance, subject to existing safeguards. |
| `free_consumed` | The free meaningful episode was validly consumed. | Permit refinements of the original episode, commercial questions, payment assistance, and safety guidance. Gate a new independent food decision. | No routine nutritional follow-up. |
| `paid_active` | A verified successful payment created an unexpired paid entitlement. | Permit food-decision assistance within the paid access promise. | Permitted only when the Ticket 98 eligibility safeguards independently allow it. |
| `paid_expired` | Paid entitlement has ended. It does not restore the free allowance. | Do not authorize a new independent food decision under the expired entitlement. Preserve safety guidance, commercial/payment assistance, and the post-consumption original-episode boundary. | No routine nutritional follow-up. |

```text
free_available
  └─ normal processing completes and every recommendation part has durable
     provider acceptance
     └─ free_consumed + one initial paid offer

free_available or free_consumed or paid_expired
  └─ verified successful payment
     └─ paid_active

paid_active
  └─ entitlement reaches its deterministic expiration
     └─ paid_expired
```

Pending, failed, disputed, refunded, cancelled, or otherwise unresolved payment
processing must not activate paid access. Payment processing may be represented
by implementation-specific states, but it must not be conflated with the four
conceptual access states above.

## Meaningful episode and allowance consumption

A meaningful episode requires both a genuine food-related need and substantive,
practical food guidance. Clarification, social interaction, administrative
questions, medical-only escalation, and a refinement of the original
recommendation do not consume an additional allowance. A new independent food
decision is not a refinement merely because it occurs in the same chat.

The operational consumption trigger is normal processing completion plus
durable provider acceptance of every recommendation part. Failed, superseded,
or ambiguous outcomes do not consume the allowance before reconciliation.
Provider acceptance is not proof of handset delivery. A subsequent confirmed
non-delivery correction policy remains to be defined in Ticket 97B.2.

Retries and recovery must not produce duplicate initial paid offers. After a
valid consumption, Dietavity must still permit refinements of the original
episode, commercial questions, payment assistance, and safety guidance. It
must gate new independent food decisions without blocking safety or
administrative support.

## Commercial authority and payment rules

Price, payment status, entitlement, expiration, and access decisions are
deterministic and authoritative. An LLM may help interpret food needs or
compose bounded customer-facing wording, but it may not decide commercial
authority or invent price, eligibility, payment success, entitlement, or an
expiration.

Paid access begins only after verified successful payment. A checkout attempt,
payment-pending state, payment link, customer assertion of payment, or model
interpretation is not activation. Expiration does not reset the free allowance.

The public paywall must remain inactive until the payment and entitlement paths
are operational and the launch policies below are resolved. This rule does not
authorize creating payment links or accepting live payments in Ticket 97B.1.

## Customer protections and grandfathering

- Honor a free trial previously promised to a customer. The experiment must not
  revoke or shorten that promise.
- Do not retroactively consume a free allowance from historical conversations.
  Consumption begins only through the future, approved implementation path.
- Keep the paid offer one-time; do not imply subscription billing or automatic
  renewal.
- Keep the existing nutrition-only safety boundary. Medical-only escalation and
  safety guidance remain available and must never be monetized as food-decision
  access.
- Preserve Ticket 98 safeguards for any proactive contact, including its
  independent eligibility, suppression, durable reservation, and canonical
  history requirements. Paid status alone is insufficient to send a message.

## Required measurement

The implementation must make the experiment auditable without treating
analytics as a conversation ledger or collecting unnecessary sensitive data.
Use the canonical message ledger for actual inbound and intended/final outbound
customer communication; record only operationally necessary commercial
evidence in the appropriate idempotent business-event path.

At minimum, measurement must distinguish:

- meaningful-episode candidates, valid consumption, failed/superseded/ambiguous
  recommendation outcomes, and non-consuming interactions;
- initial offer presentation, duplicate-offer suppression, payment assistance,
  and commercial questions;
- payment initiation or pending state versus verified payment, entitlement
  activation, expiration, and any renewal experiment;
- original-episode refinement versus a gated independent food decision;
- eligible paid proactive contact, suppressed proactive contact, and the
  independent Ticket 98 reason for suppression; and
- previously promised trial and historical no-retroactive-consumption handling.

Metrics must not claim unique-user retention, causal conversion, handset
delivery, or payment success without the appropriate authoritative evidence.
Do not store full conversations, customer identifiers beyond operational need,
or detailed health/profile information in commercial-event metadata.

## Proposed implementation details — not approved by this ticket

The following are implementation questions, not product authorization:

- The persistent representation of access, payment, entitlement, episode
  identity, offer idempotency, and expiration.
- How to identify and bound an original episode across messages, time, grouped
  media, recovery, and an interrupted or superseded turn.
- The exact authoritative payment verification source and reconciliation path.
- The deterministic offer copy, user-facing paywall, and the precise gate
  response for a new independent food decision.
- Event keys, data retention, reporting shape, and any migration or workflow
  changes.

Any implementation must preserve the canonical WhatsApp ledger, provider-SID
inbound reservation, ordered claims, output gating, durable outbound
reservation, idempotency, reconciliation, Ticket 96C media handling, and
Ticket 98 eligibility controls.

## Unresolved launch policies

Live payment acceptance requires explicit decisions for refund, dispute,
cancellation, and final checkout policies. These policies are not approved by
this ticket and must be resolved before the public paywall is activated.

The 90-day entitlement calculation also needs an implementation-level
definition of its authoritative start timestamp and timezone. That definition
must be deterministic and must not activate access before verified payment.

Ticket 97B.2 must define the correction policy for confirmed non-delivery after
the operational consumption trigger. It must not weaken the durable reservation
or reconciliation path or blindly resend an ambiguous provider outcome.

## Ticket 97B.2 reference acceptance scenario

Use this synthetic, anonymized restaurant conversation as a future
implementation acceptance scenario. Do not use real transcripts or customer
identifiers.

1. A customer asks for help choosing a restaurant meal.
2. Dietavity delivers the first meaningful recommendation.
3. The free allowance is consumed and one paid offer is presented.
4. The customer subsequently makes two restaurant-menu image requests.
5. Both requests are permitted as refinements of the original episode, subject
   to the existing Ticket 96C media-admission and clarification rules.
6. No duplicate commercial offer is generated, including through retries or
   recovery.
7. Routine proactive follow-up is suppressed without active paid access.

This scenario documents expected behavior only. Its implementation belongs to
Ticket 97B.2, not this ticket.
