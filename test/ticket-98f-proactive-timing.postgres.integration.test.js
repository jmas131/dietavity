'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { Client } = require('pg');

const url = process.env.LOCAL_TICKET98F_DB_URL;

test('Ticket 98F timing helper preserves the next-morning opportunity without crossing the safe WhatsApp window', { skip: !url ? 'LOCAL_TICKET98F_DB_URL is required' : false }, async () => {
  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    const inbound = '2026-12-04 13:29:00-06';
    const check = async checked => (await db.query('SELECT public.proactive_followup_timing_eligible($1::timestamptz,$2::timestamptz) AS eligible', [inbound, checked])).rows[0].eligible;
    assert.equal(await check('2026-12-05 01:29:00-06'), false, 'overnight sending remains blocked');
    assert.equal(await check('2026-12-05 08:00:00-06'), true, 'the first permitted morning run remains eligible');
    assert.equal(await check('2026-12-05 12:59:00-06'), true, 'the safe window remains available');
    assert.equal(await check('2026-12-05 13:00:00-06'), false, 'the 30-minute safety margin prevents an expired-window send');
  } finally { await db.end(); }
});
