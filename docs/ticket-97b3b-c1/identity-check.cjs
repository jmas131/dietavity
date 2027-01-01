// Never load n8n, provider nodes, Sales policy or payment code.
const assert = require('node:assert/strict');
const [gate, guard, staffTag, senderTag, accountTag] = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
const staff = '+12025550101';
const sender = '+12025550102';
const account = 'AC' + 'b'.repeat(32);
const bind = text => text.replaceAll(staffTag, staff).replaceAll(senderTag, sender).replaceAll(accountTag, account);
const data = { from: 'whatsapp:' + staff, to: 'whatsapp:' + sender, accountSid: account,
  messageSid: 'SM' + '2'.repeat(32), numMedia: '0', body: 'fixture' };
const item = { json: { data } };
const run = (body, items) => new Function('$input', body)({ all: () => items });
assert.deepEqual(run(gate, [item]), []);
assert.deepEqual(run(bind(gate), [item]), [item]);
assert.deepEqual(run(bind(gate), [item, item]), []);
for (const diff of [{ from: data.to }, { to: data.from }, { accountSid: '' }, { numMedia: 1 },
  { numMedia: null }, { body: ' ' }, { sid: data.messageSid }, { messageSid: 'invalid' },
  { AccountSid: account }, { from: staff }, { from: data.from + ' ' }]) {
  assert.deepEqual(run(bind(gate), [{ json: { data: { ...data, ...diff } } }]), []);
}
const address = (text, session_id) => new Function('$json', 'return ' + text.slice(3,-2))({ session_id });
assert.throws(() => address(guard, staff));
assert.equal(address(bind(guard), staff), staff);
for (const other of [sender, undefined, 'whatsapp:' + staff, staff + ' ', null]) {
  assert.throws(() => address(bind(guard), other));
}
console.log('Staff guards PASS: one synthetic pair, unbound, mixed, alias, account, media and wrong-recipient controls.');
