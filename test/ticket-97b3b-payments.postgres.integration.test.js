'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { project, voucherFailure } = require('../scripts/generate-ticket-97b3b-payments');

const worker = require('../n8n/Dietavity WhatsApp Payments (Ticket 97B.3B).json');
const [, validator, rpc] = worker.nodes;
const validate = new Function('$input', validator.parameters.jsCode);
const privateHeaders = { 'content-type': 'application/json', 'x-wa97-token': 'a'.repeat(64) };

const url = process.env.WA_DISPOSABLE_DB_URL;
const migration = name => fs.readFileSync(path.join(__dirname, '../database/migrations', name), 'utf8');
function run(sql, expectedError, testPayments = true) {
  const input = testPayments ? "SET app.wa_test_payments='on';\n" + sql : sql;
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
  run(migration('20261225_ticket_97b3b_review.sql'));
  run(migration('20261226_ticket_97b3c_oxxo_terminal_failure.sql'));
  run(migration('20261227_ticket_97b3c_atomic_wake.sql'));
  assert.equal(run(`SELECT has_function_privilege('service_role','public.wake_wa_checkout(text)','execute')
    AND NOT has_function_privilege('anon','public.wake_wa_checkout(text)','execute')
    AND NOT has_function_privilege('authenticated','public.wake_wa_checkout(text)','execute')
    AND NOT has_table_privilege('service_role','public.wa_checkout_attempts','update')`),'t');
  assert.equal(run("SELECT has_function_privilege('service_role','public.owner_wa_refund(uuid,uuid)','execute')"), 'f');
  assert.equal(run("SELECT has_table_privilege('anon','public.wa_checkout_attempts','select')"), 'f');
  const cta = '¿Quieres que te envíe el enlace de pago?';
  for (const [index,method] of ['card','oxxo','expired'].entries()) {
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
      INSERT INTO messages(session_id,direction,provider,body,delivery_status,metadata,provider_message_sid)
      VALUES ('${identity}','outbound','twilio','Ya usaste tu episodio gratuito. Puedes activar 90 días por $499 MXN con pago único, sin renovación automática. ${cta}','accepted','{"commercial_offer_obligation":true,"wa_checkout_cta":"wa90-v1"}','SM'||repeat('${index+6}',32))
      RETURNING id
    ) UPDATE conversation_commercial_access SET initial_offer_state='accepted', initial_offer_outbound_id=offer.id
      FROM offer WHERE session_id='${identity}';
      UPDATE messages SET timestamp=clock_timestamp() WHERE id='${id}';`);
    run(`UPDATE messages SET body='Sí' WHERE id='${id}'`);
    const offerMatch = `id=(SELECT initial_offer_outbound_id FROM conversation_commercial_access WHERE session_id='${identity}')`;
    assert.equal(run(flags + `UPDATE messages SET delivery_status='pending' WHERE ${offerMatch};` + reserve), 'f');
    assert.equal(run(flags + `UPDATE messages SET delivery_status='accepted',body='¿Quieres una receta?' WHERE ${offerMatch};` + reserve), 'f');
    run(`UPDATE messages SET body='Ya usaste tu episodio gratuito. Puedes activar 90 días por $499 MXN con pago único, sin renovación automática. ${cta}' WHERE ${offerMatch}`);
    for (const reply of ['ok','vale','sí?','sí pero cuánto cuesta','no','gracias','sí, pero después','claro','sí y quiero una receta']) {
      assert.equal(run(flags + `UPDATE messages SET body='${reply}' WHERE id='${id}';` + reserve), 'f', reply);
    }
    run(`UPDATE messages SET body='${index?'Sí, por favor!':'Sí'}' WHERE id='${id}'`);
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
    session.line_items={has_more:false,data:[{amount_total:49900,currency:'mxn',quantity:1,
      price:{currency:'mxn',livemode:false,id:'price_Test',product:'prod_Test',unit_amount:49900,type:'one_time'}}]};
    session.payment_intent=null;
    session.expires_at=Math.floor(Date.now()/1000)+3600;
    assert.equal(run('SELECT count(*) FROM public.claim_wa_checkout()'), '0');
    const opened = project(session, null, job);
    for (const patch of [{price:'price_Other'},{stripe_product:'prod_Other'},{amount:1},{currency:'usd'},
      {quantity:2},{single_item:false},{single_item:null},{no_intent:false},{expires:1}]) {
      record(job,{...opened,...patch},/WA_(SESSION|CHECKOUT)/);
      assert.equal(run("SELECT count(*) FROM messages WHERE message_kind='checkout' AND session_id='"+identity+"'"), '0');
    }
    assert.equal(record(first, opened), 'stale');
    assert.equal(record(job,opened),'created');
    assert.equal(record(job,opened),'stale');
    const link = run('SELECT outbound FROM public.claim_wa_notice()');
    assert.match(link,/^[a-f0-9-]{36}$/);
    assert.equal(run('SELECT outbound FROM public.claim_wa_notice()'),'');
    run(`SELECT public.finish_wa_notice('${link}','SM'||repeat('${index+2}',32))`);
    function followup(body, position) {
      const next = run(`INSERT INTO messages(session_id,direction,body,provider,provider_message_sid,processing_order,processing_owner,processing_lease_until)
        VALUES('${identity}','inbound','${body}','twilio','SM'||substr(md5(random()::text),1,32),${position},'owner',now()+interval '5 minutes') RETURNING id;`);
      return reserve.replace(id,next);
    }
    const unrelated = followup('Sí, por favor', 9+index*10);
    assert.equal(run(flags + unrelated), 'f');
    const request = followup('¿Me das información?', 10+index*10);
    assert.equal(run(flags + request), 'f');
    const again = followup('Reenvíame el enlace de pago por favor', 11+index*10);
    assert.equal(run(flags + again), 't');
    assert.equal(run(flags + again), 'f');
    const recovered = claim();
    assert.equal(recovered.operation, 'retrieve');
    assert.equal(recovered.checkout, session.id);
    assert.equal(record(recovered, project(session,null,recovered)), 'recovered');
    assert.equal(run(`SELECT count(*) FROM wa_checkout_attempts WHERE session_id='${identity}'`), '1');
    const secondLink = run('SELECT outbound FROM public.claim_wa_notice()');
    assert.ok(secondLink && secondLink !== link);
    assert.equal(run('SELECT count(*) FROM public.claim_wa_notice()'), '0');
    const uncertain = followup('Quiero pagar los 90 días', 12+index*10);
    assert.equal(run(flags + uncertain), 'f');
    assert.equal(run('SELECT count(*) FROM public.claim_wa_notice()'), '0');
    run(`UPDATE messages SET delivery_status='failed' WHERE id='${secondLink}'`);
    const retry = followup('Mándame el enlace de pago', 13+index*10);
    assert.equal(run(flags + retry), 't');
    const failed = claim();
    assert.equal(failed.checkout,session.id);
    assert.equal(record(failed,project(session,null,failed)),'recovered');
    run(`UPDATE messages SET timestamp=now()-interval '16 minutes' WHERE delivery_status='pending' AND message_kind='checkout'`);
    assert.equal(run('SELECT count(*) FROM public.claim_wa_notice()'), '0');
    const last = followup('Quiero comprar los 90 días por $499 MXN', 14+index*10);
    assert.equal(run(flags + last), 't');
    const deferred = claim();
    assert.equal(record(deferred,project(session,null,deferred)),'recovered');
    const thirdLink = run('SELECT outbound FROM public.claim_wa_notice()');
    assert.ok(thirdLink);
    run(`SELECT public.finish_wa_notice('${thirdLink}','SM'||repeat('${index+4}',32))`);
    const waiting = claim();
    session.status = 'complete';
    assert.equal(record(waiting,project(session,null,waiting)),'pending');
    assert.equal(run(`SELECT count(*) FROM commercial_entitlements WHERE session_id='${identity}'`),'0');
    // Test both eligible phases through the same backend RPC as the private worker.
    // Each probe uses a fresh connection. Missing settings stay genuinely absent.
    const deliveries = [
      { event_id: 'evt_success', type: 'checkout.session.async_payment_succeeded' },
      { event_id: 'evt_completed', type: 'checkout.session.completed' },
      { event_id: 'evt_completed', type: 'checkout.session.completed' },
      { event_id: 'evt_failure', type: 'checkout.session.async_payment_failed' },
    ].map(event => {
      const body = { ...event, session_id: session.id };
      const [item] = validate({ first: () => ({ json: { headers: privateHeaders, body } }) });
      assert.deepEqual(item.json, { session_id: session.id });
      return rpc.parameters.query.replace('$1', `'${item.json.session_id}'`);
    });
    const [wake, ...reordered] = deliveries;
    const replayBatch = reordered.join('\n');

    const snapshot = () => run(`SELECT json_build_array(
      (SELECT json_agg(json_build_array(id,ctid) ORDER BY id) FROM wa_checkout_attempts),
      (SELECT count(*) FROM commercial_entitlements), (SELECT count(*) FROM messages))`);
    const evidence = () => run(`SELECT to_jsonb(a)-'due_at' FROM wa_checkout_attempts a WHERE id='${attempt}'`);
    function checkWake() {
      const original = evidence();
      const before = snapshot();
      for (const commercial of [null,'off','invalid','on']) {
        for (const payments of [null,'off','invalid','on']) {
          if (commercial === 'on' && payments === 'on') continue;
          const gates = (commercial ? `SET LOCAL app.dietavity_commercial_episode_enabled='${commercial}';` : '')
            + (payments ? `SET LOCAL app.wa_test_payments='${payments}';` : '');
          assert.equal(run(`BEGIN; ${gates} SET LOCAL ROLE service_role; ${wake} COMMIT;`, null, false), 't');
        }
      }
      const enabled = `BEGIN; SET LOCAL app.dietavity_commercial_episode_enabled='on';
        SET LOCAL app.wa_test_payments='on'; SET LOCAL ROLE service_role;`;
      for (const id of ['cs_test_Unknown', 'cs_live_1', 'cs_test_']) {
        run(enabled + wake.replace(session.id, id) + 'COMMIT;');
      }
      run(enabled + wake + 'ROLLBACK;');
      assert.equal(snapshot(), before, 'disabled or unknown hints must not rewrite even one tuple');
      assert.equal(run(enabled + wake + 'COMMIT;'), 't');
      assert.equal(run(`SELECT due_at<=now() AND lease IS NULL FROM wa_checkout_attempts WHERE id='${attempt}'`),'t');
      assert.equal(evidence(), original, 'wake only controls the next read');
      const due = snapshot();
      assert.notEqual(due, before);
      run(enabled + replayBatch + 'COMMIT;');
      assert.equal(snapshot(), due, 'duplicates must not rewrite a due attempt');
      assert.equal(run(`SELECT count(*) FROM wa_checkout_attempts WHERE session_id='${identity}'`),'1');
      assert.equal(run(`SELECT count(*) FROM commercial_entitlements WHERE session_id='${identity}'`),'0');
      assert.equal(run('SELECT count(*) FROM public.claim_wa_notice()'),'0');
    }
    checkWake();
    if (method === 'oxxo') {
      run(`UPDATE wa_checkout_attempts SET created_at=now()-interval '9 days',tries=500 WHERE id='${attempt}'`);
      const voucher=claim();
      session.payment_intent = {id:'pi_'+index,status:'requires_action',livemode:false,
        metadata:{wa_attempt:attempt},next_action:{type:'oxxo_display_details'}};
      assert.equal(record(voucher,project(session,null,voucher)),'pending');
      // No new exposure when the customer asks again during settlement.
      assert.equal(run(flags + followup('Quiero pagar los 90 días', 29)), 't');
      const unpaid=claim();
      assert.equal(unpaid.operation,'retrieve');
      assert.equal(record(unpaid,project(session,null,unpaid)),'pending');
      assert.equal(run('SELECT count(*) FROM public.claim_wa_notice()'),'0');
      assert.equal(run(`SELECT count(*) FROM commercial_entitlements WHERE session_id='${identity}'`),'0');
      run(`UPDATE wa_checkout_attempts SET due_at=now() WHERE id='${attempt}'`);
    }
    let check = claim();
    if (method==='expired') {
      const intent = 'pi_Expired';
      session.payment_intent = {id:intent,status:'requires_action',livemode:false,currency:'mxn',
        metadata:{wa_attempt:attempt,purchase_type:'wa90'},amount_received:0,
        next_action:{type:'oxxo_display_details'}};
      assert.equal(record(check,project(session,null,check)),'pending');
      run(`UPDATE wa_checkout_attempts SET due_at=now() WHERE id='${attempt}'`);
      check=claim();
      // Replay the matched O3 pair in a synthetic database clock window.
      const failedAt = Number(job.since)+270;
      const pi = { id:intent,livemode:false,amount:49900,currency:'mxn',status:'requires_payment_method',
        amount_received:0,amount_capturable:0,latest_charge:null,next_action:null,
        metadata:{wa_attempt:attempt,purchase_type:'wa90'},
        last_payment_error:{code:'payment_intent_payment_attempt_expired'} };
      session.payment_intent=pi;
      const event = (type,object,i) => ({id:'evt_O3'+i,livemode:false,type,created:failedAt,data:{object}});
      const issued=event('payment_intent.requires_action',{...pi,status:'requires_action',
        next_action:{type:'oxxo_display_details'}},1);
      issued.created-=180;
      const failed=event('payment_intent.payment_failed',pi,2);
      const asyncFailed=event('checkout.session.async_payment_failed',{...session,payment_intent:intent},3);
      const history={object:'list',has_more:false,data:[asyncFailed,failed,issued]};
      const empty={object:'list',has_more:false,data:[]};
      const expired=project(session,null,check,voucherFailure(session,[history],empty));
      assert.equal(expired.oxxo_voucher,true);
      const pending = (patch) => {
        assert.equal(record(check,{...expired,...patch}),'pending');
        run(`UPDATE wa_checkout_attempts SET due_at=now() WHERE id='${attempt}'`);
        check=claim();
        assert.equal(check.operation,'retrieve');
      };
      for (const patch of [
        {failure_session_event:null},{failure_intent_event:null},{oxxo_voucher:false},
        {error_code:'card_declined'},{intent_status:'requires_action'},{intent_status:'processing'},
        {failed_session:'cs_test_other'},{failed_intent:'pi_other'},{intent_live:true},{failure_test:false},
        {complete_history:false},{zero_exposure:false},{received:1},{conflict:true},{intent_currency:'usd'},
      ]) pending(patch);
      record(check,{...expired,intent:'pi_Swapped'},/WA_PAYMENT_INTENT_CHANGED/);
      const earlier = followup('Quiero pagar los 90 días', 38);
      assert.equal(run(flags+earlier),'t');
      check=claim();
      assert.equal(record(check,expired),'oxxo_expired');
      assert.equal(run(`SELECT method='oxxo' AND phase='expired' AND link_request IS NULL
        AND intent_id='${intent}' AND failure_session_event='${asyncFailed.id}' AND failure_intent_event='${failed.id}'
        AND oxxo_closed_at IS NOT NULL AND activated_at IS NULL AND due_at IS NULL AND lease IS NULL
        FROM wa_checkout_attempts WHERE id='${attempt}'`),'t');
      assert.equal(record(check,expired),'stale');
      assert.equal(run('SELECT count(*) FROM claim_wa_checkout()'),'0');
      assert.equal(run('SELECT count(*) FROM claim_wa_notice()'),'0');
      assert.equal(run(`SELECT count(*) FROM commercial_entitlements WHERE session_id='${identity}'`),'0');
      const replay = () => run(flags + replayBatch);
      checkWake();
      assert.equal(run(flags+followup('Quiero pagar los 90 días',39)), 'f');
      assert.equal(record(claim(),expired),'already_expired');
      assert.equal(run(flags+followup('ok',40)),'f');
      const fresh=followup('Quiero pagar los 90 días',41);
      assert.equal(run(flags+fresh),'t');
      assert.equal(run(flags+fresh),'f');
      const next=claim();
      assert.equal(next.operation,'create');
      assert.notEqual(next.attempt,attempt);
      replay();
      const late=claim();
      assert.equal(late.checkout,session.id);
      assert.equal(record(late,{...expired,payment_status:'paid',intent_status:'succeeded',received:49900}),'conflict');
      assert.equal(record(late,expired),'stale');
      assert.equal(run(`SELECT phase FROM wa_checkout_attempts WHERE id='${next.attempt}'`),'review');
      const conflict = snapshot();
      replay();
      assert.equal(snapshot(), conflict, 'conflicting late evidence must remain in review');
      assert.equal(run(flags+followup('Quiero pagar los 90 días',42)),'f');
      assert.equal(run(`SELECT count(*) FROM commercial_entitlements WHERE session_id='${identity}'`),'0');
      assert.equal(run('SELECT count(*) FROM claim_wa_notice()'),'0');
      continue;
    }
    const intent = 'pi_' + index;
    const charge = { id:'ch_'+index, payment_intent:intent, livemode:false, status:'succeeded',
      amount_captured:49900, currency:'mxn', disputed:false, amount_refunded:0, payment_method_details:{type:method} };
    session.payment_status='paid';
    session.payment_intent={id:intent,metadata:{wa_attempt:attempt},amount_received:49900,currency:'mxn',livemode:false,status:'succeeded',latest_charge:charge};
    const events={data:[{type:'payment_intent.succeeded',id:'evt_'+index,livemode:false,created:Number(job.since)+270,
      data:{object:{id:intent,status:'succeeded'}}}]};
    const otherEvents = {data:Array.from({length:100},(_,i)=>({id:'evt_Another'+i,type:'payment_intent.succeeded',
      data:{object:{id:'pi_Other',status:'succeeded'}}})),has_more:true};
    assert.equal(record(check,project(session,otherEvents,check)),'next_page');
    assert.equal(run(`SELECT count(*) FROM commercial_entitlements WHERE session_id='${identity}'`),'0');
    check=claim();
    assert.equal(check.after_event,'evt_Another99');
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
    const leased = snapshot();
    run(flags + replayBatch);
    assert.equal(snapshot(), leased, 'an active lease cannot be preempted');
    assert.equal(record(check,paid),'activated');
    if (method==='oxxo') {
      // O2: asynchronous success arrived one second after the PI succeeded.
      run(flags + replayBatch);
      assert.equal(run('SELECT count(*) FROM public.claim_wa_checkout()'),'0');
    }
    assert.equal(record(check,paid),'stale');
    assert.equal(run(`SELECT count(*) FROM commercial_entitlements g JOIN wa_checkout_attempts a
      ON g.source_reference='wa90:'||a.id WHERE a.id='${attempt}' AND g.starts_at=a.activated_at
      AND g.ends_at-g.starts_at=interval '2160 hours' AND a.stripe_succeeded_at<g.starts_at`),'1');
    if (method==='oxxo') run(`UPDATE messages SET timestamp=now()-interval '25 hours' WHERE session_id='${identity}'`);
    const grant = `SELECT status FROM commercial_entitlements WHERE source_reference='wa90:${attempt}'`;
    assert.equal(run(grant), 'active');
    run(`INSERT INTO commercial_entitlements(session_id,kind,starts_at,ends_at,source_reference)
      VALUES('${identity}','paid_90_day',now()-interval '10 days',now()-interval '1 day','earlier:${attempt}')`);
    const confirmation=run('SELECT outbound FROM public.claim_wa_notice()');
    const settled = snapshot();
    run(flags + replayBatch);
    assert.equal(snapshot(), settled, 'late hints cannot reopen a paid attempt or duplicate a confirmation');
    if (method==='card') {
      assert.ok(confirmation);
      run(`SELECT public.finish_wa_notice('${confirmation}','SM'||repeat('e',32))`);
      run(`SELECT public.owner_wa_refund('${attempt}')`);
      const verify=claim();
      record(verify,paid,/WA_REFUND/);
      charge.amount_refunded=49900;
      charge.refunds={data:[{id:'re_Test',charge:charge.id,amount:49900,currency:'mxn',livemode:false,status:'succeeded'}]};
      const evidence=project(session,null,verify);
      record(verify,{...evidence,refund_amount:24900},/WA_REFUND/);
      assert.equal(run(grant),'active');
      // A write failure after revocation rolls back both changes.
      run(`CREATE FUNCTION public.reject_refund() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        RAISE EXCEPTION 'injected refund failure'; END $$;
        CREATE TRIGGER reject_refund BEFORE UPDATE ON wa_checkout_attempts
        FOR EACH ROW WHEN (NEW.refund_reference IS NOT NULL) EXECUTE FUNCTION reject_refund();`);
      record(verify,evidence,/injected refund failure/);
      assert.equal(run(grant),'active');
      run('DROP TRIGGER reject_refund ON wa_checkout_attempts; DROP FUNCTION public.reject_refund()');
      assert.equal(record(verify,evidence),'refund_verified');
      assert.equal(record(verify,evidence),'stale');
      run(`SELECT public.owner_wa_refund('${attempt}')`);
      assert.equal(run('SELECT count(*) FROM public.claim_wa_checkout()'),'0');
    } else {
      assert.equal(confirmation,'');
      run(`SELECT public.owner_wa_refund('${attempt}')`,/WA_REFUND/);
      const receipt=run('SELECT gen_random_uuid()');
      const settle=`SELECT public.owner_wa_refund('${attempt}','${receipt}')`;
      run(settle);
      run(settle);
      run(`SELECT public.owner_wa_refund('${attempt}',gen_random_uuid())`, /WA_REFUND_CONFLICT/);
    }
    assert.equal(run(grant),'revoked');
    assert.equal(run(`SELECT count(*) FROM commercial_entitlements WHERE source_reference='earlier:${attempt}' AND status='active'`),'1');
    assert.equal(run(`SELECT paid_active FROM read_conversation_commercial_episode('${identity}')`),'f');
    assert.equal(run(`SELECT count(*) FROM commercial_entitlements g JOIN wa_checkout_attempts a ON g.source_reference='wa90:'||a.id
      WHERE a.id='${attempt}' AND g.revoked_at=a.refunded_at`),'1');
    assert.equal(run(`SELECT count(*) FROM messages WHERE idempotency_key='wa90:confirmation:${attempt}' AND delivery_status='${index?'failed':'accepted'}'`),'1');
    assert.equal(run('SELECT count(*) FROM public.claim_wa_notice()'), '0');
    assert.equal(run(`SELECT count(*) FROM wa_checkout_attempts WHERE id='${attempt}' AND refund_reference IS NOT NULL`),'1');

    if (method === 'oxxo') {
      // A fresh order after a verified full refund is a new customer decision.
      const newOrder = followup('Deseo comprar el acceso por 90 días', 30);
      assert.equal(run(flags + newOrder), 't');
      const expiring = claim();
      const staleSession = { ...session, id:'cs_test_expiring', payment_intent:null, status:'open', payment_status:'unpaid',
        metadata:{...session.metadata,wa_attempt:expiring.attempt}, client_reference_id:'wa90:'+expiring.attempt,
        url:'https://checkout.stripe.com/c/pay/cs_test_expiring#test' };
      const commit = (task, data) => run(flags + `SELECT public.record_wa_checkout('${task.attempt}','${task.token}','${JSON.stringify(project(data,null,task))}'::jsonb)`);
      assert.equal(commit(expiring, staleSession),'created');
      const ask=followup('Quiero pagar los 90 días',31);
      assert.equal(run(flags + ask),'t');
      const expired=claim();
      assert.equal(expired.operation,'retrieve');
      staleSession.status='expired';
      assert.equal(commit(expired,staleSession),'replaced');
      assert.equal(commit(expired,staleSession),'stale');
      const replacement=claim();
      assert.notEqual(replacement.attempt,expiring.attempt);
      assert.equal(replacement.operation,'create');
      assert.equal(run(`SELECT count(*) FROM wa_checkout_attempts WHERE session_id='${identity}' AND phase='creating'`),'1');
      assert.equal(run('SELECT count(*) FROM public.claim_wa_notice()'),'0');
      assert.equal(run('SELECT count(*) FROM public.claim_wa_checkout()'),'0');
    }
  }
});
