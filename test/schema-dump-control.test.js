'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const schema = fs.readFileSync(path.join(__dirname, '..', 'database', 'schema.sql'), 'utf8');

test('schema snapshot has one matched pg_dump restriction envelope and one final footer', () => {
  const restrict = [...schema.matchAll(/^\\restrict ([A-Za-z0-9]+)$/gm)];
  const unrestrict = [...schema.matchAll(/^\\unrestrict ([A-Za-z0-9]+)$/gm)];
  const completion = [...schema.matchAll(/^-- PostgreSQL database dump complete$/gm)];

  assert.equal(restrict.length, 1);
  assert.equal(unrestrict.length, 1);
  assert.equal(completion.length, 1);
  assert.equal(restrict[0][1], unrestrict[0][1]);
  assert.ok(restrict[0].index < unrestrict[0].index);
  assert.ok(completion[0].index < unrestrict[0].index);
  assert.equal(schema.slice(unrestrict[0].index + unrestrict[0][0].length).trim(), '');

  const metaCommands = schema.match(/^\\\S.*$/gm) || [];
  assert.deepEqual(metaCommands, [restrict[0][0], unrestrict[0][0]]);
});
