'use strict';

const crypto = require('node:crypto');
const { Client } = require('pg');

function local(value) {
  return /^postgres(?:ql)?:\/\/[^@/]+@(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(value || '');
}

function quoteIdent(value) {
  return `"${value.replaceAll('"', '""')}"`;
}

async function createDisposableDatabase(baseUrl, label) {
  if (!local(baseUrl)) throw new Error('LOCAL_SUPABASE_DB_URL must be loopback');
  const test = new URL(baseUrl);
  const admin = new URL(baseUrl);
  admin.pathname = '/postgres';
  const name = `ticket96b_${label}_${process.pid}_${crypto.randomBytes(5).toString('hex')}`;
  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  try { await client.query(`CREATE DATABASE ${quoteIdent(name)}`); } finally { await client.end(); }
  test.pathname = `/${name}`;
  return {
    url: test.toString(),
    async drop() {
      const cleanup = new Client({ connectionString: admin.toString() });
      await cleanup.connect();
      try {
        await cleanup.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()', [name]);
        await cleanup.query(`DROP DATABASE IF EXISTS ${quoteIdent(name)}`);
      } finally { await cleanup.end(); }
    },
  };
}

module.exports = { createDisposableDatabase, local };
