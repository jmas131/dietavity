# Schema snapshot restoration

`database/schema.sql` is an authoritative pg_dump-style Supabase schema snapshot. Restore it only into a disposable, isolated local Supabase-compatible PostgreSQL database; it is not a production migration or deployment procedure.

## Extension prerequisite

Ticket 58 introduced a GiST exclusion constraint for `public.product_facts`. Before restoring the snapshot, install `btree_gist` in the disposable target database:

```bash
psql "$LOCAL_SUPABASE_SCHEMA_RESTORE_DB_URL" -X -v ON_ERROR_STOP=1 \
  -c 'CREATE EXTENSION IF NOT EXISTS btree_gist;'
```

`btree_gist` is deliberately an environment prerequisite rather than a change to the historical Ticket 58 migration or the snapshot's business schema.

## Reproducible local validation

Start a local Supabase stack, create a fresh disposable database in that stack, and set a loopback URL to that database. The URL must not identify a shared or production database.

```bash
supabase start
psql 'postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres' -X -v ON_ERROR_STOP=1 \
  -c 'CREATE DATABASE dietavity_schema_restore;'
export LOCAL_SUPABASE_SCHEMA_RESTORE_DB_URL='postgresql://supabase_admin:postgres@127.0.0.1:54322/dietavity_schema_restore'
export DIETAVITY_SCHEMA_RESTORE_DISPOSABLE=1
node --test test/schema-restore.postgres.integration.test.js
```

The snapshot preserves Supabase object ownership, so its restore URL must authenticate as a local principal able to `SET ROLE supabase_admin`; the documented local `supabase_admin` role satisfies that requirement. The test reports a connection/preflight failure as local database unavailability. Once the preflight succeeds, a nonzero `psql` restore is reported as a schema SQL failure. It installs `btree_gist` before executing the complete snapshot and requires the explicit disposable-target acknowledgement.
