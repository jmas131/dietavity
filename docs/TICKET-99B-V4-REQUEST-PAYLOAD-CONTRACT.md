# Ticket 99B: V4 request payload contract alignment

**Repository implementation only — not deployed.** Ticket 99A raised the
private V4 Nginx location to 32 KB to recover the verified 16 KB incident.
Ticket 99B aligns the V4-only Nginx and Express JSON limits at 1 MiB without
changing the server-level 16 KB Nginx limit or the global Express 32 KB limit.

## Root cause and sizing

The canonical Sales Engine serializes the compact object produced by `Build V4
Conversation Engine Request`; commercial authority and medical policy are added
inside Node after the request has passed through Nginx and Express. The global
`express.json({ limit: '32kb' })` previously ran before the V4 route, so a
valid request above 32 KB could not reach its contract validation.

The maximum compact payload containing only well-formed Unicode scalar text is
**337,293 bytes**. The calculation uses 30 history entries of 3,000 UTF-16 code
units, a 6,000-unit current message, 90 durable-memory values of 160 units,
1,200 units of media text, the maximum session and identifier fields, and JSON
structure. It uses U+0800, which occupies three UTF-8 bytes per permitted
UTF-16 code unit and is more conservative than ordinary ASCII, multibyte
astral text, or quote/backslash escaping.

The existing contract does **not** reject an unpaired UTF-16 surrogate.
`JSON.stringify` serializes each one as the six-byte ASCII escape `\\ud800`.
The conservative compact-serialization bound therefore is **673,053 bytes**,
leaving **375,523 bytes** below one MiB (1,048,576 bytes). Both bounds fit the
selected limit; this ticket deliberately preserves the existing contract's
surrogate semantics rather than changing conversational input behavior.

## Transport boundary

`lib/conversation-engine-v4/transport.js` skips the global JSON parser only
for the exact `POST /internal/conversation-engine/v4/resolve` path, then
attaches a route-local `express.json({ limit: '1mb' })`. Trailing-slash and
case variants, unsupported methods, unrelated internal routes, and public
routes retain the global 32 KB parser. The private Nginx template applies
`client_max_body_size 1m` only in the exact V4 location; its server-level 16 KB
default, V1, media enrichment, allowed-method, n8n-only allowlist, proxy
destination, and header forwarding are unchanged.

Oversized V4 JSON is rejected by the route-local parser before the handler and
cannot call the LLM. Syntactically malformed JSON is also rejected by that
parser before authentication or contract validation. Separately, syntactically
valid JSON below the transport limit reaches the existing secret check; an
authenticated request that fails the closed V4 contract returns the existing
`400 {"error":"invalid_request"}` response. The Recovery Poller continues to
reuse the same canonical V4 request and no HTTP-413 retry is added.

## Proposed production procedure and rollback

1. Review and merge the Ticket 99B change; record the reviewed `origin/main`
   SHA using the release checklist.
2. Deploy the reviewed Node application revision through the normal PM2
   procedure, then verify its health and the V4 parser behavior through the
   existing private path. Do not change the global parser or restart/replay
   workflows.
3. Update the existing private Nginx include so only the V4 resolve location
   uses `client_max_body_size 1m`; run `sudo nginx -t`, then reload Nginx.
4. Verify authenticated ordinary and bounded large synthetic V4 requests on a
   controlled environment, then observe canonical ledger, Recovery Poller, and
   duplicate-delivery signals. Do not send a production customer message solely
   for this check.
5. To roll back, first restore the prior reviewed Nginx V4 location value,
   validate Nginx, and reload it. Then restore the prior reviewed Node
   revision and continue normal bounded recovery observation. Do not manually
   replay executions or repair records.

## Remaining limitations

One MiB is a transport ceiling, not permission to expand the V4 contract.
Requests above it fail before contract handling, and any future contract-limit
increase must repeat this byte-size analysis and align both V4 transport
boundaries. Ticket 99B does not change n8n workflow behavior, history/memory
limits, model behavior, database schema, authorization, FIFO/lease ownership,
reservations, reconciliation, or delivery semantics.
