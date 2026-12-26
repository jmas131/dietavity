'use strict';

const fs = require('node:fs');
const path = require('node:path');
const base = path.join(__dirname, '../n8n');
const sales = 'Dietavity Sales Engine (Ticket 10)';
const worker = 'Dietavity WhatsApp Payments (Ticket 97B.3B)';
const read = name => JSON.parse(fs.readFileSync(path.join(base, name + '.json'), 'utf8'));
const write = (name, value) => fs.writeFileSync(path.join(base, name + '.json'), value);

function isolateLegacy(w) {
  const normalize = w.nodes.find(n => n.name.endsWith('Normalize Stripe Checkout Event')).parameters;
  const guard = `// WA90 has a dedicated verifier. Never fall through to legacy sales or rejection logs.
if (metadata.purchase_type === 'wa90' || metadata.wa_attempt || String(session.client_reference_id || '').startsWith('wa90:')) return [];
`;
  if (!normalize.jsCode.includes(guard)) {
    normalize.jsCode = normalize.jsCode.replace('const metadata = session.metadata || {};', '$&\n' + guard);
    if (!normalize.jsCode.includes(guard)) throw Error('Legacy normalization changed');
  }
  return w;
}

function patchSales(w) {
  isolateLegacy(w);
  const access = w.nodes.find(n => n.name === 'Read V4 Commercial Episode Access').parameters;
  if (!access.query.includes('reserve_wa_checkout')) {
    // No item continues to model generation for a durably queued payment turn.
    access.query = access.query.replace(/;$/, ' WHERE NOT public.reserve_wa_checkout($3::uuid,$1::text,$4::text);');
    access.options.queryReplacement = access.options.queryReplacement.replace(' || null ]', " || null, $('Claim Next Session Inbound').item.json.id, $execution.id ]");
    if (!access.query.includes('reserve_wa_checkout') || !access.options.queryReplacement.includes('$execution.id')) throw Error('V4 access changed');
  }
  return w;
}

// Payment evidence comes from authenticated Stripe API reads.
// Never forward customer details or the full provider object.
// A voucher may fail before the first poll. Establish its original method
// from Stripe history even if next_action has already disappeared.
function voucherFailure(session, pages, charges) {
  const pi = session.payment_intent;
  const attempt = session.metadata?.wa_attempt;
  const history = pages.flatMap(page => page.data);
  const match = (event, id) => event.livemode === false && event.data.object.livemode === false
    && event.data.object.id === id && event.data.object.metadata?.wa_attempt === attempt;
  const relevant = history.filter(event => [session.id, pi.id].includes(event.data?.object?.id));
  const issued = relevant.find(event => event.type === 'payment_intent.requires_action'
    && match(event, pi.id) && event.data.object.status === 'requires_action'
    && event.data.object.next_action?.type === 'oxxo_display_details');
  const failed = relevant.find(event => event.type === 'payment_intent.payment_failed'
    && match(event, pi.id) && event.data.object.status === 'requires_payment_method'
    && event.data.object.amount_received === 0
    && event.data.object.last_payment_error?.code === 'payment_intent_payment_attempt_expired');
  const expired = relevant.find(event => event.type === 'checkout.session.async_payment_failed'
    && match(event, session.id) && event.data.object.payment_intent === pi.id
    && event.data.object.status === 'complete' && event.data.object.payment_status === 'unpaid');
  // O3 included processing before both failures. Later processing or any
  // success invalidates the negative proof, regardless of delivery order.
  const conflict = relevant.some(event => ['payment_intent.succeeded', 'payment_intent.processing',
    'payment_intent.amount_capturable_updated', 'checkout.session.async_payment_succeeded'].includes(event.type)
    && (event.type !== 'payment_intent.processing' || event.created > failed?.created));
  return {
    oxxo_voucher: !!issued && Number.isSafeInteger(issued.created)
      && issued.created <= failed?.created && issued.created <= expired?.created,
    failure_test: !!failed && !!expired && failed.livemode === false && expired.livemode === false,
    failure_session_event: expired?.id, failed_session: expired?.data.object.id, session_failed_at: expired?.created,
    failure_intent_event: failed?.id, failed_intent: failed?.data.object.id, intent_failed_at: failed?.created,
    complete_history: pages.length > 0 && pages.at(-1).has_more === false && pages.every((page, i) =>
      page.object === 'list' && page.has_more === (i < pages.length - 1)),
    conflict,
    zero_exposure: pi.next_action === null && pi.amount === 49900 && pi.amount_received === 0
      && pi.amount_capturable === 0 && pi.latest_charge === null && pi.metadata?.purchase_type === 'wa90'
      && charges?.object === 'list' && charges.has_more === false && charges.data?.length === 0,
  };
}

function project(session, events, job, failure) {
  const pi = session.payment_intent || {};
  const charge = pi.latest_charge || {};
  const lines = session.line_items;
  const item = lines?.data?.[0];
  const success = events?.data?.find(event => event.type === 'payment_intent.succeeded'
    && event.data?.object?.id === pi.id && event.data.object.status === 'succeeded');
  const last = events?.data?.at(-1);
  const refund = charge.refunds?.data?.find(r => r.status === 'succeeded' && r.charge === charge.id);
  return {
    ...failure,
    error_code: pi.last_payment_error?.code,
    voucher_present: pi.status === 'requires_action' && pi.next_action?.type === 'oxxo_display_details',
    attempt_id: job.attempt, token: job.token,
    id: session.id, reference: session.client_reference_id, livemode: session.livemode,
    mode: session.mode, status: session.status, payment_status: session.payment_status,
    amount: session.amount_total, currency: session.currency, attempt: session.metadata?.wa_attempt,
    product: session.metadata?.purchase_type, url: session.status === 'open' ? session.url : undefined,
    expires: session.expires_at, no_intent: session.payment_intent === null,
    next_event: !success && events?.has_more === true ? last?.id : undefined,
    end_of_events: events?.has_more === false,
    price: item?.price?.id, stripe_product: item?.price?.product, quantity: item?.quantity,
    single_item: lines?.has_more === false && lines.data?.length === 1 && item?.amount_total === 49900
      && item?.currency === 'mxn' && item?.price?.currency === 'mxn' && item.price.livemode === false && item.price.type === 'one_time' && item.price.unit_amount === 49900,
    intent: pi.id, intent_attempt: pi.metadata?.wa_attempt, intent_status: pi.status,
    received: pi.amount_received, intent_currency: pi.currency, intent_live: pi.livemode,
    charge: charge.id, charge_intent: charge.payment_intent, charge_live: charge.livemode,
    charge_status: charge.status, captured: charge.amount_captured, charge_currency: charge.currency,
    disputed: charge.disputed, amount_refunded: charge.amount_refunded, method: charge.payment_method_details?.type,
    event: success?.id, event_intent: success?.data.object.id, event_live: success?.livemode, succeeded: success?.created,
    refund: refund?.id, refund_status: refund?.status, refund_charge: refund?.charge,
    refund_currency: refund?.currency, refund_amount: refund?.amount, refund_live: refund?.livemode,
  };
}

function build(w) {
  const get = name => w.nodes.find(n => n.name === name);
  const nodes = [];
  const connections = {};
  function add(name, type, typeVersion, parameters, x, y, extra = {}) {
    nodes.push({ name, id: 'wa90-' + name.toLowerCase().replaceAll(' ', '-'), type: 'n8n-nodes-base.' + type,
      typeVersion, parameters, position: [x, y], ...extra });
  }
  function connect(from, ...targets) {
    connections[from] = { main: targets.map(node => [{ node, type: 'main', index: 0 }]) };
  }
  function sql(name, query, queryReplacement, x, y) {
    add(name, 'postgres', 2.6, { operation: 'executeQuery', query, options: queryReplacement ? { queryReplacement } : {} },
      x, y, { credentials: { postgres: { name: 'Postgres Payments Sandbox' } } });
  }
  function branch(name, condition, x, y) {
    add(name, 'if', 2.2, { conditions: { options: { caseSensitive: true, typeValidation: 'strict', version: 2 },
      conditions: [{ leftValue: condition, operator: { type: 'boolean', operation: 'true', singleValue: true }, rightValue: true }],
      combinator: 'and' }, options: {} }, x, y);
  }
  const stripe = { stripeApi: { name: 'Stripe Account Sandbox' } };
  function http(name, endpoint, x, y, params = {}) {
    add(name, 'httpRequest', 4.3, {
      url: (endpoint.includes('{{') ? '=' : '') + 'https://api.stripe.com/v1/' + endpoint,
      authentication: 'predefinedCredentialType', nodeCredentialType: 'stripeApi',
      options: { timeout: 20000 }, ...params,
    }, x, y, { credentials: stripe, retryOnFail: false });
  }
  const trigger = get('Webhook Stripe Checkout');
  add('Stripe Sandbox Wake', 'stripeTrigger', trigger.typeVersion, {
    ...trigger.parameters, events: ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed'],
  }, 0, -300, { credentials: stripe, webhookId: '60752b3a-09ab-4793-9184-8aa9233bec65' });
  sql('Wake Matching Session', 'SELECT public.wake_wa_checkout($1::text);',
    "={{ [ $json.data?.object?.id || null ] }}", 240, -300);
  connect('Stripe Sandbox Wake', 'Wake Matching Session');

  add('Reconcile Payments', 'scheduleTrigger', 1.2, { rule: { interval: [{ field: 'minutes', minutesInterval: 1 }] } }, 0, 0);
  sql('Claim Attempt', 'SELECT * FROM public.claim_wa_checkout();', null, 240, 0);
  branch('Needs Session', "={{ $json.operation === 'create' }}", 480, 0);
  connect('Reconcile Payments', 'Claim Attempt');
  connect('Claim Attempt', 'Needs Session');
  connect('Needs Session', 'Create Checkout', 'Read Checkout');
  const fields = {
    'expand[0]': 'line_items', mode: 'payment', success_url: '={{ $json.destination }}', client_reference_id: '=wa90:{{ $json.attempt }}',
    'payment_method_types[0]': 'card', 'payment_method_types[1]': 'oxxo',
    'line_items[0][price]': '={{ $json.price }}', 'line_items[0][quantity]': '1',
    'metadata[purchase_type]': 'wa90', 'metadata[wa_attempt]': '={{ $json.attempt }}',
    'payment_intent_data[metadata][wa_attempt]': '={{ $json.attempt }}',
    'payment_intent_data[metadata][purchase_type]': 'wa90',
  };
  http('Create Checkout', 'checkout/sessions', 720, -100, {
    method: 'POST', sendHeaders: true, headerParameters: { parameters: [
      { name: 'Idempotency-Key', value: '=wa90:create:{{ $json.attempt }}' },
    ] }, sendBody: true, contentType: 'form-urlencoded',
    bodyParameters: { parameters: Object.entries(fields).map(([name, value]) => ({ name, value })) },
  });
  http('Read Checkout', 'checkout/sessions/{{ encodeURIComponent($json.checkout) }}?expand[]=line_items&expand[]=payment_intent.latest_charge.refunds', 720, 130);
  branch('Needs Success Time', "={{ $json.payment_status === 'paid' && $json.payment_intent?.latest_charge?.amount_refunded === 0 }}", 960, 130);
  http('Read Success Events', "events?type=payment_intent.succeeded&limit=100&created[gte]={{ $('Claim Attempt').item.json.since }}{{ $('Claim Attempt').item.json.after_event ? '&starting_after=' + encodeURIComponent($('Claim Attempt').item.json.after_event) : '' }}", 1200, 40);
  connect('Read Checkout', 'Needs Success Time');
  connect('Needs Success Time', 'Read Success Events', 'Check Voucher Failure');
  branch('Check Voucher Failure', "={{ $json.status === 'complete' && $json.payment_status === 'unpaid' && $json.payment_intent?.status === 'requires_payment_method' && $json.payment_intent.last_payment_error?.code === 'payment_intent_payment_attempt_expired' }}", 1200, 300);
  connect('Check Voucher Failure', 'Read Intent Charges', 'Project Session');
  http('Read Intent Charges', 'charges?limit=100&payment_intent={{ encodeURIComponent($json.payment_intent.id) }}', 1440, 320);
  connect('Read Intent Charges', 'Read Voucher History');
  const types = ['payment_intent.requires_action', 'payment_intent.payment_failed', 'payment_intent.processing',
    'payment_intent.succeeded', 'payment_intent.amount_capturable_updated',
    'checkout.session.async_payment_failed', 'checkout.session.async_payment_succeeded'];
  const history = 'events?limit=100&' + types.map((type, index) => 'types[' + index + ']=' + type).join('&')
    + "&created[gte]={{ $('Claim Attempt').item.json.since }}";
  http('Read Voucher History', history, 1680, 320, {
    options: { timeout: 20000, pagination: { pagination: {
      paginationMode: 'responseContainsNextURL',
      nextURL: '=https://api.stripe.com/v1/' + history + '&starting_after={{ encodeURIComponent($response.body.data.at(-1)?.id || "") }}',
      paginationCompleteWhen: 'other', completeExpression: '={{ $response.body.has_more !== true }}',
      limitPagesFetched: true, maxRequests: 10, requestInterval: 250,
    } } },
  });
  connect('Read Voucher History', 'Project Voucher Failure');
  const failureCode = [
    'const project = ' + project.toString() + ';',
    'const voucherFailure = ' + voucherFailure.toString() + ';',
    "const job = $('Claim Attempt').first().json;",
    "const session = $('Read Checkout').first().json;",
    "const evidence = voucherFailure(session, $input.all().map(item => item.json), $('Read Intent Charges').first().json);",
    'return [{json: project(session, null, job, evidence)}];',
  ].join('\n');
  add('Project Voucher Failure', 'code', 2, { jsCode: failureCode }, 1920, 320);
  connect('Project Voucher Failure', 'Commit Stripe Evidence');
  connect('Read Success Events', 'Project Payment');
  connect('Create Checkout', 'Project Session');
  const source = 'const project = ' + project.toString() + ";\nconst job = $('Claim Attempt').item.json;\n";
  add('Project Session', 'code', 2, { jsCode: source + 'return [{json: project($input.first().json, null, job)}];' }, 1450, -100);
  add('Project Payment', 'code', 2, { jsCode: source + "return [{json: project($('Read Checkout').item.json, $input.first().json, job)}];" }, 1450, 120);
  for (const name of ['Project Session', 'Project Payment']) connect(name, 'Commit Stripe Evidence');
  sql('Commit Stripe Evidence',
    "SELECT public.record_wa_checkout(($1::jsonb->>'attempt_id')::uuid, ($1::jsonb->>'token')::uuid, $1::jsonb) AS result;",
    '={{ [ JSON.stringify($json) ] }}', 1680, 0);

  add('Recover Notices', 'scheduleTrigger', 1.2, { rule: { interval: [{ field: 'minutes', minutesInterval: 1 }] } }, 0, 440);
  sql('Claim Notice', 'SELECT * FROM public.claim_wa_notice();', null, 240, 440);
  const send = get('Send Commercial Offer');
  add('Send Notice', 'twilio', send.typeVersion, { ...send.parameters, from: '={{ $env.WA_TEST_TWILIO_FROM }}' }, 480, 440, { credentials: { twilioApi: { name: 'Twilio WhatsApp Sandbox' } }, retryOnFail: false });
  sql('Record Notice', 'SELECT public.finish_wa_notice($1::uuid,$2::text);',
    "={{ [ $('Claim Notice').item.json.outbound, $json.sid || null ] }}", 720, 440);
  connect('Recover Notices', 'Claim Notice');
  connect('Claim Notice', 'Send Notice');
  connect('Send Notice', 'Record Notice');
  return { name: worker, nodes, connections, active: false, pinData: {}, settings: {
    executionOrder: 'v1', errorWorkflow: w.settings.errorWorkflow, saveDataErrorExecution: 'none',
    saveDataSuccessExecution: 'none', saveExecutionProgress: false, saveManualExecutions: false,
  } };
}

// Patch only owned parameters. The reviewed legacy sandbox has its own layout.
function updateArtifact(name, patch) {
  const w = patch(read(name));
  const file = path.join(base, name + '.json');
  const original = JSON.parse(fs.readFileSync(file, 'utf8'));
  let raw = fs.readFileSync(file, 'utf8');
  for (const n of w.nodes) {
    const before = original.nodes.find(v => v.name === n.name);
    for (const [oldValue, newValue] of [[before.parameters.jsCode, n.parameters.jsCode], [before.parameters.query, n.parameters.query],
      [before.parameters.options?.queryReplacement, n.parameters.options?.queryReplacement]]) {
      if (oldValue !== newValue) raw = raw.replace(JSON.stringify(oldValue), () => JSON.stringify(newValue));
    }
  }
  if (JSON.stringify(JSON.parse(raw)) !== JSON.stringify(w)) throw Error('Sales workflow patch mismatch');
  write(name, raw);
  return w;
}

if (require.main === module) {
  const w = updateArtifact(sales, patchSales);
  updateArtifact('Dietavity Stripe Checkout Sandbox', isolateLegacy);
  write(worker, JSON.stringify(build(w), null, 2) + '\n');
}
module.exports = { voucherFailure, project, build, patchSales };