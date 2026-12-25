'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { project } = require('../scripts/generate-ticket-97b3b-payments');

const url = process.env.WA_DISPOSABLE_DB_URL;
const migration = name => fs.readFileSync(path.join(__dirname, '../database/migrations', name), 'utf8');
function run(sql, expectedError) {
  const input = "SET app.wa_test_payments='on';\n" + sql;
  const r = spawnSync(process.env.PSQL_BIN || 'psql', [url, '-XqAt', '-v', 'ON_ERROR_STOP=1'], { input, encoding: 'utf8' });
  if (expectedError) {
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, expectedError);
  } else assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}
const flags = `SET app.dietavity_commercial_episode_enabled='on';
SET app.wa_test_payments='on';
SET app.wa_test_price='price_Test';
SET app.wa_test_product='prod_Test';
SET app.wa_test_success_url='https://example.org/success';`;

test('disposable WA90 ledger, entitlement, notice and owner refund transactions', { skip: !url && 'WA_DISPOSABLE_DB_URL required' }, () => {
  assert.match(url, /^postgresql:\/\/postgres@127\.0\.0\.1:55439\/dietavity_97b3b_test$/);
  require('../test-support/commercial-postgres')(run, migration, 'dietavity_97b3b_test');
  run(migration('20261224_ticket_97b3b_payments.sql'));
  assert.equal(run("SELECT has_function_privilege('service_role','public.owner_wa_refund(uuid,uuid)','execute')"), 'f');
  assert.equal(run("SELECT has_table_privilege('anon','public.wa_checkout_attempts','select')"), 'f');
  for (const [index,method] of ['card','oxxo'].entries()) {
    const identity = '+52555555555' + index;
    const id = run(`INSERT INTO messages(session_id,direction,body,provider,provider_message_sid,processing_order,processing_owner,processing_lease_until)
      VALUES('${identity}','inbound','Quiero pagar los 90 días','twilio','SM'||repeat('${index}',32),${index + 2},'owner',now()+interval '5 minutes') RETURNING id;`);
    run(`INSERT INTO conversation_commercial_access(session_id,free_episode_inbound_id,free_consumed_at) VALUES('${identity}','${id}',now())`);
    const reserve = `SELECT public.reserve_wa_checkout('${id}','${identity}','owner')`;
    assert.equal(run(reserve), 'f');
    assert.equal(run(flags + `UPDATE messages SET metadata='{"turn_member_count":2}' WHERE id='${id}';` + reserve), 'f');
    run(`UPDATE messages SET metadata='{}' WHERE id='${id}'`);
    assert.equal(run(flags + "UPDATE messages SET body='sí' WHERE id='"+id+"';"+reserve), 'f');
    assert.equal(run(flags + `UPDATE messages SET body='Mándame el enlace de pago' WHERE id='${id}';` + reserve), 'f');
    run(`WITH offer AS (
      INSERT INTO messages(session_id,direction,provider,body,delivery_status,metadata)
      VALUES ('${identity}','outbound','twilio','90 días por $499 MXN','accepted','{"commercial_offer_obligation":true}')
      RETURNING id
    ) UPDATE conversation_commercial_access SET initial_offer_state='accepted', initial_offer_outbound_id=offer.id
      FROM offer WHERE session_id='${identity}';
      UPDATE messages SET timestamp=clock_timestamp() WHERE id='${id}';`);
    assert.equal(run(flags + reserve), 't');
    assert.equal(run(flags + reserve), 'f');
    const claim = () => JSON.parse(run('SELECT row_to_json(job) FROM public.claim_wa_checkout() job'));
    const first = claim();
    run(`UPDATE wa_checkout_attempts SET due_at=now() WHERE id='${first.attempt}'`);
    const job = claim();
    assert.equal(first.attempt, job.attempt);
    assert.notEqual(first.token, job.token);
    const { attempt } = job;
    const record = (lease, evidence, error) => run(`SELECT public.record_wa_checkout('${attempt}','${lease.token}','${JSON.stringify(evidence)}'::jsonb)`, error);
    const session = {
      id: 'cs_test_' + index, client_reference_id: 'wa90:' + attempt, amount_total: 49900, currency: 'mxn',
      metadata: { wa_attempt: attempt, purchase_type: 'wa90' }, mode: 'payment', livemode: false,
      url: 'https://checkout.stripe.com/c/pay/cs_test_' + index + '#test', status: 'open', payment_status: 'unpaid',
    };
    assert.equal(run('SELECT count(*) FROM public.claim_wa_checkout()'), '0');
    const opened = project(session, null, job);
    assert.equal(record(first, opened), 'stale');
    assert.equal(record(job,opened),'created');
    assert.equal(record(job,opened),'stale');
    const link = run('SELECT outbound FROM public.claim_wa_notice()');
    assert.match(link,/^[a-f0-9-]{36}$/);
    assert.equal(run('SELECT outbound FROM public.claim_wa_notice()'),'');
    run(`SELECT public.finish_wa_notice('${link}','SM'||repeat('${index+2}',32))`);
    const waiting = claim();
    session.status = 'complete';
    assert.equal(record(waiting,project(session,null,waiting)),'pending');
    assert.equal(run(`SELECT count(*) FROM commercial_entitlements WHERE session_id='${identity}'`),'0');
    run(`SELECT public.wake_wa_checkout('${session.id}')`);
    const check = claim();
    const intent = 'pi_' + index;
    const charge = { id:'ch_'+index, payment_intent:intent, livemode:false, status:'succeeded',
      amount_captured:49900, currency:'mxn', disputed:false, amount_refunded:0, payment_method_details:{type:method} };
    session.payment_status='paid';
    session.payment_intent={id:intent,metadata:{wa_attempt:attempt},amount_received:49900,currency:'mxn',livemode:false,status:'succeeded',latest_charge:charge};
    session.line_items={has_more:false,data:[{amount_total:49900,currency:'mxn',quantity:1,
      price:{id:'price_Test',product:'prod_Test',unit_amount:49900,type:'one_time'}}]};
    const events={data:[{type:'payment_intent.succeeded',id:'evt_'+index,livemode:false,created:Number(job.since)+270,
      data:{object:{id:intent,status:'succeeded'}}}]};
    const paid=project(session,events,check);
    for (const patch of [{currency:'usd'},{livemode:true},{amount:24900},{price:'price_Other'},{method:'cash'},
      {single_item:false},{received:0},{disputed:true},{event:null},{intent_attempt:null},{amount_refunded:1}]) {
      record(check,{...paid,...patch},/WA_(SESSION|PAYMENT)/);
    }
    // Failure after entitlement insertion must roll back the entire activation.
    run(`CREATE FUNCTION public.reject_activation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      RAISE EXCEPTION 'injected payment failure'; END $$;
      CREATE TRIGGER reject_activation BEFORE UPDATE ON wa_checkout_attempts
      FOR EACH ROW WHEN (NEW.phase='paid' AND OLD.phase='waiting') EXECUTE FUNCTION reject_activation();`);
    record(check, paid, /injected payment failure/);
    assert.equal(run(`SELECT count(*) FROM commercial_entitlements WHERE session_id='${identity}'`), '0');
    run('DROP TRIGGER reject_activation ON wa_checkout_attempts; DROP FUNCTION public.reject_activation()');
    assert.equal(record(check,paid),'activated');
    assert.equal(record(check,paid),'stale');
    assert.equal(run(`SELECT count(*) FROM commercial_entitlements g JOIN wa_checkout_attempts a
      ON g.source_reference='wa90:'||a.id WHERE a.id='${attempt}' AND g.starts_at=a.activated_at
      AND g.ends_at-g.starts_at=interval '2160 hours' AND a.stripe_succeeded_at<g.starts_at`),'1');
    if (method==='oxxo') run(`UPDATE messages SET timestamp=now()-interval '25 hours' WHERE id='${id}'`);
    const confirmation=run('SELECT outbound FROM public.claim_wa_notice()');
    if (method==='card') {
      assert.ok(confirmation);
      run(`SELECT public.finish_wa_notice('${confirmation}','SM'||repeat('e',32))`);
      run(`SELECT public.owner_wa_refund('${attempt}')`);
      const verify=claim();
      record(verify,paid,/WA_REFUND/);
      charge.amount_refunded=49900;
      charge.refunds={data:[{id:'re_Test',charge:charge.id,amount:49900,currency:'mxn',livemode:false,status:'succeeded'}]};
      assert.equal(record(verify,project(session,null,verify)),'refund_verified');
    } else {
      assert.equal(confirmation,'');
      run(`SELECT public.owner_wa_refund('${attempt}')`,/WA_REFUND/);
      run(`SELECT public.owner_wa_refund('${attempt}',gen_random_uuid())`);
    }
    assert.equal(run(`SELECT count(*) FROM messages WHERE idempotency_key='wa90:confirmation:${attempt}' AND delivery_status='${index?'failed':'accepted'}'`),'1');
    assert.equal(run('SELECT count(*) FROM public.claim_wa_notice()'), '0');
    assert.equal(run(`SELECT count(*) FROM wa_checkout_attempts WHERE id='${attempt}' AND refund_reference IS NOT NULL`),'1');
  }
});
