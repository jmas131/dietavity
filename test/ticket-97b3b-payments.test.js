'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { voucherFailure, project, build, patchSales } = require('../scripts/generate-ticket-97b3b-payments');
const sales = require('../n8n/Dietavity Sales Engine (Ticket 10).json');
const legacyTest = require('../n8n/Dietavity Stripe Checkout Sandbox.json');
const worker = require('../n8n/Dietavity WhatsApp Payments (Ticket 97B.3B).json');
const node = name => worker.nodes.find(n => n.name === name);
const outputs = name => worker.connections[name].main.map(edges => edges.map(e => e.node));
const methods = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed'];

test('inactive generated checkout uses a fixed offer, server price and retry-stable session key', () => {
  assert.deepEqual(patchSales(structuredClone(sales)), sales);
  assert.deepEqual(build(sales), worker);
  assert.equal(worker.active, false);
  const create = node('Create Checkout');
  assert.equal(create.type, 'n8n-nodes-base.httpRequest');
  assert.equal(create.parameters.contentType, 'form-urlencoded');
  const body = Object.fromEntries(create.parameters.bodyParameters.parameters.map(p => [p.name,p.value]));
  assert.equal(body.mode, 'payment');
  assert.equal(body['expand[0]'], 'line_items');
  assert.equal(body['line_items[0][price]'], '={{ $json.price }}');
  assert.equal(body['line_items[0][quantity]'], '1');
  assert.deepEqual([body['payment_method_types[0]'],body['payment_method_types[1]']], ['card','oxxo']);
  assert.equal(body['metadata[purchase_type]'], 'wa90');
  assert.equal(body['payment_intent_data[metadata][wa_attempt]'], body['metadata[wa_attempt]']);
  assert.equal(create.parameters.headerParameters.parameters[0].name, 'Idempotency-Key');
  assert.equal(create.parameters.headerParameters.parameters[0].value, '=wa90:create:{{ $json.attempt }}');
  assert.doesNotMatch(JSON.stringify(body), /whatsapp|phone|session_id|email|subscription|user_id/i);
  for (const n of worker.nodes.filter(n => n.type.endsWith('httpRequest'))) {
    assert.match(n.parameters.url, /^=?https:\/\/api\.stripe\.com\/v1\//);
    assert.match(n.credentials.stripeApi.name,/sandbox/i);
    assert.equal(n.retryOnFail,false);
  }
  const access = sales.nodes.find(n => n.name === 'Read V4 Commercial Episode Access');
  assert.match(access.parameters.query,/WHERE NOT public.reserve_wa_checkout/);
  assert.match(access.parameters.options.queryReplacement,/\.json\.id, \$execution.id/);
});

test('only authenticated and validated hints can wake polling, including async failures', () => {
  const [hook, code, sql] = worker.nodes;
  assert.equal(worker.nodes.some(n => n.type.endsWith('.stripeTrigger')),false);
  assert.equal(hook.type,'n8n-nodes-base.webhook');
  assert.equal(hook.parameters.authentication,'headerAuth');
  assert.equal(hook.parameters.responseMode,'lastNode');
  assert.deepEqual(outputs(hook.name), [[code.name]]);
  assert.deepEqual(outputs(code.name), [['Wake Matching Session']]);
  assert.equal(worker.connections['Wake Matching Session'],undefined);
  assert.equal(sql.type,'n8n-nodes-base.postgres');
  assert.equal(sql.parameters.query,'SELECT true AS accepted FROM public.wake_wa_checkout($1::text);');
  assert.equal(sql.parameters.options.queryReplacement,'={{ [ $json.session_id ] }}');
  const run = new Function('$input', code.parameters.jsCode);
  const invoke = body => run({first:()=>({json:{headers:{'content-type':'application/json',
    'x-wa97-token':'a'.repeat(64)},body}})});
  const hint = { event_id: 'evt_123', session_id: 'cs_test_123' };
  for (const type of methods) {
    assert.deepEqual(invoke({ ...hint, type }),[{ json: { session_id: hint.session_id } }]);
  }
  for (const patch of [{type:'*'}, {session_id:'cs_live_X'}, {session_id:'cs_test_x,1'},
    {event_id:'unknown'}, {payment_status:'paid'}, {data:{object:{id:hint.session_id}}}]) {
    assert.throws(() => invoke({ ...hint, type: methods[0], ...patch }), /Invalid private hint/);
  }
  assert.deepEqual(outputs('Reconcile Payments'), [['Claim Attempt']]);
  assert.deepEqual(outputs('Claim Attempt'), [['Needs Session']]);
  assert.deepEqual(outputs('Needs Session'), [['Create Checkout'],['Read Checkout']]);
  assert.match(node('Read Checkout').parameters.url,/expand\[\]=line_items.*payment_intent.latest_charge.refunds/);
  assert.match(node('Read Success Events').parameters.url,/payment_intent.succeeded/);
  assert.deepEqual(outputs('Claim Notice'), [['Send Notice']]);
  assert.deepEqual(outputs('Send Notice'), [['Record Notice']]);
  assert.equal(node('Send Notice').retryOnFail,false);
  assert.equal(worker.settings.saveDataSuccessExecution, 'none');
  assert.equal(worker.settings.saveDataErrorExecution, 'none');
});

test('legacy production and sandbox normalization stop each independent product marker', () => {
  for (const workflow of [sales,legacyTest]) {
    const code = workflow.nodes.find(n => n.name.endsWith('Normalize Stripe Checkout Event')).parameters.jsCode;
    const normalize = session => new Function('$input',code)({first:()=>({json:{type:methods[0],data:{object:session}}})});
    for (const marker of [{metadata:{purchase_type:'wa90'}},{metadata:{wa_attempt:'opaque'}},{client_reference_id:'wa90:opaque'}]) {
      assert.deepEqual(normalize(marker), []);
    }
    assert.equal(normalize({mode:'subscription',metadata:{}})[0].json.mode,'subscription');
    assert.equal(normalize({mode:'payment',metadata:{purchase_type:'28_day_program'}})[0].json.purchase_type,'28_day_program');
  }
});

test('embedded evidence projection matches source and ignores wrong intents and personal details', () => {
  const job = { attempt:'reserved',token:'lease',operation:'retrieve' };
  const session = { payment_intent:{id:'pi_Test', latest_charge:{billing_details:{email:'private'},payment_method_details:{type:'card',card:{last4:'1234'}}}},
    customer_details:{name:'private'},url:'private',metadata:{wa_attempt:'reserved'} };
  const event = id => ({type:'payment_intent.succeeded',id:'evt_'+id,created:123,data:{object:{id,status:'succeeded'}}});
  const events = {data:[event('pi_Another'),event('pi_Test')]};
  const result = new Function('$input','$',node('Project Payment').parameters.jsCode)(
    {first:()=>({json:events})},name=>({item:{json:name==='Read Checkout'?session:job}}));
  assert.deepEqual(result[0].json,project(session,events,job));
  assert.equal(result[0].json.event,'evt_pi_Test');
  assert.doesNotMatch(JSON.stringify(result),/private|last4|1234/);
  assert.equal(project(session,{data:[]},job).succeeded,undefined);
});

test('payment reconciliation follows a saved cursor and selects the matching later success', () => {
  const url=node('Read Success Events').parameters.url;
  assert.match(url,/starting_after=/);
  assert.match(url,/after_event/);
  const session={ payment_intent:{ id:'pi_Delayed' } };
  const page={has_more:true,data:Array.from({length:100},(_,idx)=>({
    id:'evt_'+idx,type:'payment_intent.succeeded',data:{object:{id:'pi_Another',status:'succeeded'}},
  }))};
  const first=project(session,page,{});
  assert.equal(first.next_event,'evt_99');
  assert.equal(first.event,undefined);
  const match={...page.data[0],id:'evt_Target',created:12345,data:{object:{id:'pi_Delayed',status:'succeeded'}}};
  const second=project(session,{data:[match],has_more:false},{after_event:first.next_event});
  assert.equal(second.next_event,undefined);
  assert.equal(second.event,'evt_Target');
  assert.equal(second.succeeded,12345);
});

test('link delivery requires a complete one-time test catalog projection on creation and recovery', () => {
  const price={currency:'mxn',type:'one_time',livemode:false,unit_amount:49900,product:'prod_Test',id:'price_Test'};
  const item={price,quantity:1,amount_total:49900,currency:'mxn'};
  const session={line_items:{data:[item],has_more:false},url:'https://checkout.stripe.com/c/pay/cs_test_Test',status:'open'};
  for (const operation of ['create','retrieve']) {
    const evidence=project(session,null,{operation});
    assert.equal(evidence.url,session.url);
    assert.equal(evidence.single_item,true);
    for (const bad of [{currency:'usd'},{livemode:true},{unit_amount:24900},{type:'recurring'}]) {
      const line={...item,price:{...price,...bad}};
      assert.equal(project({...session,line_items:{has_more:false,data:[line]}},null,{operation}).single_item,false);
    }
    assert.equal(project({...session,status:'expired'},null,{operation}).url,undefined);
  }
});

test('snapshot includes identical backend-only migration', () => {
  const sql = fs.readFileSync('database/migrations/20261224_ticket_97b3b_payments.sql','utf8');
  const review = fs.readFileSync('database/migrations/20261225_ticket_97b3b_review.sql','utf8');
  const correction = fs.readFileSync('database/migrations/20261226_ticket_97b3c_oxxo_terminal_failure.sql','utf8');
  assert.doesNotMatch(correction,/public\.(purchases|programs|subscriptions|sales_funnel_events)\b/);
  const schema = fs.readFileSync('database/schema.sql','utf8');
  const wake = fs.readFileSync('database/migrations/20261227_ticket_97b3c_atomic_wake.sql','utf8');
  assert.ok(schema.includes(correction));
  assert.equal(schema.split(wake).length,2);
  assert.ok(schema.lastIndexOf(wake) > schema.lastIndexOf(correction));
  assert.doesNotMatch(wake, /(?:GRANT|REVOKE|ALTER ROLE|SET app\.)/i);
  assert.ok(schema.includes(sql) && schema.includes(review));
  assert.doesNotMatch(review,/public\.(purchases|programs|subscriptions|sales_funnel_events)\b/);
  assert.doesNotMatch(sql,/public\.(purchases|programs|subscriptions|sales_funnel_events)\b/);
});

test('O3 authenticated reads require one coherent OXXO history and no charge exposure', () => {
  assert.deepEqual(outputs('Needs Success Time'), [['Read Success Events'],['Check Voucher Failure']]);
  assert.deepEqual(outputs('Check Voucher Failure'), [['Read Intent Charges'],['Project Session']]);
  assert.deepEqual(outputs('Read Intent Charges'), [['Read Voucher History']]);
  assert.deepEqual(outputs('Read Voucher History'), [['Project Voucher Failure']]);
  assert.deepEqual(outputs('Project Voucher Failure'), [['Commit Stripe Evidence']]);
  assert.match(node('Read Intent Charges').parameters.url,/charges.*payment_intent=/);
  const read=node('Read Voucher History').parameters;
  assert.match(read.url,/checkout.session.async_payment_failed/);
  assert.match(read.url,/payment_intent.payment_failed/);
  assert.match(read.options.pagination.pagination.nextURL,/starting_after=/);
  const attempt='synthetic';
  const failedAt=Date.parse('2026-12-26T17:09:12Z')/1000;
  const pi={id:'pi_O3',livemode:false,currency:'mxn',amount:49900,amount_received:0,amount_capturable:0,
    metadata:{wa_attempt:attempt,purchase_type:'wa90'},latest_charge:null,next_action:null,
    status:'requires_payment_method',last_payment_error:{code:'payment_intent_payment_attempt_expired'}};
  const session={id:'cs_test_O3',livemode:false,status:'complete',payment_status:'unpaid',
    metadata:pi.metadata,payment_intent:pi};
  const event=(type,object,id)=>({type,id:'evt_'+id,created:failedAt,livemode:false,data:{object}});
  const failed=event('payment_intent.payment_failed',pi,'Failed');
  const expired=event('checkout.session.async_payment_failed',{...session,payment_intent:pi.id},'Expired');
  const issued=event('payment_intent.requires_action',{...pi,status:'requires_action',
    next_action:{type:'oxxo_display_details'}},'Issued');
  issued.created-=180;
  const first={object:'list',has_more:true,data:[expired,failed]};
  const last={object:'list',has_more:false,data:[issued]};
  const charges={object:'list',data:[],has_more:false};
  const check=(data,changes={},list=charges)=>voucherFailure({...session,payment_intent:{...pi,...changes}},
    [{...last,data}],list);
  const evidence=voucherFailure(session,[first,last],charges);
  assert.equal(evidence.zero_exposure,true);
  assert.equal(evidence.complete_history,true);
  assert.equal(evidence.oxxo_voucher,true);
  assert.equal(evidence.failure_test,true);
  assert.equal(evidence.conflict,false);
  assert.equal(evidence.intent_failed_at,evidence.session_failed_at);
  assert.equal(voucherFailure(session,[first],charges).complete_history,false);
  for (const pair of [[issued,failed],[issued,expired],[issued,failed,{...expired,livemode:true}],
    [issued,failed,{...expired,data:{object:{...expired.data.object,payment_intent:'pi_other'}}}],
    [issued,expired,{...failed,data:{object:{...pi,id:'pi_other'}}}],[issued,failed,{...expired,data:{object:{...expired.data.object,id:'cs_test_other'}}}]]) {
    assert.equal(check(pair).failure_test,false);
  }
  assert.equal(check([failed,expired]).oxxo_voucher,false);
  for (const patch of [{next_action:{type:'oxxo_display_details'}},{amount_capturable:1},{amount_received:1},
    {latest_charge:'ch_Unresolved'},{next_action:undefined},{amount_received:undefined}]) {
    assert.equal(check([],patch).zero_exposure,false);
  }
  for (const chargeList of [undefined,{...charges,has_more:true},{...charges,data:[{amount_captured:0}]},
    {...charges,data:[{amount_captured:49900}]}]) {
    assert.equal(voucherFailure(session,[last],chargeList).zero_exposure,false);
  }
  const processing=event('payment_intent.processing',pi,'Processing');
  processing.created-=1;
  assert.equal(check([expired,processing,failed,issued]).conflict,false);
  for (const success of [event('payment_intent.succeeded',pi,'Paid'),
    event('checkout.session.async_payment_succeeded',session,'Success')]) {
    assert.equal(check([issued,failed,expired,success]).conflict,true);
  }
  assert.equal(check([issued,expired,failed,{...processing,created:failedAt+1}]).conflict,true);
  assert.equal(check([issued,expired,{...failed,data:{object:{...pi,amount_received:1}}}]).failure_test,false);
  assert.equal(check([issued,expired,{...failed,data:{object:{...pi,metadata:{wa_attempt:'different'}}}}]).failure_test,false);
  const run=new Function('$input','$',node('Project Voucher Failure').parameters.jsCode);
  const result=run({all:()=>[first,last].map(json=>({json}))}, name=>({first:()=>({json:{
    'Read Checkout':session,'Read Intent Charges':charges,'Claim Attempt':{attempt}
  }[name]})}));
  assert.deepEqual(result[0].json,project(session,null,{attempt},evidence));
  assert.doesNotMatch(JSON.stringify(result),/barcode|billing_details|last_payment_error|oxxo_display_details/);
});
