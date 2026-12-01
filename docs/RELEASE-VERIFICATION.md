# Release verification checklist

Repository preparation and production deployment are separate authorized actions.

## Before merge

- Fetch `origin`; confirm the PR branch is based on the current `origin/main`.
- Confirm the worktree is clean and the PR excludes unrelated/uncommitted work.
- Review migration files with `database/schema.sql`, and regenerate/validate any generated n8n artifact.
- Run focused tests and `npm test`; record failures and skips.

## Before deployment

- Record the reviewed, merged `origin/main` SHA.
- Record the n8n workflow IDs and intended published revisions; export the current production workflow for rollback.
- Record the migration identifiers and confirm the approved migration order.
- Confirm deployment authorization, rollback reference, and that no uncommitted files are included.

## After deployment

- Read back the application SHA and confirm it is reachable from `origin/main`.
- Read back each published n8n workflow ID, revision, and active state; confirm it matches the tracked artifact.
- Verify the applied Supabase migration identifiers and the relevant smoke checks.
- Complete a release record using `docs/RELEASE-RECORD-TEMPLATE.md`.
