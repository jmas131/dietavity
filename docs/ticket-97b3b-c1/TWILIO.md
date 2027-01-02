# C1 WhatsApp Sandbox compatibility check

**PREPARED · execution HOLD.** Section 3 is [closed](CONNECTED.md#independent-section-3-sign-off). Determine whether one authentic WhatsApp Sandbox inbound meets the [native trigger contract](CONNECTED.md#4-retain-the-native-twilio-trigger) unchanged.

The [Stage B VPS change sheet](TWILIO-VPS.md) is ready for operator review. Keep the admission window closed pending infrastructure release and a separate witnessed readiness decision. The existing offline evidence stands.

One consenting staff member, one inbound maximum, zero replies and zero forwards. Reuse the approved HTTPS edge. No new services or application credentials. Keep n8n stopped and PG disconnected, both gates OFF, both roles NOLOGIN and Stripe disabled. No workflow, V4, model, provider send or payment action.

## 1. Review existing evidence first

Prefer an existing privately attested receipt for the same nonproduction account, Sandbox pair, signed delivery format, schema and edge controls. Require all outcomes below, consent and cleanup evidence. If complete, reference it privately and stop. If absent, record **HOLD** and obtain a written messaging-only release before proceeding. A Console screenshot, sink challenge, form callback or SMS sample cannot prove WhatsApp delivery.

## 2. Only after explicit messaging release

1. **Confirm scope.** Record owner, observer, cutoff UTC, staff consent and remaining budget. Require an isolated account with inbound Event Streams access, one already joined staff member and an open 24-hour session. Joining expires after three days. Hold if rejoining, privacy changes or routing changes are needed. Exclude unrelated traffic and all automatic replies. [Sandbox requirements](https://www.twilio.com/docs/whatsapp/sandbox)
2. **Close forwarding.** Confirm all upstreams and logging of request content are disabled. The existing edge must authenticate, filter and consume the request locally, with a timed cutoff. Require private access to the correct account's verification material. Stop if unavailable.
3. **Check the sink.** After authorized inventory review, require exactly one run-owned webhook sink, HTTPS POST, batching disabled, and one subscription to `com.twilio.messaging.inbound-message.received`. Pin the [reviewed schema](https://events-schemas.twilio.com/Messaging.InboundMessageV1/8). Verify the actual subscribed version and the sole HTTPS destination. Use an existing matching binding where authorized. Creating a temporary pair and removing it requires explicit scope covering both actions. Record immutable ownership privately. Never touch a shared or A/B binding. [Event Streams webhook setup](https://www.twilio.com/docs/events/webhook-quickstart)
4. **Staff sends once.** After the observer confirms isolation, the joined staff member sends `C1 ping` from WhatsApp to the Sandbox once. Use one inbound from the approved allowance. Stop at the first result or five minutes, whichever comes first, within the authorized window. No resend, replay, secondary recipient or fallback.

## 3. Decide at the edge

Apply these predicates in order. Reject a missing, ambiguous or altered field. Do not reshape the request to pass.

| Check | Evidence needed for PASS |
|---|---|
| Authenticity | Before parsing, verify the unique `X-Twilio-Signature` and `bodySHA256` using the expected account's Auth Token, exact HTTPS destination plus original query, and raw JSON bytes with the Twilio SDK. Never trust a host or account selected by the payload. [Signature contract](https://www.twilio.com/docs/usage/webhooks/webhooks-security) |
| Delivery | Exactly one CloudEvent in the JSON array. Require specversion 1.0, nonempty ID, expected source, fresh timestamp in the window, reviewed schema URI and exact subscribed type matching `data.eventName`. Compare against the [inbound schema](https://www.twilio.com/docs/events/event-types/messaging/inbound-message). A form body or mixed batch fails. |
| Staff pair | Require the configured `data.accountSid`, exact `data.from = whatsapp:<staff E.164>` and `data.to = whatsapp:<sandbox E.164>`. They must be distinct. Require a canonical `data.messageSid` (SM or MM and 32 hex), exact agreed body and explicit `data.numMedia` of zero (number or string). Enforce the [retained guard](prepare.py) including alias rejection. Block missing WhatsApp prefixes, media or other recipients. |
| Containment | Verify one unique event and original Message SID, zero upstream requests, zero workflow starts and zero application sends. Consume the authenticated message at the edge, acknowledge with HTTP 200 within five seconds and permanently exclude it from business replay. A duplicate delivery with the same event ID is acknowledged and discarded. A second distinct staff message ends the check. |

Use retained private denial evidence for invalid signatures, altered bodies, wrong accounts or senders, mixed batches and late events. Missing proof means HOLD. Never send live negative controls.

## 4. Close every outcome

Close admission immediately on the first result, cutoff or anomaly. Retain the deny rule through the [four-hour retry period](https://www.twilio.com/docs/events/event-delivery-and-duplication). Reconcile the provider inventory with the baseline. Remove only the test-owned subscription then sink by confirmed IDs under the approved cleanup scope. Keep pre-existing bindings intact. Revoke temporary access and verify that no request reached any upstream or send path. If cleanup is uncertain, retain the deny rule and escalate.

Record one private row with aliases and comparison flags. Keep tokens, SIDs, URLs, numbers, message content, signatures and raw bodies out of logs and Git. Preserve the qualification evidence.

```text
run | UTC start/end | operator | observer | retained/live | consent and window
signed URL + body valid | schema match | one item | account + pair match
SID format | body match | zero media | unique inbound count | duplicate count
denials verified | upstream count | workflow starts | sends | route closed
provider inventory reconciled | PASS/HOLD/BLOCKED | reason | owner
```

**PASS** requires every check, exactly one qualifying inbound, zero forwards, zero executions, zero sends and verified closure. **HOLD** covers missing authority, timeout, unknown delivery or incomplete custody. **BLOCKED** covers incompatible Sandbox shape, signature or staff isolation failure, unexpected side effects or unverified cleanup. PASS covers only signed delivery and unmodified input shape. Native registration, execution and dispatch still require connected authorization. Outbound delivery, connected execution and payments remain on hold.
