# Ticket 96C release record

This document records the grouped-image clarification release and its safe
artifact-only verification. It does not authorize future production changes.

## Production preflight evidence (2026-12-09)

- Sales Engine workflow ID: `DbdFTtuPwxTZSkp3`
- Workflow name: `Dietavity Sales Engine (Ticket 10)`
- Observed state: published / active
- Pre-release n8n revision:
  `0215a9ed-af7b-4ac8-a18a-9c46e1f5eb68` (editor short version `8c3642bd`)
- Published Ticket 96C revision:
  `1ab74aba-193e-4986-a7fa-474a82f5213c` (editor short version `1ab74aba`)
- Historical checked-in production export revision:
  `cd1914f5-cc16-43da-8fde-c172f06ca64f`
- Reviewed application baseline: `5a07367548d3381a9ba6ae3afb7bafe907864fc6`
The pre-release rollback export was preserved outside the source-controlled
release set. It is a deployment artifact, not a source-controlled release
artifact.

The recorded revision discrepancy is material: the historical export has 238
nodes and 213 connection sources, while the current production export has 246
nodes and 220 connection sources. The newer workflow adds the production
recipient authorization and Ticket 96B media-enrichment branch, and changes
the grouped-turn/media nodes. Ticket 96C was compared to the current export,
not blindly to the older historical file: only `Reserve Media Clarification`,
`Call Media Enrichment`, and the `Route Media Enrichment` connection differ.

Post-deployment readback confirmed the same workflow ID, a published/active
state, the Ticket 96C revision above, the count-aware media clarification, and
the multi-image route. Single-image enrichment and production-recipient
authorization nodes remained present.

## Local release evidence

Run from the reviewed checkout:

```bash
git diff --check
node scripts/ticket-96c-synthetic-smoke.js
node --test test/ticket-96c-multi-image-clarification.test.js test/ticket-96c-synthetic-smoke.test.js test/ticket-96b-grouped-media-contract.test.js test/ticket-98h-mixed-media-proactive-eligibility.test.js test/ticket-93-json-first-sales-engine-validation.test.js test/ticket-v4-media-clarification-routing.test.js
npm test
```

The synthetic smoke only reads the committed workflow JSON. It supplies a
synthetic grouped claim with `turn_media_count: 2` and asserts exactly one
clarification containing `Recibí tus 2 fotos`; zero V4 calls; zero image
enrichment calls; zero WhatsApp transmissions; and zero production-message
record writes.

## Pre-release readback procedure

On the production application host, before opening n8n:

```bash
cd /var/www/dietavity
git fetch origin
git rev-parse HEAD
git merge-base --is-ancestor 5a07367548d3381a9ba6ae3afb7bafe907864fc6 HEAD
git status --short
```

Record the deployed SHA. It must be the reviewed release commit, reachable from
the baseline above, and the checkout must be clean. Do not use `git pull`,
restart the application, or change environment values for this workflow-only
release.

In the production n8n editor, open workflow `DbdFTtuPwxTZSkp3` and record its
name, active state, and displayed version/revision. It must be the intended
Sales Engine and the expected pre-release active revision must be
`0215a9ed-af7b-4ac8-a18a-9c46e1f5eb68`; otherwise stop for review.

Use **Download** in that workflow to create a timestamped pre-import export.
Store it in the approved release-evidence location outside the repository and
record its checksum. This export, not a historical repository copy, is the
rollback authority.

## Historical release procedure

1. In the editor already opened for workflow `DbdFTtuPwxTZSkp3`, import
   `n8n/Dietavity Sales Engine (Ticket 10).json` into that existing workflow.
   Preserve the workflow ID, existing credentials, and Global Error Handler
   binding. Do not use the global/new-workflow import path and do not import it
   as a second active workflow. The committed artifact is explicitly inactive,
   so verify the existing published workflow remains active only after the
   intended save/publish operation.
2. Inspect the two intended changes: grouped-media fallback routes to the
   existing clarification reservation, and that reservation formats the body
   from `turn_media_count`.
3. Save/publish through the existing workflow's editor controls. If the editor
   produces a new version, record its revision and confirm the workflow remains
   the sole active inbound Sales Engine. No server restart, migration, or
   Twilio configuration change is part of this release.
4. Re-run `node scripts/ticket-96c-synthetic-smoke.js` from the reviewed release
   checkout and retain its JSON output in the release record. It is deliberately
   local/artifact-only; do not substitute a real WhatsApp message or real image.
5. Read the n8n execution log only for import/publish confirmation. Do not run
   a production webhook execution as a smoke test.

## Rollback procedure

With explicit rollback authorization, open workflow `DbdFTtuPwxTZSkp3` and
import the timestamped pre-import export into **that same workflow ID**. Restore
its prior published version and active state, verify its credentials and Global
Error Handler binding, and read back the workflow ID/version/active state.

Do not delete workflows, inbound/outbound `messages` rows, execution history,
or provider evidence. A workflow rollback cannot unsend an already accepted
WhatsApp message; investigate any such message through the normal reconciliation
process.
