# Ticket 97B.3C · Stripe and WhatsApp sandbox qualification

**Stage B closed · Stage C review HOLD · PR #32 · original application checkpoint `1c80b11e09f3b448085445f219137f5c26db0389`**

## Stage B evidence

**Ticket 97B.3B, PR #32 at `a62e4b7`.** The operator approved Stage B.3 and confirmed cleanup. Both `app.dietavity_commercial_episode_enabled` and `app.wa_test_payments` remain OFF. Preserve the completed transport evidence. Skip the historical setup, delivery, retry and teardown procedures below.

- **B.2 PASS.** R4 on the offline amd64 VPS recorded six private handoff attempts, five accepted and one receiver-down response. The operator confirmed removal of the temporary runtime and socket. [Filtered R4 transcript](https://github.com/jmas131/dietavity/pull/32#issuecomment-8240685070)
- **B.3 PASS.** On 2026-12-31 the same sandbox `checkout.session.async_payment_failed` event returned 503 at 17:13:42.304 and 17:13:58.765 UTC. Stripe automatically redelivered at 18:13:14.587 UTC, 59m 32.283s after the first failure. Three private attempts yielded one acceptance. Workbench confirmed the scheduled retry. The operator used no manual resend. Both original success paths returned 200 after restart with the same signing binding. [Filtered B.3 transcript](https://github.com/jmas131/dietavity/pull/32#issuecomment-8262516956)
- **B.3 cleanup PASS.** The operator confirmed byte-for-byte restoration of the original Nginx configuration, HTTP 200 from both production websites and HTTP 404 from the temporary route. The disposable container, socket and signing binding were removed. The temporary Stripe sandbox webhook was disabled.

The receiver was disconnected from the payment ledger. SQL wake, payment processing, access and delivery remain unqualified. [Stage C review scope](#stage-c-review-scope) requires separate execution approval.

## Historical A checkpoints

**Preserve the existing run** `/private/tmp/wa97c.z592njb1`. The operator qualified database preparation on PR #32 at `658b17e` with the approved Supabase PostgreSQL 17 Docker image. All three payment migrations matched the pinned application snapshot. Operator checks passed for SCRAM, logical isolation and the absence of host publications. The atomic restore committed after the ownership, grants, RLS and gate assertions passed. The operator supplied this independent read-only verification row.

```text
wa97c_sandbox|supabase_admin|wa97c|f|off|off|0|0|0|t|t|t|t
```

The commercial policy evaluated to false, both settings were off, and the snapshot held zero checkout attempts, messages and entitlements. All four contract checks returned true. At `658b17e` the final client command sent literal backslash-n characters after commit. The independent observation closes the database checkpoint. The corrected automated verification has offline regression coverage and awaits independent review. Preserve the original log and run IDs. Skip fresh allocation, restore, migration replay, disposal and retry for this run. Leave its database, volume, container, bridge, credentials and private directory intact.

### A3.2 operator PASS

**A1, A2 and A3.2 are operator-verified PASS.** Preserve the original A1 database and the running, disconnected A2 editor, its volume and three unpublished workflows. No repeat qualification, retirement, activation or network change is needed. The operator may review [A2 evidence](#a2--offline-n8n-runtime-qualification) and the [A3.0 design](#a30--stripe-ingress-decision--approved-design-record). The [A3.2 Mac procedure](TICKET-97B3C-A32-LOCAL-TRANSPORT.md) passed at `8eba58a` with temporary OpenSSL 3.6.3 PATH selection and five handoff attempts.

| Checkpoint | Operator preparation and acceptance criteria | Hold condition |
|---|---|---|
| [A2 offline](#a2--offline-n8n-runtime-qualification) | Operator PASS at `eb21ea8`. Keep private storage, network none and zero bindings. | Preserve the successful runtime. |
| A3.0 design | Independent review PASS. Node owns signature verification. | A3.1 offline implementation only. |
| A3.1 | Independent review PASS at `ef3df57`. | Preserve both baselines and both gates OFF. |
| [A3.2 local transport](TICKET-97B3C-A32-LOCAL-TRANSPORT.md) | Operator PASS at `8eba58a`. All transport checks, five handoff attempts. | Preserve evidence. Keep A1 and A2 isolated. |
| [Worker](#private-worker-and-connected-sandbox-plan) | Independent review of guarded wake. | HOLD before connecting the worker. |
| B and C | Transport closed. Integrated payments await independent review. | Both gates OFF. |

**Launch remains blocked pending O4.** The operator observed terminal voucher expiry with a complete, unpaid Checkout Session. The draft now checks authenticated evidence for that state. A provider-only observation cannot establish that the application releases the correct reservation or handles late settlement. Require independent review and [O4](#o4--required-repurchase-proof) in the isolated integrated sandbox.

The provider-only O2 and O3 observations are recorded below. Validate their evidence against the candidate API version before any separately authorized integrated test. Keep enforcement off throughout preparation.

This is a plan for a named sandbox operator and an independent observer. Preparation keeps both gates off and every import unpublished. The operator completed A3.2 using a temporary loopback registration in a separate disconnected runtime. The boxes below describe a **later, separately authorized** operator exercise. This document grants no permission to create resources, register endpoints, send messages, enable enforcement, merge or deploy. Record `BLOCKED` for any missing prerequisite. No production action belongs in this exercise. Stage A stays local. O1–O3 below form a standalone, separately approved provider-only path that bypasses no application checks because it never calls the application. No commercial activation is needed to study the provider states.

| Stage | Entry condition | Exit evidence |
|---|---|---|
| A1 · Database | Isolated local project, pinned source, synthetic data | Operator PASS, commercial and test-payment gates off |
| A2 · Offline qualification | Operator PASS at `eb21ea8` | Health, runner registration and liveness, three inactive imports and isolation verified |
| A3.1 and A3.2 | Offline review and operator transport PASS | Both commercial gates OFF, provider ingress closed |
| B · Transport PASS | B.2 and B.3 operator evidence above | Automatic retry accepted and temporary ingress retired |
| C · Prove checkout | Separate authorization for **both** gates in this sandbox only, fresh identity and agreed message budget | Payment, access, delivery and historical isolation evidence for every row below |
| D · Close | Every stop, failure or completion | Provider endpoints removed, stack disposed, redacted evidence and exceptions submitted |

**Navigation** · [OXXO evidence first](#oxxo-first--collect-provider-evidence-with-enforcement-off) · [Local preflight](#a1--freeze-the-boundaries) · [Bindings](#a2--offline-n8n-runtime-qualification) · [Transport evidence](#stage-b-evidence) · [Evidence](#take-evidence-before-and-after-each-transition) · [Case matrix](#settlement-and-delivery-matrix) · [Repurchase gate](#o4--required-repurchase-proof) · [Cleanup](#d--stop-evidence-handoff-and-cleanup).

## OXXO first · collect provider evidence with enforcement off

**Run this before transport qualification or application checkout.** This is a separate, operator-authorized **Stripe-only experiment**. It can start after catalog review with no database, n8n, model, webhook endpoint, Twilio account or commercial flags enabled. It does not require a customer attempt or a migration. The empty account must have no historical listeners. Verify sandbox identity in both Dashboard and API. If uncertain, stop and keep the experiment unrun. Use only the sandbox Dashboard and a separately approved sandbox operator key. Do not send a link through WhatsApp. Record as provider-only evidence, never as an application pass.

### Redacted provider observations · 26 December 2026

The operator ran two independent Stripe sandbox Checkout tests. These are provider observations. They contain no real identifiers and do not establish integrated application qualification.

| Read or event | O3 · delayed voucher expiry | O2 · delayed payment |
|---|---|---|
| Issued voucher | Session `complete/unpaid`, intent `requires_action`, action `oxxo_display_details`, received 0 | Same outstanding state on an independent Session and intent |
| Current Session and intent | `complete/unpaid`, `requires_payment_method`, null next action, `payment_intent_payment_attempt_expired` | `complete/paid`, `succeeded`, null next action |
| Funds | Received 0, zero charges, zero captured | Received and captured 49900 MXN minor units, succeeded OXXO charge, refunded 0, undisputed |
| Matched provider events (UTC) | Both `payment_intent.payment_failed` and `checkout.session.async_payment_failed` at 17:09:12 | `payment_intent.succeeded` at 17:23:03 and `checkout.session.async_payment_succeeded` at 17:23:04 |

O3 also included `checkout.session.completed`, `payment_intent.requires_action` and `payment_intent.processing`. Intermediate processing can precede expiry. The O2 success timestamp must come from the intent success event. The operator supplied the states and event types. Verify actual Event snapshot fields, the current error code location, metadata, payment method evidence and zero-exposure fields at the configured API version before relying on the generated workflow.

### 1 · Verify the offer in the catalog

Start with a dedicated, empty Mexican Stripe sandbox with no event destinations, apps, Connect forwarding, WhatsApp or legacy fulfillment. Verify that the sandbox is independent from the merchant workspace. Use the Dashboard sandbox picker, then **Product catalog → Products**. Select a dedicated active Product for the 90-day WhatsApp offer. Verify the sandbox account against an independent allowlist. If missing, stop until the sandbox owner authorizes test-only provisioning. Under that Product, use one active **one-time**, flat, per-unit Price of **MXN 499.00**, `unit_amount=49900`, one unit. Require `livemode=false` on both, `price.product` equal to the selected Product ID, `type=one_time`, `billing_scheme=per_unit`, no recurring object, tiers, transformations, discounts, extra tax, trials, shipping, upsells or renewal. Require a fresh test-mode catalog ID pair unrelated to the historical offer. In **Settings → Payment methods** confirm OXXO and cards in this sandbox. If OXXO is unavailable for the account or currency, mark blocked. Never switch accounts or modes to continue.

In a new private Bash 5 terminal with curl, jq, openssl and Node 20+, run the GET-only check below. Obtain the sandbox account ID from a second operator. Check the return URL in the sandbox allowlist and require a static success page with no effect on access. Require three true results. A read-only key suffices for catalog checks with the proper account permissions. A link exercise additionally requires separately approved sandbox Checkout write permission. Keep the shell unrecorded. Never export the key or use a shared merchant credential.

```bash
set -euo pipefail
set +x
umask 077
unset HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy
read -rp 'Expected isolated account (acct_...): ' ACCOUNT97
read -rp 'Product (prod_...): ' PRODUCT97
read -rp 'Price (price_...): ' PRICE97
read -rp 'Sandbox return URL: ' SUCCESS97
[[ $ACCOUNT97 =~ ^acct_[A-Za-z0-9]+$ && $PRODUCT97 =~ ^prod_[A-Za-z0-9]+$ ]]
[[ $PRICE97 =~ ^price_[A-Za-z0-9]+$ && $SUCCESS97 =~ ^https://[A-Za-z0-9.-]+/ ]]
read -rsp 'Stripe sandbox API key: ' K97; echo
[[ $K97 =~ ^(sk|rk)_test_[a-zA-Z0-9_]+$ ]]
stripe_read() {
  [[ $1 =~ ^(account|prices/price_[a-zA-Z0-9]+|products/prod_[a-zA-Z0-9]+|webhook_endpoints/we_[a-zA-Z0-9]+|checkout/sessions/cs_test_[a-zA-Z0-9]+)$ ]] || return 1
  [[ $K97 =~ ^(sk|rk)_test_[A-Za-z0-9_]+$ ]] || return 1
  printf 'header = "Authorization: Bearer %s"\n' "$K97" |
    curl -qfsS --proto '=https' --max-time 20 --config - "https://api.stripe.com/v1/$1"
}
stripe_read account | jq -e --arg id "$ACCOUNT97" '.id==$id'
stripe_read "products/$PRODUCT97" | jq -e --arg id "$PRODUCT97" '.id==$id and .livemode==false and .active==true'
stripe_read "prices/$PRICE97" | jq -e --arg id "$PRICE97" --arg p "$PRODUCT97" '
 .id==$id and .product==$p and .livemode==false and .active==true and .currency=="mxn" and
 .unit_amount==49900 and .transform_quantity==null and .type=="one_time" and .recurring==null and .billing_scheme=="per_unit"'
```

### 2 · Issue independent vouchers in an approved sandbox

Provision **only after explicit approval**. Run this only in that same isolated terminal for one case at a time. If your assigned task ends after local preparation, skip this section entirely. Require approval for three sandbox Sessions and a test key with account, catalog, Session, intent, charge and event reads and sandbox Checkout creation only. A sandbox Price and Product can be reused across all three runs. It creates one hosted **test** Session per case, emulating the pinned worker's form fields. The attempt UUID is synthetic and never inserted into the application. This sandbox must not be connected to a payment worker or any fulfillment consumer. Approve the private success URL host independently. If a test Session already exists for this case, skip the POST, recover its ID privately, and use the GET procedure. After a lost create response, inspect Stripe request history first. Never rerun the entire block to retry with another UUID.

```bash
set -euo pipefail
set +x
umask 077
unset HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy
[[ $K97 =~ ^(sk|rk)_test_[A-Za-z0-9_]+$ ]]
stripe_read account | jq -e --arg id "$ACCOUNT97" '.id==$id' >/dev/null
[[ -z ${OPEN97+x} ]] || { echo 'Stop: reconcile previous Checkout before another case.'; exit 1; }
D97=$(mktemp -d "${TMPDIR:-/tmp}/wa97-oxxo.XXXXXXXX")
read -rp 'Fresh case O1, O2 or O3: ' CASE97
[[ $CASE97 =~ ^O[123]$ ]]
ATT97=$(node -p 'require("node:crypto").randomUUID()')
printf '%s\n' "$CASE97" > "$D97/case"
printf '%s\n' "$ATT97" > "$D97/attempt"
new_test_session97() {
  [[ $K97 =~ ^(sk|rk)_test_[A-Za-z0-9_]+$ && $PRICE97 =~ ^price_[A-Za-z0-9]+$ ]] || return 1
  [[ $SUCCESS97 =~ ^https://[A-Za-z0-9.-]+/ && $ATT97 =~ ^[a-f0-9-]{36}$ ]] || return 1
  printf 'header = "Authorization: Bearer %s"\n' "$K97" |
    curl -qfsS --config - --proto '=https' --max-time 20 \
      -H "Idempotency-Key: wa90:create:$ATT97" \
      --data-urlencode 'mode=payment' --data-urlencode "success_url=$SUCCESS97" \
      --data-urlencode "client_reference_id=wa90:$ATT97" \
      --data-urlencode 'expand[0]=line_items' \
      --data-urlencode 'payment_method_types[0]=card' --data-urlencode 'payment_method_types[1]=oxxo' \
      --data-urlencode "line_items[0][price]=$PRICE97" --data-urlencode 'line_items[0][quantity]=1' \
      --data-urlencode 'metadata[purchase_type]=wa90' --data-urlencode "metadata[wa_attempt]=$ATT97" \
      --data-urlencode 'payment_intent_data[metadata][purchase_type]=wa90' \
      --data-urlencode "payment_intent_data[metadata][wa_attempt]=$ATT97" \
      https://api.stripe.com/v1/checkout/sessions
}
OPEN97=$(new_test_session97 | jq -ec --arg a "$ATT97" --arg p "$PRICE97" --arg prod "$PRODUCT97" '
  select(.livemode==false and (.id|startswith("cs_test_")) and .mode=="payment"
    and .status=="open" and .payment_status=="unpaid" and .client_reference_id==("wa90:"+$a)
    and .metadata.wa_attempt==$a and .metadata.purchase_type=="wa90"
    and .currency=="mxn" and .amount_total==49900 and .line_items.has_more==false
    and (.line_items.data|length)==1 and .line_items.data[0].quantity==1
    and .line_items.data[0].price.id==$p and .line_items.data[0].price.product==$prod
    and (.id as $cs | .url | startswith("https://checkout.stripe.com/c/pay/"+$cs)) )
  | {id,url}')
CS97=$(jq -er '.id' <<<"$OPEN97")
printf '%s\n' "$CS97" > "$D97/session"
printf 'Private operator folder %s\n' "$D97"
```

Before submitting, install the collection function in step 3 and capture `snapshot97 open`. Use `jq -r '.url' <<<"$OPEN97"` **only** in the private, unrecorded terminal, open in a dedicated test browser, then `unset OPEN97`. Never store the URL in the review packet. Select **OXXO**, use synthetic names and only the case email below. No cash, bank data or store visits. Keep a separate folder per case. After the last read in each case, run `unset K97 OPEN97 CS97 ATT97`. Repeat the GET preflight for the next case. Transfer the private evidence to approved encrypted custody before retiring the folder. Never put it in Git. Never call the Session expiry, intent cancellation or confirmation endpoints to manufacture a voucher outcome.

| Priority | Operator input in hosted test Checkout | Required observations, unrun at review |
|---|---|---|
| O1 · Outstanding | `fill_never@example.com` | Capture the issued unpaid voucher first, then leave it alone. Follow the same IDs through delayed failure, including the interval **after** the displayed due date but **before** Stripe confirms failure. |
| O2 · Paid | `voucher@example.com` | Capture outstanding state, then follow the same voucher through delayed success. Require success event, succeeded intent, full captured amount and matching paid Session. |
| O3 · Failed | `expire_with_delay@example.com` | Capture issuance and definitive failure. Inspect the failed intent's new status and the Session's actual status separately. Compare against O1. |

[Stripe's OXXO sandbox instructions](https://docs.stripe.com/payments/oxxo/accept-a-payment?payment-ui=checkout) describe approximately three minutes for ordinary success or delayed expiry. The long case can take a business day plus two calendar days. These are observation windows. They do not authorize replacement. For a second independent failure or success choose the immediate variants in the matrix, with brand-new test Sessions. Avoid `stripe trigger` or sample webhook payloads as settlement evidence. They are not the actual purchase.

### 3 · Paired authoritative reads for every transition

Keep the original terminal for each case. For a later read, restore the case folder path and test-account credentials in a new private terminal. Re-run the GET-only account check and supply the same account and test key. Set `D97` to the private case directory. The script below accepts no API hostname override and only issues authenticated GETs. It reads the Session, reads its actual intent directly and reads the Session again. It retains only a projection. The raw Checkout, voucher URL, barcode, payment method token, email, address and secret never enter the evidence files. The Stripe **request ID** for each individual read is distinct from a delivery ID. Keep the full test IDs and request IDs in this protected folder until review. Provide only consistent short aliases in shared reports.

```bash
snapshot97() {
  [[ $1 =~ ^[a-z0-9_-]+$ && -d $D97 && ! -L $D97 ]] || return 1
  [[ $K97 =~ ^(sk|rk)_test_[A-Za-z0-9_]+$ ]] || return 1
  printf '%s' "$K97" | node "$D97/read.cjs" "$ACCOUNT97" "$D97" "$1"
}
cat > "$D97/read.cjs" <<'JS'
'use strict';
const fs=require('node:fs'), https=require('node:https');
const [account,dir,label]=process.argv.slice(2);
const key=fs.readFileSync(0,'utf8');
const cs=fs.readFileSync(dir+'/session','utf8').trim();
const attempt=fs.readFileSync(dir+'/attempt','utf8').trim();
const check=value=>{ if(!value) throw Error('STOP: account, mode, identity or payment mismatch'); };
check(/^(sk|rk)_test_[A-Za-z0-9_]+$/.test(key) && /^acct_[A-Za-z0-9]+$/.test(account));
check(/^cs_test_[A-Za-z0-9]+$/.test(cs) && /^[0-9a-f-]{36}$/.test(attempt));
const reads=[];
async function get(path){
  return new Promise((resolve,reject)=>{
    const req=https.get({hostname:'api.stripe.com',path:'/v1/'+path,headers:{Authorization:'Bearer '+key}},
      res=>{
        const chunks=[];
        res.on('data',part=>chunks.push(part));
        res.on('end',()=>{
          if(res.statusCode!==200) return reject(Error('Stripe GET HTTP '+res.statusCode));
          try {
            const data=JSON.parse(Buffer.concat(chunks));
            reads.push({utc:new Date().toISOString(),request:res.headers['request-id'],version:res.headers['stripe-version']});
            resolve(data);
          } catch { reject(Error('Invalid response')); }
        });
      });
    req.setTimeout(20000,()=>req.destroy(Error('Read timeout')));
    req.on('error',()=>reject(Error('Stripe GET failed')));
  });
}
function session(s){
  check(s.id===cs && s.livemode===false && s.client_reference_id==='wa90:'+attempt &&
    s.metadata?.wa_attempt===attempt && s.metadata.purchase_type==='wa90' &&
    s.currency==='mxn' && s.amount_total===49900 && s.mode==='payment');
  return {id:s.id,created:s.created,status:s.status,payment_status:s.payment_status,
    expires_at:s.expires_at,payment_intent:s.payment_intent,amount_total:s.amount_total,currency:s.currency};
}
async function main(){
  check((await get('account')).id===account);
  const before=session(await get('checkout/sessions/'+cs));
  let intent=null,charges=[],events=[];
  if(before.payment_intent){
    const id=before.payment_intent;
    check(/^pi_[A-Za-z0-9]+$/.test(id));
    const pi=await get('payment_intents/'+id);
    check(pi.id===id && pi.livemode===false && pi.metadata?.wa_attempt===attempt &&
      pi.metadata.purchase_type==='wa90' && pi.amount===49900 && pi.currency==='mxn');
    intent={id,status:pi.status,created:pi.created,amount:pi.amount,amount_received:pi.amount_received,
      amount_capturable:pi.amount_capturable,currency:pi.currency,latest_charge:pi.latest_charge,
      next_action:pi.next_action?.type??null,
      voucher_expires_after:pi.next_action?.oxxo_display_details?.expires_after??null,
      cancellation_reason:pi.cancellation_reason,canceled_at:pi.canceled_at,
      error_code:pi.last_payment_error?.code??null,decline_code:pi.last_payment_error?.decline_code??null};
    const list=await get('charges?limit=100&payment_intent='+id);
    check(list.has_more===false);
    charges=list.data.map(c=>{
      check(c.livemode===false && c.payment_intent===id);
      return {id:c.id,created:c.created,status:c.status,paid:c.paid,method:c.payment_method_details?.type,
        amount:c.amount,captured:c.amount_captured,refunded:c.amount_refunded,currency:c.currency,
        disputed:c.disputed,failure_code:c.failure_code};
    });
    let cursor='';
    for(let page=1;page<=20;page++){
      const batch=await get('events?limit=100&created[gte]='+Math.max(0,before.created-300)+cursor);
      for(const e of batch.data){
        const obj=e.data?.object;
        if(![cs,id].includes(obj?.id) && obj?.payment_intent!==id) continue;
        check(e.livemode===false);
        events.push({id:e.id,type:e.type,created:e.created,api:e.api_version,object:obj.id,
          status:obj.status,payment_status:obj.payment_status??null,page});
      }
      if(batch.has_more===false) break;
      const last=batch.data.at(-1)?.id;
      check(page<20 && /^evt_[A-Za-z0-9]+$/.test(last));
      cursor='&starting_after='+last;
    }
  }
  const after=session(await get('checkout/sessions/'+cs));
  let stable=before.payment_intent===after.payment_intent && before.status===after.status &&
    before.payment_status===after.payment_status;
  if(intent && stable){
    const verify=await get('payment_intents/'+intent.id);
    stable=verify.livemode===false && verify.id===intent.id && verify.status===intent.status &&
      verify.amount_received===intent.amount_received && verify.latest_charge===intent.latest_charge;
  }
  const snapshot={sandbox:account,livemode:false,label,attempt,reads,before,intent,charges,events,after,stable};
  fs.writeFileSync(dir+'/'+label+'.json',JSON.stringify(snapshot,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(label,stable?'stable':'TRANSITION: repeat with new label',after.status,after.payment_status,
    intent?.status??'no_intent',intent?.amount_received??'unknown',charges.length,events.length);
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
JS
snapshot97 open
```

Take the first snapshot before submission. If Checkout has already been submitted, preserve the original create-response status and label the first read with its actual observation point. Immediately after voucher issuance run `snapshot97 issued`. Repeat with new labels, e.g. `snapshot97 plus_30s`, `snapshot97 plus_4m`, `snapshot97 after_stripe_event`, `snapshot97 worker_checked`. Observe O1 daily and after Stripe's terminal notification. Stop repeated reads on a rate limit, stale credentials, wrong account or missing fields. Use Workbench to recover matching event IDs and inspect authenticated delivery attempts. Capture any existing provider-side delayed-payment simulation notes. A missing cursor page, API-version mismatch, an unstable sample or missing intent means incomplete evidence. Never log or upload raw request data. Stripe's [Session](https://docs.stripe.com/api/checkout/sessions/retrieve), [PaymentIntent](https://docs.stripe.com/api/payment_intents/retrieve) and [Events](https://docs.stripe.com/api/events/list) reads are the independent reference. The snapshot's Events pages include multiple event types, so their numbers are not worker cursor numbers.

### 4 · Repurchase decision record

Use the Stripe-only route for these observations before a WhatsApp test. For the later authorized integrated runs, use the same GET collector after privately copying the actual attempt UUID and matching `cs_test_` identifier from the sandbox ledger into the case folder. Never run the standalone create command for an application reservation. Application evidence and Stripe-only evidence must remain distinguishable.

```bash
# Integrated runs only. Use a fresh shell after the GET-only catalog check.
umask 077
D97=$(mktemp -d "${TMPDIR:-/tmp}/wa97-integrated.XXXXXXXX")
read -rp 'Isolated ledger attempt UUID: ' ATT97
read -rp 'Associated test Session ID: ' CS97
[[ $ATT97 =~ ^[0-9a-f-]{36}$ && $CS97 =~ ^cs_test_[A-Za-z0-9]+$ ]]
printf '%s\n' "$ATT97" > "$D97/attempt"
printf '%s\n' "$CS97" > "$D97/session"
# Install step 3 in this terminal and record the true observation label.
```


In the approved sandbox Workbench, filter by the Session and its actual PaymentIntent and inspect related requests, events and payment timeline. Look up `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `payment_intent.requires_action`, `payment_intent.succeeded`, `payment_intent.payment_failed` and any cancellation. Record absence as unknown unless the provider establishes a terminal outcome. The event timestamp and the GET observation timestamp have different meanings. Record which object changed first, whether the same voucher could still be redeemed and whether any intent was replaced. Keep successful and failed controls on different Session IDs. Require the test amount in full and zero net funds on verified failure.

In each case directory use this offline comparison after collecting snapshots. The command omits raw object IDs. Compare the before and after IDs privately as well.

```bash
jq -rs 'sort_by(.reads[0].utc)[] |
  [.label,.reads[0].utc,.stable,.after.status,.after.payment_status,
   .intent.status,.intent.amount_received,.intent.amount_capturable,
   .intent.next_action,.intent.voucher_expires_after,.intent.error_code,
   ([.charges[].captured] | add // 0),
   ([.events[].type]|unique|join(","))] | @tsv' "$D97"/*.json
```

Treat missing evidence as unresolved even when a displayed sum is zero. An immediate outcome can race the first read. Repeat the delayed case to get a real intermediate observation, leaving the first record unaltered.

Fill one row per observation. Keep the private provider mapping accessible to the operator until the review closes. Evidence rows start empty. Provider-only observations do not prove application behavior or replace O4.

| Case and UTC read time | Session alias, status, payment_status | Intent alias, status, received, capturable | Voucher expiry from Stripe and current next_action | Last failure code, charge state and captured total | Matched event aliases, types, created UTC, Stripe request tags | Decision |
|---|---|---|---|---|---|---|
| O1 issued / after deadline / after failure | Unrun | Unrun | Unrun | Unrun | Unrun | Hold |
| O2 issued / after success | Unrun | Unrun | Unrun | Unrun | Unrun | Hold |
| O3 issued / after failure / repeat | Unrun | Unrun | Unrun | Unrun | Unrun | Hold |

For **unpaid** record actual `Session.status` and `payment_status`, intent status and whether voucher details remain available. For **paid**, match the same intent, succeeded evidence, paid Session and full successful charge. For **terminal failure**, look for the matching `checkout.session.async_payment_failed` and `payment_intent.payment_failed`, then refetch both objects and charges. [Stripe describes](https://docs.stripe.com/payments/oxxo/accept-a-payment?payment-ui=checkout) a return to `requires_payment_method` after this failure. Preserve the observed values even if they differ. Retrieve again after another poll. A failed intent event alone could describe a retryable attempt. A completed Session can stay unpaid while an issued voucher is payable.

**Never infer non-payability from elapsed time.** A voucher timestamp, Session expiry timestamp, local reconciliation deadline, missing notification, `unpaid`, `requires_payment_method`, or a locally blocked purchase is insufficient individually. Compare O1 immediately before delayed success/failure with O3 **after** matched failure. Require the provider's terminal evidence for the exact voucher and account, no captured, received or processing funds, no later success or replacement intent, and confirmation that the old voucher cannot still settle. If Stripe's reads and Dashboard cannot resolve that question, obtain written Stripe support confirmation. Keep the hold in place during ambiguity.

**Engineering handoff:** provide redacted before/after pairs, provider event order and original timestamps, evidence of whether an expired unpaid voucher is still collectible, and the successful control. Identify which observed fields distinguish an outstanding voucher from a failed one, including where `next_action` disappears and whether Checkout stays `complete/unpaid`. If those reads are indistinguishable, identify the minimum additional authenticated evidence needed. Submit the finding for review before changing any policy or SQL. Do not clear the row, cancel the intent or authorize another payable voucher to manufacture proof.

## A1 · Freeze the boundaries

Use the Mac project checks below for database preparation. A later integrated exercise additionally needs Bash 5, Node 20, jq, curl, OpenSSL, a private browser profile, reviewed sandbox-only TLS ingress and private V4 bindings. Deny paths to production and legacy fulfillment. Keep real dumps, shared credentials and production callback routes outside the project.

For separately approved integrated tests, use an isolated Stripe Sandbox account, preferably a dedicated Mexican sandbox, with no other event consumers or legacy products. Require the account ID and region from a second operator. A test key belonging to the regular merchant account is insufficient isolation. Use an empty Twilio subaccount with its own sandbox, its own authorized sender and **one** consenting staff WhatsApp recipient. Twilio's working Sandbox uses real provider credentials and can deliver and bill real messages. Trial/test API credentials alone cannot prove delivery. An existing sender carrying customer traffic is disqualifying.

For the entire run use **one case per fresh database** or a distinct, consented test participant per case with only that participant allowed at a time. Never reset access to recycle a person in the same database. Inventory the starting sandbox endpoints, subscriptions, Twilio configuration and import names. Stop for any unknown integration.

### Mac database checkpoint · PASS · reference for new runs only

**Existing operator run.** Skip the creation and retirement instructions below. Resume at [preserved database handoff](#preserved-database-handoff) only after independent approval. A failed final verification command at the reviewed revision cannot be used as a reason to replay a committed restore.

Ticket 98KD may keep running. Historical Dietavity volumes, unrelated networks and stopped containers can stay in place. Project `wa97c` uses the local `desktop-linux` context throughout. Use a clean, trusted Mac account with exclusive control of this namespace during creation. Anyone with Docker administrator access can inspect the disposable instance.

**Database-only isolation.** The PostgreSQL container requires zero external network access during initialization, restore and evidence collection. The Mac checks GitHub for the PR head before creation. All database inputs come from the local pinned Git archive and an approved cached image (`--pull=never`). The Mac streams SQL over the local Docker socket using `docker exec -i` and the recorded container ID. The image supplies psql. The first administrative session uses a Unix socket. Restore and evidence use SCRAM on the container's own `127.0.0.1:55432`. The Mac has no published database port. The evidence SQL checks the psql destination inside the container.

The helper creates an [internal bridge with isolated gateway mode](https://docs.docker.com/engine/network/port-publishing/#gateway-modes). Docker assigns the bridge no host address. The helper sets loopback DNS, disables raw socket capability, and checks bridge ownership, internal mode, IPv4 isolation, IPv6 disabled and zero published bindings. It checks immediately after startup, before restore and again before reporting success. It requires exactly the fresh database as the sole member on its only network, empty gateway fields and no IPv4 default route in `/proc/net/route`. These checks send no probes to external destinations. An unsupported option, extra attachment, route, publication or failed inspection blocks the restore. Preserve the blocked run for review. Never retry by attaching a shared bridge, publishing the DB or relaxing Desktop-wide settings.

Docker administrator and host access remain trusted. Hold if another administrator can attach workloads without coordination. Later editor and provider traffic needs separate approval. Keep all outbound routes off the database container.

| Resource | Exclusive assignment |
|---|---|
| Project and ownership | `wa97c`, unique label `dietavity.wa97c.run=<private directory basename>` |
| PostgreSQL | `wa97c_db`, alias `wa97c-db`, fresh local volume `wa97c_pgdata`, dedicated bridge `wa97c_net` |
| Listener | Container-local `127.0.0.1:55432`, database `wa97c_sandbox`, zero host publications |
| Reserved for a later review | `wa97c_engine`, `wa97c_editor`, `127.0.0.1:15678 → 5678/tcp` |

PR #32 source pin `d333d874808d2f98be3fa2b45c8277852460bf72`. Use the [Mac database helper](TICKET-97B3C-MAC.py) from this review packet in the PR #32 worktree. It uses Docker directly for internal networking, a single fresh mount and ID checks before startup. Supabase CLI 2.117.0 stays idle. A1 needs Git, Python 3.9+, Docker Desktop 29.8.0 and the cached image with its own psql client. Node 20.20.2 is available for later stages. No shadow server, API, Studio, editor, provider credentials or linked Supabase project are needed.

**Read-only inventory.** Start at the PR checkout root in a clean Mac terminal. Use the local branch corresponding to the current draft. The helper verifies that the checkout equals the remote draft PR head, descends from the source pin and differs from it only in this runbook, the Mac helper and its [offline regression test](../test/ticket-97b3c-mac.test.js). The restore reads the pinned application tree. A source change requires fresh review. Keep the review files clean. Run without shell tracing. The successful inventory predates this correction. Repeat it after retiring the failed run, so the helper checks the new PR head and verifies the namespace is free.

```bash
(
  set -eu
  set +x
  cd "$(git rev-parse --show-toplevel)"
  python3 -I docs/TICKET-97B3C-MAC.py
)
```

The inventory covers the active context and local per-user socket, server and client versions, names including stopped containers, detached volumes and networks, Compose and Supabase project labels, previous run labels, configured port maps and availability of the future editor loopback port (15678). A collision is a stop condition. Report the conflicting name or port to the operator. Leave every existing resource in place. Recheck after any change to the inventory. A failure to read the inventory also blocks setup.

**Image prerequisite.** Select an independently approved, locally cached Linux Supabase Postgres 17 image with the stock Supabase bootstrap, roles, PostgreSQL extensions including Vault and the PG17 data directory. The dump came from 17.6. Verify the reviewed digest and native Mac architecture against the local image inventory. Use the immutable repository digest, for example the repository name `public.ecr.aws/supabase/postgres` followed by `@sha256:` and its 64 hex digits. A cached read-only image layer is sufficient. No access to Ticket 98KD configuration or data is needed. If the compatible digest is unavailable, record the missing image as the blocker. The helper has pulling disabled. Docker Desktop can omit `Config.Volumes` or return `null` or `{}` for an image without declared volumes. The helper also accepts a declaration for `/var/lib/postgresql/data` alone. It always requires the fresh run-owned volume at that path and verifies the actual container mount before startup.

**Database creation after operator approval only.** Run this block once from the same checkout, after reviewing inventory, isolation and the image. Paste the full reviewed repository digest at the prompt. The helper repeats preflight. It requires the image to support the snapshot’s `\restrict` command and a regular writable HBA file at `/etc/postgresql/pg_hba.conf` or `/var/lib/postgresql/data/pg_hba.conf`. On the new instance only, it prepends a SCRAM rule scoped to the scratch database, administrator and IPv4 loopback, reloads authentication and requires a successful SCRAM session before restore. It writes a private directory under `/private/tmp`, exports the exact pinned Git tree and generates a single-use cluster password. Keep the directory path, container ID, network ID and volume label private. The new container environment contains the local credential. Avoid sharing full inspect output or restore logs.

```bash
(
  set -eu
  set +x
  cd "$(git rev-parse --show-toplevel)"
  printf 'Approved local Supabase Postgres 17 repository@sha256:digest: '
  IFS= read -r image97
  python3 -I docs/TICKET-97B3C-MAC.py --prepare "$image97"
)
```

The [empty restore](SCHEMA-RESTORATION.md) verifies each entire migration exactly once in order in `database/schema.sql` before allocating Docker resources.

1. `20261224_ticket_97b3b_payments.sql`
2. `20261225_ticket_97b3b_review.sql`
3. `20261226_ticket_97b3c_oxxo_terminal_failure.sql`

The snapshot includes 97B.2B. The helper verifies the container's volume, network and absence of host bindings, creates the database from template0 by container ID, sets the disposable marker and both gates off, and matches a random per-run marker over authenticated container loopback in the same psql session used for restore. It restores the snapshot once under the guarded transaction below.

#### Restore prerequisites and failure handling

The operator verified isolation, the three migration matches, startup and SCRAM, then confirmed that `supabase_realtime_admin` was absent at line 278. The rest of the operator's role inventory and the exact image digest are unconfirmed. The [standalone PG17 build](https://github.com/supabase/postgres/blob/develop/Dockerfile-17) installs cluster roles during image initialization. The helper creates the target from `template0`, so the image's populated `postgres` database never supplies schemas, publications or application ACLs. Use the actual cluster catalogs as the final check. The private log records PG and extension versions, missing stock role names and the Realtime role decision.

| Pinned dependency | Required state and handling |
|---|---|
| Administrative session | Existing PG17 `supabase_admin` owns the new database. The guarded restore needs the image's existing superuser authority for ownership transfers, event triggers, restricted extension DDL and roles. Require logical WAL for the publication, `pg_database_owner` owning the pristine `public` schema, `plpgsql`, SQL, UTF-8, C collation support and psql with `\restrict` and `\unrestrict` support (17.6+ in the 17 series). The dump came from 17.6 using pg_dump 18.4. It uses pg_catalog and information_schema from template0. The snapshot defines auth, extensions, graphql, graphql_public, pgbouncer, realtime, storage, vault and twilio_audit itself. |
| Native owners | `postgres` owns `extensions`, historical objects and the `supabase_realtime` publication. `pgbouncer` owns its schema. `supabase_admin` owns auth, graphql, graphql_public, realtime, storage, vault, six event triggers and new application objects. `supabase_auth_admin` and `supabase_storage_admin` own their respective types, routines and relations. Default ACLs also name postgres, supabase_admin and supabase_auth_admin. Require these existing identities. [Auth](https://github.com/supabase/postgres/blob/develop/migrations/db/init-scripts/00000000000001-auth-schema.sql) · [Storage](https://github.com/supabase/postgres/blob/develop/migrations/db/init-scripts/00000000000002-storage-schema.sql) · [Pooler](https://github.com/supabase/postgres/blob/develop/ansible/files/pgbouncer_config/pgbouncer_auth_schema.sql) |
| Native grant targets | Require `anon`, `authenticated`, `service_role` and `dashboard_user`. Keep existing image attributes and memberships. `PUBLIC` is PostgreSQL's privilege group. The local helper never creates a substitute for an API principal. [Base roles](https://github.com/supabase/postgres/blob/develop/migrations/db/init-scripts/00000000000000-initial-schema.sql) · [Dashboard](https://github.com/supabase/postgres/blob/develop/migrations/db/init-scripts/00000000000003-post-setup.sql) |
| Standalone gap | `supabase_realtime_admin` first receives `realtime.action` at line 278, followed by the other four type definitions, 15 functions and two tables. The realtime schema itself stays with `supabase_admin`. Create only the missing cluster owner with NOLOGIN, NOINHERIT, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION and NOBYPASSRLS. No password, memberships or helper grants. Accept an existing unprivileged owner only after checking its attributes and both membership directions. The pinned grants provide schema rights. |
| Snapshot-managed and conditional roles | Require the audit roles absent on a fresh cluster. The dump defines `twilio_ledger_audit_view_owner` and `twilio_ledger_auditor` itself, including the passwordless audit login, view grants, policy, temporary SET membership and revocation. `supabase_functions_admin` occurs only in the dormant pg_net event-handler body. No pg_net installation, HTTP requests, additional service accounts or external listeners are needed. |
| Extensions | Require all five control files and compatible libraries. Install `btree_gist` in public for the temporal GiST exclusion constraint. Let the snapshot install `pg_stat_statements`, `pgcrypto` and `uuid-ossp` in extensions and `supabase_vault` in vault. Restore requires compatible PG17 statistics signatures and Vault crypto, secret creation, updates, secrets and decrypted-secrets ACL targets. Missing symbols or dependencies fail at their original DDL line. Keep the stock statistics preload for runtime use. GraphQL, cron, net and PostgREST hook definitions need no live service at restore. Leave the publication, schemas, default privileges and policies to the dump. |

**Atomicity.** The pinned snapshot contains three explicit outer `BEGIN;` / `COMMIT;` pairs, one per payment migration. [psql's single-transaction option](https://www.postgresql.org/docs/17/app-psql.html#APP-PSQL-OPTION-SINGLE-TRANSACTION) alone allows embedded commits. The helper verifies the exact ordered migration bytes and replaces just those six wrapper statements with equal-width whitespace in memory. It keeps source files, SQL bodies, ownership, ACLs, RLS, dump restrictions and line numbers intact. Unexpected boundaries block allocation. The pinned DDL supports one transaction, including the publication, all six event triggers and the original grants, revocations and RLS clauses. The target guard, prerequisite inventory, owner creation, GiST extension, entire SQL stream and pre-commit checks share `--single-transaction` and `ON_ERROR_STOP=1`. Replaying migration files separately would duplicate changes.

The checks cover representative owners, the publication and six event triggers, 56 RLS-enabled relations including 20 forced, the payment table, restricted RPC privileges, validated terminal constraint, empty ledgers and both gates off. A fresh read-only session repeats the evidence after commit. Database creation, password/SCRAM configuration and disabled database settings precede the transaction. A SQL error before commit rolls the restore back. A lost commit acknowledgement or failed post-commit check leaves the outcome uncertain. Quarantine either failure and avoid in-place retries.

On failure read the restricted `restore.log` privately. Record only phase, SQLSTATE, schema line if available and a redacted prerequisite name. A bootstrap error identifies missing stock roles or extension files before the schema stream. A line in `<stdin>` maps to the same line of the pinned schema. Connection loss or a commit-stage error requires review even if a later probe looks healthy. Never send SQL bodies, server context, run markers, credentials or full Docker inspections as evidence.

**Independent local SQL evidence.** A private Unix-socket PG17.6 process with TCP disabled, synthetic stock-role fixtures, logical WAL and Vault 0.3.2 reproduced the original missing-owner error at line 278. The corrected helper's SQL restored the full pinned schema and produced the expected row. Separate negative runs rejected a wrong marker and a missing stock role. Injected errors at line 278, after the last payment migration and during pre-commit validation rolled back the new Realtime owner, payment table, audit login, GiST extension, auth schema and event triggers. The operator subsequently verified the database stage separately on the approved PG17 Docker image.

**Future fresh runs only.** Require the following read-only result and the completion line. The manual verification recorded above supersedes the missing completion line for the preserved run. The fields cover database, owner, disposable marker, effective commercial policy, both settings, zero attempts/messages/entitlements, reservation, owner refund, payment recording and validated terminal closure constraint.

```text
wa97c_sandbox|supabase_admin|wa97c|f|off|off|0|0|0|t|t|t|t
```

Hold on any unexpected listener, member, mount, failed SCRAM check, missing role or extension, interrupted restore or output mismatch. Record the failing step and new run IDs privately. Leave partial resources quarantined for review. Another run must pass fresh checks. The DB checkpoint ends here. O4 and all integrated tests remain pending.

#### Operator-only retirement of the failed line-278 run

**Historical procedure only. The preserved run is excluded from this block.** This procedure targets the old database-only run at PR revision `891b7ac`. It requires a second reviewer to match the operator’s original inventory, the exact failed-run path, full recorded DB and bridge IDs, label, image ID and inspected volume creation time. Take exclusive control of the sandbox namespace. A name or timestamp alone is insufficient. Keep the previous inventory and redacted failure outside the run directory. An incomplete record, a replacement, an extra member, a foreign mount, an unexpected editor, missing failure evidence or a Docker context mismatch means **stop**. Leave Ticket 98KD, every historical volume, all other stacks and all cached images in place.

The following is a **manual operator block after disposal approval only**. Run in a clean Mac terminal at the updated PR head. The confirmation requires the original run directory basename and both full IDs. First inspect privately and compare all three lines before typing the confirmation. It uses only ownership metadata, the single expected mount and isolation settings. It never displays container environments. A volume has no immutable Docker ID, so require exclusive access and revalidate its label, driver, creation time and zero remaining attachments immediately before removal.

```bash
(
  set -eu
  set +x
  cd "$(git rev-parse --show-toplevel)"
  printf 'Original failed A1 private directory: '
  IFS= read -r failed97
  python3 -I - "$failed97" <<'OPERATOR'
import os, re, runpy, sys
from pathlib import Path
m = runpy.run_path('docs/TICKET-97B3C-MAC.py')
docker, inspect, require = m['docker'], m['inspect'], m['require']
require(not any(key.startswith('DOCKER_') for key in os.environ), 'clean shell required')
require(m['run']('docker', 'context', 'show') == m['CONTEXT'], 'wrong active context')
require(docker('context', 'inspect', m['CONTEXT'], '--format', '{{.Endpoints.docker.Host}}')
        == 'unix://' + str(Path.home() / '.docker/run/docker.sock'), 'wrong endpoint')
root = Path(sys.argv[1])
require(root.name != 'wa97c.z592njb1', 'protected operator-verified run')
require(root.parent == Path('/private/tmp') and re.fullmatch(r'wa97c\.[a-z0-9_]{8}', root.name)
        and root.is_dir() and root.resolve() == root and root.stat().st_uid == os.getuid()
        and root.stat().st_mode & 0o077 == 0, 'wrong private directory')
for file in ('db.id', 'network.id', 'restore.log'):
    require((root / file).is_file() and not (root / file).is_symlink(), 'missing run evidence')
cid = (root / 'db.id').read_text().strip()
net = (root / 'network.id').read_text().strip()
require(all(re.fullmatch('[0-9a-f]{64}', i) for i in (cid, net)), 'full IDs required')
require(re.search(r':278:.*ERROR:.*role "supabase_realtime_admin" does not exist',
                  (root / 'restore.log').read_text(errors='replace')), 'wrong failed restore')
vol, key = m['DATA'], m['LABEL']

def check_volume():
    labels, driver, opts, created = inspect('volume', vol, 'Labels Driver Options CreatedAt')
    require(labels and labels.get(key) == root.name and driver == 'local' and not opts and created,
            'storage mismatch')
    return created

def check_objects():
    identity, name, labels, mounts, bindings, networks, image = inspect(
        'container', cid, 'Id Name Config.Labels Mounts HostConfig.PortBindings NetworkSettings.Networks Image')
    require(identity == cid and name == '/' + m['DB'] and labels.get(key) == root.name and not bindings,
            'container mismatch')
    require(len(mounts) == 1 and mounts[0]['Type'] == 'volume' and mounts[0]['Name'] == vol
            and mounts[0]['Destination'] == '/var/lib/postgresql/data', 'wrong storage')
    require(len(networks) == 1 and next(iter(networks.values()))['NetworkID'] == net,
            'network mismatch')
    require(inspect('network', net, 'Name')[0] == m['NET'], 'unexpected bridge')
    m['check_bridge'](net, root.name, {cid})
    require(docker('ps', '-aq', '--no-trunc', '--filter', 'volume=' + vol) == cid,
            'unrelated storage consumer')
    require(docker('ps', '-aq', '--no-trunc', '--filter', 'label=' + key + '=' + root.name) == cid,
            'extra run container')
    return image, check_volume()

before = check_objects()
print(root.name, cid, before[0])
print(m['NET'], net)
print(vol, before[1])
with open('/dev/tty') as tty:
    print('After independent comparison enter RETIRE <run basename> <full DB ID> <full bridge ID>:', flush=True)
    require(tty.readline().strip() == f'RETIRE {root.name} {cid} {net}', 'hold')
require(check_objects() == before, 'identity changed during review')
docker('stop', '--time', '60', cid)
require(inspect('container', cid, 'State.Status')[0] == 'exited', 'hold stopped DB')
docker('rm', cid)
m['check_bridge'](net, root.name, set())
require(check_volume() == before[1] and not docker('ps', '-aq', '--filter', 'volume=' + vol),
        'volume changed or still attached')
docker('volume', 'rm', vol)
m['check_bridge'](net, root.name, set())
docker('network', 'rm', net)
print('Failed run retired. Preserve private evidence until sign-off.')
OPERATOR
)
```

If the failed DB is already stopped and its endpoint membership cannot be verified, keep it quarantined for manual review. Never start it just to pass a check. On an interrupted disposal, stop and reconcile the recorded IDs. Never use project-wide stops, a reset, wildcard deletion, force removal or pruning. Retire the private run folder separately after evidence handoff using Finder and its exact reviewed path.

**Historical failed run only · fresh retry after independent approval.** Fetch the correction into the PR #32 checkout. Verify the clean head, compare Ticket 98KD and historical resource identities to the original inventory, and run the read-only inventory block above. Require the three names free, the approved local image digest unchanged and a new private directory, label, container ID, network ID, empty volume and credentials. Run the database creation block once. Compare isolation, SCRAM, prerequisites, the private commit result and the read-only evidence below. Hold for review with both gates off. Avoid resuming the failed database, sharing its storage or credentials, importing workflows or contacting providers.

### Preserved database handoff

**Read-only checks for the next approved operator session.** Leave the private export at its original source revision. Use the reviewed handoff from the clean PR worktree. Use the same Mac and trusted Desktop context. Compare with the private operator inventory before using the container ID. Stop on drift. Keep run-specific IDs and SQL output private. The final command below reads the companion SQL through the existing container; no restore or preparation command is required.

```bash
set -euo pipefail
set +x
umask 077
R=/private/tmp/wa97c.z592njb1
[[ $R == /private/tmp/wa97c.???????? && -d $R && ! -L $R && -O $R ]]
cd "$R"
unset DOCKER_HOST DOCKER_CONTEXT DOCKER_CONFIG DOCKER_TLS_VERIFY DOCKER_CERT_PATH DOCKER_API_VERSION
unset PGHOSTADDR PGOPTIONS PGPASSWORD PGSERVICE PGSERVICEFILE PGDATABASE DATABASE_URL
unset HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy
test "$(docker context show)" = desktop-linux
export DOCKER_CONTEXT=desktop-linux
DB_CONTAINER=$(cat "$R/db.id")
RUN97=${R##*/}
test "$(docker inspect --format '{{.Id}}' wa97c_db)" = "$DB_CONTAINER"
test "$(docker inspect --format '{{index .Config.Labels "dietavity.wa97c.run"}}' "$DB_CONTAINER")" = "$RUN97"
test "$(docker network inspect --format '{{.Id}}' wa97c_net)" = "$(cat "$R/network.id")"
test "$(docker network inspect wa97c_net --format '{{.Internal}}')" = true
test "$(docker network inspect wa97c_net --format '{{index .Options "com.docker.network.bridge.gateway_mode_ipv4"}}')" = isolated
test -z "$(docker port "$DB_CONTAINER")"
test "$(docker inspect --format '{{len .NetworkSettings.Networks}}' "$DB_CONTAINER")" = 1
PGHOST=127.0.0.1 PGPORT=55432 PGUSER=supabase_admin PGDATABASE=wa97c_sandbox
db97() {
  docker --context desktop-linux exec "$1" -e PGREQUIREAUTH=scram-sha-256 "$DB_CONTAINER" \
    psql -X -w -v ON_ERROR_STOP=1 -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" "${@:2}"
}
db97 -i -f - < "$R/evidence.sql"
```

**Review boundary.** Verify the evidence matches the operator baseline and both gates remain off. Offline A2 has its own release below. Every provisioning, registration, testing and teardown block below requires its own approval. Operations on the preserved database or its Docker resources remain on hold.

## A2 · Offline n8n runtime qualification

**PASS · operator verified on draft PR #32 at `eb21ea8`.** Preserve the verified A1 database, its existing network membership and the successful A2 container (`e927500475cf…d9e6ab36`) with its dedicated storage and imported workflows. Keep the private receipts and full IDs with the operator. Both `app.dietavity_commercial_episode_enabled` and `app.wa_test_payments` remain **OFF**. Preserve Ticket 98KD and historical resources.

| Operator observation | A2 evidence |
|---|---|
| Focused checks and version | 24/24 passed. Installed n8n `2.50.12`. |
| Loopback health | Editor health and readiness on 5678 and broker health on 5679 returned HTTP 200 with `status: ok`. |
| Runner | `Registered runner "JS Task Runner"` and `jsRegisteredAndLive: true`. Both operator samples showed `n8n task-runner`, PID 68, start ticks 310442, state S. |
| SQLite inventory | Three inactive, unpublished workflows with 310 nodes. Zero credentials, executions or registered webhooks. |
| Isolation | Network `none`, zero published ports, only loopback, no IPv4 default route. Operator confirmed unchanged A1 database membership. |
| Offline Stripe finding | The installed trigger accepted an unsigned fixture when signing material was absent. **Native Trigger blocked**. |

The offline result covers the installed editor and inactive projections. Retain the private CLI, module and fixture reports with their original observation times. Endpoint registration, subscribed event set, signing-secret survival and provider delivery still require separate evidence. No workflow execution or payment was needed to close A2.

**Preservation hold.** The procedures below through A2.3 are historical reference only. Skip all of them for this handoff, including retirement and fresh starts. Continue directly to [A3.1 offline review](#a31--offline-implementation-review).

### A2.0 · Operator packet and offline plan

Use a clean, native Apple Silicon terminal, Node 20+ and the reviewed PR worktree on the Mac. Require the branch objects locally, including the A1 application pin and the reviewed PR head. Verify the qualification commit out of band. Avoid partial clones, shell tracing, remote forwarding, automatic image resolution and switching Docker contexts. The following commands use local files and Git objects only. None of the A2 commands calls a registry or a provider. Run from the checkout, outside the preserved directory.

```bash
set -eu
set +x
umask 077
cd "$(git rev-parse --show-toplevel)"
test -z "$(git status --porcelain)"
git log -1 --format='%H %s'
node --version
node --test test/ticket-97b3c-n8n.test.js test/ticket-97b3b-payments.test.js
node docs/TICKET-97B3C-N8N.cjs plan
```

Require source SHA-256s and exact static counts for Sales (263 nodes / 298 edges), legacy Checkout Sandbox (27 / 28) and WhatsApp Payments (20 / 20). The helper compares each original to the Git blob at the application pin, checks inactivity, node uniqueness, typed edges and ports, parses JavaScript without evaluating it, verifies both legacy exclusions, the Sales reservation, three literal events, the terminating wake branch, one idempotent Checkout POST, bounded Stripe reads, one-minute recovery schedules and the notice path. The historical offline tests exercise payment projection and legacy routing against synthetic inputs. A plan result provides source evidence only.

#### Historical only · A2 startup history and one-time retirement for the serialized runtime failure

The operator verified static workflows, A1 isolation, the cached image and creation of the dedicated A2 volume and container. Docker Desktop 29.8.0 rejected startup because compression was enabled with a single log file. The editor never started. Runtime, runner, installed Stripe checks and inactive imports remain pending. The corrected helper sets `--log-driver=local --log-opt max-size=4m --log-opt max-file=1 --log-opt compress=false` on each fresh A2 container. Docker defaults stay in place.

**Second attempt at `3781b5c` · HOLD.** The operator confirmed installed n8n `2.50.12`, its Node requirement `>=24.0.0`, bundled Node `v26.15.0` and an independent `n8n --version` with exit 0 and stdout `2.50.12`. The generated program omitted `execFileSync`. Its JavaScript exception was mislabeled as a timeout. The helper failed before approval of editor startup. Signature fixtures, catalog compatibility, inactive import and runtime health still need a fresh qualification.

**Retire only the second attempt after independent approval.** Archive the sanitized failure, both original creation identifiers and the operator's independent version evidence. Compare the identifiers below to that receipt. Verify the operator stopped at the version failure and never released the startup gate. This block supersedes the historical logging retirement instructions. It requires the gate shell to have exited on its own after its 600-second wait. If it is still waiting, allow it to finish. Hold for review on any other state, unexpected storage, name collision, competing Docker access, missing evidence or partial removal. Never stop a process, start this container or reuse this volume.

With the observer present and exclusive control of Docker Desktop, complete A2.0 at the approved correction and run this block once from the same clean checkout. Confirm each identifier separately.

```bash
python3 -I - <<'RETIRE_A2'
import os, re, runpy
from datetime import datetime, timedelta
from pathlib import Path

cid = '9abf847913be4d3c5cb0f3916eb93374ce0232fd7129e0a4428a9fe311f03990'
vol = 'wa97c_a2_f10dadd48e7acb9c4fd0c519'
image = 'docker.n8n.io/n8nio/n8n@sha256:c3bbd8f0b599f729a494b6110e82f37ea7c3e3853ead29987942e9d5f5ef8efc'
m = runpy.run_path('docs/TICKET-97B3C-MAC.py')
docker, inspect, require = m['docker'], m['inspect'], m['require']
require(not any(k.startswith('DOCKER_') for k in os.environ), 'clean terminal required')
require(m['run']('docker', 'context', 'show') == m['CONTEXT'], 'wrong context')
endpoint = docker('context', 'inspect', m['CONTEXT'], '--format', '{{.Endpoints.docker.Host}}')
require(endpoint == 'unix://' + str(Path.home() / '.docker/run/docker.sock'), 'wrong endpoint')
require(docker('version', '--format', '{{.Server.Version}}') == '29.8.0', 'wrong server')
image_id = inspect('image', image, 'Id')[0]

def volume_identity(consumer):
    name, labels, driver, options, created = inspect('volume', vol, 'Name Labels Driver Options CreatedAt')
    require(name == vol and labels.get(m['LABEL']) == vol and driver == 'local'
            and not options and created, 'volume identity mismatch')
    require(docker('ps', '-aq', '--no-trunc', '--filter', 'volume=' + vol) == consumer,
            'unexpected volume attachment')
    return labels, created

def check_lifetime(state):
    def instant(value):
        match = re.fullmatch(r'(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})', value)
        require(match, 'unexpected Docker timestamp')
        seconds, fraction, offset = match.groups()
        nanos = (fraction or '').ljust(9, '0')
        zone = '+00:00' if offset == 'Z' else offset
        # Python 3.9 accepts microseconds. Retain the remainder for the exact cutoff.
        return datetime.fromisoformat(seconds + '.' + nanos[:6] + zone), int(nanos[6:])

    start, start_ns = instant(state['StartedAt'])
    finish, finish_ns = instant(state['FinishedAt'])
    require((finish - start, finish_ns) >= (timedelta(seconds=600), start_ns), 'early exit')

def check_container():
    fields = 'Id Name Image Config.Labels State RestartCount HostConfig.NetworkMode HostConfig.LogConfig Mounts'
    actual, name, img, labels, state, restarts, network, log, mounts = inspect('container', cid, fields)
    require(actual == cid and name == '/' + vol and img == image_id and labels.get(m['LABEL']) == vol
            and network == 'none', 'wrong A2 container')
    require(state['Status'] == 'exited' and state['Pid'] == 0 and state['ExitCode'] == 1
            and not state['Running'] and not state['Restarting'] and not state['OOMKilled']
            and not state['Error'] and restarts == 0 and not state['StartedAt'].startswith('0001-'),
            'expected the expired A2 startup gate')
    check_lifetime(state)
    entry, gate = inspect('container', cid, 'Config.Entrypoint Config.Cmd')
    require(entry == ['/bin/sh'], 'unexpected entry point')
    require(gate == ['-ec', 'i=0; while [ "$i" -lt 600 ]; do if [ -f /tmp/a2-approved ]; then exec n8n start; fi; sleep 1; i=$((i+1)); done; exit 1'],
            'unexpected startup gate')
    opts = log['Config']
    require(log['Type'] == 'local' and opts['max-file'] == '1' and opts['max-size'] == '4m'
            and opts.get('compress') == 'false', 'unexpected log configuration')
    disk = [mount for mount in mounts if mount['Type'] != 'tmpfs']
    require(len(disk) == 1 and disk[0]['Type'] == 'volume' and disk[0]['Name'] == vol
            and disk[0]['Destination'] == '/home/node/.n8n', 'unexpected storage')

def confirm(target):
    with open('/dev/tty') as tty:
        print('Type the approved identifier to remove', target, flush=True)
        require(tty.readline().strip() == target, 'confirmation mismatch')

check_container()
original = volume_identity(cid)
confirm(cid)
check_container()
require(volume_identity(cid) == original, 'attached volume changed')
require(docker('container', 'rm', cid) == cid, 'container removal unconfirmed')
require(volume_identity('') == original, 'detached volume changed')
confirm(vol)
require(volume_identity('') == original, 'volume changed before removal')
require(docker('volume', 'rm', vol) == vol, 'volume removal unconfirmed')
print('Failed A2 pair retired. Hold for separate qualification approval.')
RETIRE_A2
```

Keep A1, Ticket 98KD, historical volumes, networks, images and Docker settings intact. Leave both gates off. **Historical retry only. Skip for the preserved editor.** Repeat A2.0 and the A2.1 image preflight from the reviewed checkout. Require the child-process regression to pass. Run `qualify` once with the same pinned image and record the new ID and volume. A collision requires review. Repeat `status` only for the new successful ID. Retain the new pair on either outcome.

The helper reports `version` for platform, empty storage and CLI/package checks, `signature` for the installed trigger and synthetic fixtures, `catalog` for installed node versions and `import` for staging, inactive CLI import and SQLite verification. Record the phase and sanitized reason. Only an actual `ETIMEDOUT` indicates a command timeout. Treat a failed import as potentially partial. Keep the gate closed and preserve evidence for review.

### A2.1 · Historical creation procedure · skip for the preserved editor

| Input | Required value |
|---|---|
| Docker Desktop | Local `desktop-linux`, server `29.8.0`, clean terminal with no Docker overrides |
| Cached artifact | `docker.n8n.io/n8nio/n8n@sha256:c3bbd8f0b599f729a494b6110e82f37ea7c3e3853ead29987942e9d5f5ef8efc` |
| Runtime | `linux/arm64`, CLI and installed package `2.50.12` |
| Existing run | `/private/tmp/wa97c.z592njb1` under local owner control, matching original IDs, labels, sole DB membership, unchanged isolation and no DB host mapping |
| New resources | One uniquely labeled `wa97c_a2_<random>` container and a fresh matching named volume at `/home/node/.n8n`. Temporary scratch is RAM-backed. Only the new editor writes its storage. |

**After explicit operator release of offline A2 only**, use these blocks one at a time from the same checkout. The first checks only the active local context, server and cached image identity. Compare the digest, OS and architecture to the table. An image ID is a separate identifier from the repository digest. If the cached digest cannot be resolved, hold for independent image review. No pull or fallback is included.

```bash
(
  set -eu
  test "$(docker context show)" = desktop-linux
  test "$(docker --context desktop-linux version --format '{{.Server.Version}}')" = 29.8.0
  image97='docker.n8n.io/n8nio/n8n@sha256:c3bbd8f0b599f729a494b6110e82f37ea7c3e3853ead29987942e9d5f5ef8efc'
  docker --context desktop-linux image inspect "$image97" \
    --format '{{.Id}} {{.Os}}/{{.Architecture}} {{json .RepoDigests}}'
)
```

**One fresh offline start.** The helper verifies local context, image and A1 isolation. It refuses existing A2 names and uses only the matching local image ID with `--pull=never`. It creates dedicated storage and one non-root, read-only-rootfs container with all capabilities dropped, no new privileges, restart disabled, `--network none`, no host bindings, no host mounts, no daemon socket and no forwarded credentials. The isolated editor generates its own encryption material in the fresh volume. Keep that volume private. There is no host UI or inbound tunnel. Diagnostic reporting, update checks, community installs and execution retention are disabled. The only HTTP probes run on the container’s own loopback. [Docker network none](https://docs.docker.com/engine/network/drivers/none/) · [n8n isolation](https://docs.n8n.io/hosting/configuration/configuration-examples/isolation/)

```bash
(
  set -eu
  set +x
  umask 077
  node docs/TICKET-97B3C-N8N.cjs qualify
)
```

Record the new volume name and full 64-character container ID privately. The startup gate keeps the editor stopped while the helper verifies the CLI and package versions, checks the installed Stripe implementation and node catalog, performs an inactive CLI import and checks the stored records. Only a clean inventory releases the editor process. Allow five minutes for the CLI stage and another 150 seconds for registration. A stage failure prints HOLD; the runner never repairs, retries the import, removes resources or reconnects the DB. Keep the failed A2 resources isolated for independent inspection. Never reuse the volume or attach internet access to debug a failure.

### A2.2 · Acceptance record

| Layer | Evidence required from this installed image |
|---|---|
| Runtime and isolation | Record packet head, image ID and repository digest, Linux arm64, actual CLI and package 2.50.12, bundled Node and base package revisions. Require a single local named disk, no published ports, no other network, only loopback, no restarts, and unchanged A1 identity and membership before and after. |
| Health | Require HTTP 200 and JSON status `ok` for editor `/healthz` and `/healthz/readiness` on 5678 and the task broker `/healthz` on 5679, all from inside the container. A healthy editor alone does not qualify the broker. [n8n health checks](https://docs.n8n.io/hosting/logging-monitoring/monitoring/) |
| JavaScript task runner | Require the JS registration log and the same live JS child and editor parent in two consecutive healthy samples, matching both PIDs and both start ticks. Record broker, registration and liveness independently of the version. The pinned Code nodes are JavaScript. Python runner qualification and actual job execution remain outside this test. Internal mode is a local qualification choice. [Runner configuration](https://docs.n8n.io/hosting/configuration/environment-variables/task-runners/) |
| Import | Require all 310 node types and versions to match the installed catalog, three inactive rows with no active version, every node disabled, intact projected parameters and connection graphs, zero credential bindings, empty static and pinned data, zero saved credentials, zero registered webhooks and zero executions. The checks run after CLI import and again after startup. A rejected import, dropped literal, schedule, link, silent version migration, retry, unexpected execution or provider reference is a hold. [CLI import](https://docs.n8n.io/hosting/cli-commands/) |
| Boundaries | Treat the terminal JSON as redacted evidence. Record only versions, source/module hashes, counts, option names, result categories, UTC time and masked run IDs. Keep logs, config, generated key, raw exports and full identifiers private. Require no provider, legacy, shared network or production change. |

Only inactive projections enter SQLite. Each gets a new workflow identity and fresh node/webhook IDs. All nodes are disabled and execution saves and retries are off. The complete worker’s parameters survive. The two larger controls retain graph structure and the Stripe triggers and immediate normalization guards. Other parameters are intentionally empty to avoid copying service destinations, prompts or historical account configuration. The helper strips credential references, error targets, previous IDs, pins, saved state and imported execution data. It never calls an activation command, starts a listener for a workflow or executes workflow JavaScript. The installed catalog, parse checks and SQLite round trip establish structural compatibility. They do not prove editor rendering, expression evaluation with items, task completion, SQL execution, checkout, delivery or live event registration. Never reuse these graph copies or their volume for a connected test.

### A2.3 · Stripe Trigger offline matrix

Record installed `stripeTrigger` type version, base package version, compiled-file hash, webhook acknowledgement mode, candidate API version, advertised options, missing options, registration-code result and fixture results. Inspect only the installed class from the image. The helper reads the method responsible for endpoint creation as text. It never invokes the registration, lookup or deletion methods. The fixture calls the installed event handler with synthetic in-memory request and response objects, random in-memory HMAC material and a fake static-data store. This runs no workflow, listens on no webhook and creates no provider state.

- Require an immediate POST acknowledgement description and a code path passing the event array to `enabled_events`, forwarding the configured API version and retaining the returned endpoint signing secret. The type selector may expose only `checkout.session.completed`. Record each async name independently: `checkout.session.async_payment_succeeded` and `checkout.session.async_payment_failed`.
- Distinguish four results: selector advertisement, actual handler filtering for signed literals, unchanged SQLite import round trip, and **unrun** Stripe endpoint acceptance. Both async literals must survive the worker import and match the installed handler. Missing dropdown options require a later catalog/subscription decision. The literal array test bypasses editor validation. A2 cannot establish that a save, expression, registration or restart will keep those events.
- With a configured signing secret, require valid HMACs over the timestamp and exact raw bytes for all three types, filtering of a signed unrelated type and HTTP 401 without workflow data for absent, wrong, hour-old and tampered signatures. Require the synthetic credential-only fallback to work with empty static data. Report the no-secret case separately. If an unsigned request is accepted with neither secret available, flag **UNVERIFIED INGESTION RISK** and hold ingress until a separately reviewed fail-closed signing control and real endpoint-secret persistence have been proven. A configured secret is mandatory for every future endpoint, even if the credential UI marks it optional.
- A2 left connected delivery and restart evidence open for B. The SQL-connected worker remains subject to separate review. Reconciliation must independently recover lost events. Never downgrade a signature requirement to work around an unsupported event option.

The tagged [Stripe Trigger](https://github.com/n8n-io/n8n/blob/n8n%402.50.12/packages/nodes-base/nodes/Stripe/StripeTrigger.node.ts), [signing helper](https://github.com/n8n-io/n8n/blob/n8n%402.50.12/packages/nodes-base/nodes/Stripe/StripeTriggerHelpers.ts) and [timestamp verifier](https://github.com/n8n-io/n8n/blob/n8n%402.50.12/packages/nodes-base/utils/webhook-signature-verification.ts) provide review expectations. Record the actual image observations independently. Stripe’s [raw-body requirement](https://docs.stripe.com/webhooks/signature) applies separately at the later TLS boundary.

**A2 closed.** Retain the private reports, digests and redacted observations. Preserve both environments, disabled workflows and both gates OFF. The native Trigger stays excluded. See [Stage B evidence](#stage-b-evidence) for the subsequent verified route.

## A3.1 · Offline implementation review · PASS

The A3.0 design and A3.1 implementation passed independent review. The following contract records the offline checkpoint. Preserve the A1 and A2 runs. Both commercial gates stay OFF. The A2 payment export is a historical qualification input with a native subscription and an ungated SQL wake. Exclude that export from transport qualification. The sole A3.1 target is **Dietavity Private Sandbox Wake (Ticket 97B.3C)**, generated with `node scripts/generate-ticket-97b3c-receiver.js`. It is inactive and ends after validation. It has no worker credentials, schedules, database connection or downstream execution.

### Offline contract

- Only `POST /sandbox/stripe/checkout` sees the 64 KiB raw parser. The exact opt-in is `WA97_STRIPE_INGRESS=sandbox`. Other values return 404. Unsupported media or compression returns 415, overflow returns 413. The ordinary 32 KiB and V4 1 MiB JSON parsers keep their existing paths and limits.
- One independently verified direct sandbox endpoint must supply `WA97_SANDBOX_SIGNING_SECRET` and `WA97_SANDBOX_ACCOUNT` as a single trusted binding. A missing account field relies on that endpoint's unique signing secret. A test event alone cannot identify the account. Bind the endpoint ID, version, URL and secret together in private storage before any later test. The SDK needs no API key. Missing or invalid configuration returns 503. Bad signatures or clock skew beyond 300 seconds in either direction return 401. Only test Event snapshots at `2026-07-29.dahlia` containing test Checkout Sessions and the three A3.0 types qualify. Malformed signed input returns 400.
- A single HTTPS POST to `https://n8n-wa97.internal/webhook/wa97-sandbox-wake` carries only `event_id`, `type` and `session_id`. The dedicated `WA97_SANDBOX_HANDOFF_TOKEN` is 32 random bytes encoded as lowercase hex. The receiver's Header Auth credential must require that exact value in `x-wa97-token` before Code runs. Bind it privately and redact that header at every hop. Require verifier-only network access, block test paths and bound the private body at the edge. Require HTTP 200 with the exact JSON acknowledgement `{"accepted":true}` within three seconds. Other replies and transport failures yield 503. Duplicates and reordered deliveries count independently. A receipt grants no entitlement.
- Run `node --test test/ticket-97b3c-ingress.test.js`. The synthetic sink counts hints in memory. The test executes the generated validation code and inspects the authentication configuration. Actual n8n credential enforcement, TLS identity and network isolation require later independent runtime evidence. A3.1 passed independent review and [A3.2](TICKET-97B3C-A32-LOCAL-TRANSPORT.md) passed local runtime qualification. B remains on HOLD.

## Private worker and connected sandbox plan

**Independent review HOLD.** The operator verified the [disconnected receiver](TICKET-97B3C-A32-LOCAL-TRANSPORT.md) at `8eba58a` with temporary OpenSSL 3.6.3 on PATH. Final evidence was `Transport checks complete 5 handoff attempts.` This exercised the installed credential check and the receiver-down path. B.3 subsequently qualified Stripe delivery to the disconnected receiver. The SQL-connected wake remains on hold.

The inactive [payment worker](../scripts/generate-ticket-97b3b-payments.js) shares the reviewed Header Auth webhook and exact three-field validator with the transport artifact. Its private branch forwards only the validated test Session ID to the parameterized wake RPC. An exact acceptance acknowledges successful processing even for a no-op. The native subscription is absent. Use just one private receiver per runtime.

The [atomic wake migration](../database/migrations/20261227_ticket_97b3c_atomic_wake.sql) follows the three A1 payment migrations on a **future fresh database only**. The same UPDATE requires the commercial episode predicate to be true, `app.wa_test_payments` to be exactly `on`, a matching test Session and an unleased eligible attempt. Only a future waiting poll or a closed OXXO voucher with no conflict and no pending poll can move forward. Repeated hints cannot advance an already due row. Scheduled claims and authoritative Stripe reads retain payment authority. Both gates stay OFF. The preserved A1 snapshot predates this guard. Never connect the worker to it.

### B · Historical provider procedure · closed

1. **Isolate.** After independent review and explicit network, provider and local publication approval, use a fresh disposable stack and a dedicated empty Stripe sandbox. Verify the direct account independently. Record both gates OFF. Use only the disconnected A3.2 receiver with fresh private Header Auth and verified private TLS. Exclude the worker, database access, API keys at ingress, legacy workflows and schedules. Allow public HTTPS POST only on the approved host at `/sandbox/stripe/checkout`. Require direct private denial, no redirects, exact original bytes, protected logs and default-deny egress. Any identity or routing mismatch blocks registration.
2. **Register once.** Have the authorized operator [create one actual sandbox webhook endpoint](https://docs.stripe.com/api/webhook_endpoints/create) for direct-account snapshot events. Use the sandbox console or `POST /v1/webhook_endpoints` with `connect=false`. Bind the precise HTTPS URL, API version `2026-07-29.dahlia` and exactly `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`. Read back the destination via `GET /v1/webhook_endpoints/{id}`. Verify the original endpoint ID, enabled status, account, URL, `livemode=false`, version and the exact event set. Stop on wildcard, version substitution, alternate listener or missing type. Bind that destination’s signing secret in the private persistent store to its account, endpoint ID, URL and secret version. Supply `WA97_SANDBOX_ACCOUNT` and `WA97_SANDBOX_SIGNING_SECRET` only to the verifier. Use a separate `WA97_SANDBOX_HANDOFF_TOKEN` for the private hop. Keep credentials out of exports, shell history, logs and evidence.
3. **Prove delivery.** After separately approved sandbox opt-in, use Stripe-originated test deliveries from that endpoint. For each type match a redacted [delivery record](https://docs.stripe.com/webhooks#view-event-deliveries) to one verified POST, one private acceptance and HTTP 200. Confirm unsigned, altered, stale and wrong-secret probes return 401 with zero handoffs. Prove a controlled private outage returns 503, restore it and observe provider retry. A manual resend is separate evidence. A type that requires creating a payment stays BLOCKED until separate payment approval. A sample payload or CLI relay cannot close that row.
4. **Prove persistence and stop.** Cold-restart the fresh verifier and receiver with the same protected storage. Independently read back the same registration and secret version. Repeat deliveries for all three types, private denial and invalid signatures. In the isolated verifier only, withhold the secret and require 503 with zero handoffs. Restore the original binding from storage, restart and verify genuine redelivery succeeds without re-registration or manual secret entry. Record masked endpoint and event aliases, UTC, versions, statuses, counts and both gates OFF. Close the temporary public route, retire only the newly approved destination and its bindings under the run’s cleanup authorization, and stop for review. Keep payment creation, worker activation, SQL access, messaging and gate enablement outside B.

## A3.0 · Stripe ingress decision · approved design record

**Historical design rationale.** Retain scheduled reconciliation as the recovery path even if ingress stays closed indefinitely. For a later sandbox transport test, prefer a single raw-body verification route in the existing Node/Express architecture, followed by one private authenticated n8n wake receiver. This is a proposed scope change to the reviewed native Trigger path. It needs independent approval before implementation. There is no new listener, tunnel, queue, database or proxy to provision at A3.0. If approved isolated hosting or enforceable egress controls are unavailable, keep ingress closed and report the missing control.

### What each option must prove

| Decision | Native Stripe Trigger with enforced signing | Minimal Node raw-body verifier (preferred) |
|---|---|---|
| Subscription | The pinned menu omits both asynchronous options. A2 established that literal event names can reach the handler offline. Only Stripe endpoint readback can establish the subscription. Test the literal array through import, save, publish, endpoint readback and restart. Try the evaluated array only in a separate reviewed copy. | The sandbox owner manages one explicit endpoint, separately from n8n publication. Its event list is independent of the selector. Replace only the wake trigger in a future generated sandbox worker with a private authenticated Webhook. |
| Missing signing material | A2 observed unsigned acceptance. Require an independent mandatory verifier **before** the Trigger or a reviewed, pinned fail-closed upstream correction. A downstream IF, startup check alone, credential label, IP allowlist or hidden URL cannot enforce this. | Verify each request before parsing, internal forwarding or database access. With no endpoint secret, fail readiness and refuse the request even after restart. |
| Persistence and access | Automatic registration returns a secret into node static data. Protect the editor DB, stable encryption key and any credential fallback. Treat static data as sensitive. Prove secret recovery for the same endpoint, including the existing-endpoint path. Hold on drift, lost state or conflicting sources. Native also needs scoped endpoint lifecycle permissions. | The verifier alone reads the endpoint secret from a persistent sandbox secret store. No Stripe API key at this boundary. n8n receives only a validated hint. A dedicated internal credential authenticates the hop. |
| Cost and residual risk | Keeps the generated graph if a suitable mandatory signing control already exists. Otherwise adds a second verifier while retaining registration, secret synchronization, selector and early-ack risks. | Adds one small handler, one private binding and tests. It avoids the generated Trigger’s optional verification path and endpoint-management key. n8n retains Checkout creation, polling, payment decisions and notices. |

**One owner, one destination.** For the recommended path keep the native subscription absent. Never run both paths in parallel or expose an alternate test URL. In a future approved generator revision, replace `Stripe Sandbox Wake` and map the authenticated minimal payload into the single existing `Wake Matching Session` branch. Keep the historical routes isolated. An independently reviewed native alternative must meet the same negative tests at its outermost boundary and forbid direct access to the Trigger. The native `onReceived` response can precede the SQL call.

**Subscription evidence.** A successful import preserves strings. A positive offline fixture shows that a handler can filter them. Neither proves subscription or delivery. Require a redacted comparison of the intended set, Stripe’s stored set and the per-type delivery results before and after restart. If the native path drops a value, keep it blocked. Completion alone can arrive while payment is pending. Record a completed-only experiment as partial coverage, never as asynchronous qualification. Polling remains available without a webhook.

### Approved receiver boundaries

1. **One public route.** Use an approved, separately isolated sandbox instance of the existing Node stack. Route only HTTPS POST on one exact sandbox hostname and path through the existing TLS edge. Limit request size, rate and duration. Disable body logging, caching, redirects, decompression and rewriting. Keep editor, API, broker, internal webhook and test paths unreachable from outside. The current [Express bootstrap](../server.js) installs [global JSON parsing](../lib/conversation-engine-v4/transport.js) early. A later route must receive a bounded raw Buffer before those parsers and reject unsupported encodings. Scope that change to the sandbox route. Never mount a production environment or give the handler ledger or Supabase access.
2. **Verify before use.** Prefer the official Stripe Node webhook verifier with the original bytes, `Stripe-Signature` and the exact endpoint’s signing secret. Review the dependency separately. Require a synchronized clock, a nonzero five-minute tolerance and an explicit future-skew bound. Missing, blank, unreadable or inconsistent secret configuration closes readiness and returns 503. Missing, malformed, stale, future, tampered or wrong-secret signatures return 401. Reject oversized or malformed bodies. Any verification error terminates the request before n8n, SQL, credential lookup for payments or event-driven work. Suppress raw exceptions, signatures, payloads and personal data.
3. **Constrain the signed event.** Pin a single direct-account sandbox destination, event format and API version. Require exactly `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `checkout.session.async_payment_failed` in the endpoint’s actual `enabled_events`. Reject wildcards. Require a test event, test Checkout Session, correct object kinds, bounded event and Session identifiers and expected version. Reject live, foreign, Connect, organization-context or unrelated input. Bind account identity to the independently checked endpoint and its unique secret. A direct account event may omit the account field. Do not trust a body or header to select the secret, account, key, callback or API host.
4. **Limit the private hop.** After verification, send only the event ID, allowed type and test Session ID to a fixed private n8n POST path. Use a separate high-entropy header credential over authenticated TLS, strip public auth headers, revalidate the schema and permit only the verifier as caller. Block direct access at the network and receiver. No bearer secrets in URLs. No general forwarder or raw event relay. Bound requests and replies. Return 2xx after private acceptance, 5xx on transient handoff failure. Acknowledgement proves transport only. During gates-off tests replace this hop with a private counting sink with zero SQL bindings. A valid synthetic receipt may acknowledge there, with zero ledger calls.
5. **Preserve authority.** The [review candidate](#private-worker-and-connected-sandbox-plan) applies both gates inside the wake UPDATE. Keep the RPC unreachable during transport-only B. Only the scheduled worker can reconcile provider evidence after a separate release.

Once separately enabled, the minute schedule claims due work independently of notifications. Keep the existing bounded Session, expanded line item, PaymentIntent, charge and paged Events reads, account/mode and reserved product/price/amount/currency/quantity checks, lease, idempotency and atomic session lock. A duplicate or reordered hint cannot grant access, create another Checkout, revoke access or send a message. Reject or ignore unknown Sessions. Verify later that retries cannot exhaust the polling budget. Demonstrate lost, early-acknowledged and dropped events via polling in C, including delayed voucher outcomes. Retain the existing review path for ambiguous evidence.

Keep endpoint administration with the sandbox operator. Restrict the scheduled worker to separately approved sandbox Checkout and evidence operations.

### Connectivity, credentials and restart

- Use a separately approved disposable checkout and isolated runtime with fresh storage, unique n8n encryption key, private administration and no shared secrets, data volumes, Docker socket or production configuration. Preserve A1 and A2 exactly. Deny public access to Node’s other routes. The verifier needs only private reachability to the receiver. No general outbound internet, host services, metadata, LAN, production, messaging or historical stacks. Neither preserved environment gains any route.
- Prefer existing controlled DNS, TLS termination and outbound filtering. Require a trusted certificate and chain, TLS 1.2+ on 443, an exact path allowlist and no redirects. Deny direct outbound IPv4 and IPv6 by default. Allow the separately authorized worker only verified TLS to `api.stripe.com:443` through enforced host and DNS controls. Reject IP literals, off-host pagination, DNS rebinding to private ranges, redirects and unrestricted proxy bypass. A URL constant or Docker bridge alone cannot enforce egress. Require a negative reachability transcript. If the local Mac lacks an approved isolated HTTPS path or enforcement point, stop for a routing decision.
- Verify the dedicated sandbox account independently. Use synthetic records and restricted test keys only. Prefer operator-owned endpoint provisioning and readback. Separate endpoint administration from later worker Checkout create/read, Events and Charges read and catalog read permissions. Verify actual minimum scopes and a denied-call case. No live keys, automatic escalation, refund write, shared credentials, Stripe CLI secret, messaging credentials or account-wide secret at ingress. Keep secrets out of exports, static fixtures, logs, process arguments, PRs and evidence.
- Bind the secret to the sandbox, exact endpoint ID, URL and key version in approved private storage. Preserve the same binding across a cold restart and replacement of the **future** runtime with its approved storage. Start closed until the binding is available. Separately protect n8n’s credential encryption key and private receiver credential. Verify persistence by signed challenges and rejection controls. On a recreated endpoint, close ingress and bind its new secret before reopening. For rotation allow only the explicitly approved brief overlap and prove old-secret rejection afterward. Revoke on leakage. Never repair missing material by bypassing verification.

### Staged operator decisions

| Stage | Separately authorized activity and evidence required to advance |
|---|---|
| **A3.0 · Reviewed** | Review the choice, threat boundaries, account owner, ingress and egress controls, evidence policy and stop conditions. Preserve both successful environments. No code, provisioning, credentials, connectivity, publication or registration. |
| **A3.1 · Offline implementation review** | Review the minimal adapter and generated private wake projection with synthetic bytes and a counting sink. Require empty, missing and unreadable secret, missing/bad header, wrong endpoint, stale/future, altered bytes, malformed object, unknown type, wrong account and live-mode cases to reach zero private calls and zero SQL. Prove rejection of direct private requests. Verify all three positive event fixtures, duplicates and reordering. |
| **A3.2 · Operator PASS** | Preserve the [loopback evidence](TICKET-97B3C-A32-LOCAL-TRANSPORT.md). Review the worker and migration independently before integrated use. |
| **B · Transport PASS** | Preserve [R4 and automatic retry evidence](#stage-b-evidence). Temporary ingress retired. |
| **C · Review HOLD** | [Minimal payment and entitlement proposal](#stage-c-review-scope). Integrated O4, refunds and release decisions remain open. |

The review draws on the following references. [Stripe delivery and verification](https://docs.stripe.com/webhooks), [signature handling](https://docs.stripe.com/webhooks/signature), [event types](https://docs.stripe.com/api/events/types), [endpoint configuration](https://docs.stripe.com/api/webhook_endpoints/create), [restricted API keys](https://docs.stripe.com/api/authentication), [n8n Stripe Trigger](https://docs.n8n.io/integrations/builtin/trigger-nodes/n8n-nodes-base.stripetrigger/) and [n8n encryption key](https://docs.n8n.io/hosting/configuration/configuration-examples/encryption-key/).

## Historical connected procedures · superseded by A3.0 · HOLD

**Archive only.** The remaining setup, credentials, publication, provider probes and teardown examples describe the earlier native-Trigger plan. They are outside the current operator handoff. In particular, binding the shared Stripe credential, exposing the n8n callback, publishing a worker with an empty queue or sending a valid fixture into the wake RPC would violate A3.0. Replace those steps in a separately reviewed implementation packet before any use. All integrated work must use fresh resources independent of A1 and A2.

| Boundary | Minimum later requirement |
|---|---|
| Editor | New volume and key, private MFA editor, loopback administration, one reviewed proxy hop if used. No host socket, shared volume or default credential. Deny all egress by default, including Desktop host services, historical stacks, LAN, metadata, production and all unreviewed hosts. |
| Stripe Trigger | One isolated Sandbox account verified against an independent account allowlist. A dedicated test key scoped to the endpoint lifecycle actually used by the pinned implementation (sandbox webhook endpoint read, create and delete). Signing secret is distinct from the API key. Require the exact endpoint's secret and a verified raw-body signature, a synchronized clock and rejection before any ledger write. No CLI relay secret, live key, wildcard listener or shared endpoint. |
| Transport | Inbound public HTTPS 443 on the one approved sandbox callback path only, preserving exact bytes and signature headers. Egress only through a reviewed path to `api.stripe.com:443` with controlled DNS. No editor, task broker, DB, n8n REST or test webhook path exposed to Stripe. Keep historical subscriptions detached. |
| Worker API | Separately scoped test credential for the same account. Checkout Session creation and retrieval including expanded line items, reads of Events and Charges, catalog verification via read-only Product and Price access. Refund authority stays with the owner. Require existing approved sandbox catalog facts and the pinned API version to be accepted before checkout. No additional accounts or production exports. |
| Ledger and messaging | Only the separately approved worker needs a direct internal DB path and restricted worker RPCs below. Stripe-only inspection needs neither messaging nor Sales roles. Hold Twilio credentials, staff allowlist, model credentials, PostgREST, private V4 and legacy test controls until their own case approvals. No bulk key, database admin or service-role credential in a payment worker. |

**Superseded.** The transport-only proof in B uses a disconnected sink. The payment worker and ledger bindings require separate C approval. Preserve A2 and skip the creation and binding examples below.

### Archived connected candidate · n8n 2.50.12

**HOLD.** These connected steps are outside A2 and may change the preserved resource set. They require a separate change decision. Resume only after separate review of a fresh editor network named `wa97c_editor_net` with sandbox-only outbound controls. The operator must first confirm the name is unused and provision that bridge with the run label under the approved network policy. Hold here if it is missing or unverified. Keep the DB exclusively on the internal bridge. The editor joins both bridges and publishes only its loopback UI. Require a locally cached operator-approved digest for this exact build. The old Ticket 96B template documents the isolation pattern but pins a different runtime. Start with an empty n8n home and separate internal SQLite store. Use the sandbox-only public HTTPS origin backed by the existing path-restricted reverse proxy. Keep editor access private. Expose only the registered webhook paths, preserve original bytes and signature headers, disable request logging and authenticate Twilio callbacks. Never expose the editor, REST API, test paths or database to the tunnel.

```bash
cd "$R"
read -rp 'Dedicated sandbox DNS name (no scheme): ' HOST97
[[ $HOST97 =~ ^[a-z0-9.-]+$ ]]
IMG97="docker.n8n.io/n8nio/n8n@sha256:c3bbd8f0b599f729a494b6110e82f37ea7c3e3853ead29987942e9d5f5ef8efc"
# Separate approval for this later stage includes a reviewed private egress route.
test "$(docker network inspect wa97c_editor_net --format '{{index .Labels "dietavity.wa97c.run"}}')" = "$RUN97"
test "$(docker network inspect wa97c_editor_net --format '{{len .Containers}}')" = 0
docker network inspect wa97c_editor_net --format '{{.Id}}' > "$R/editor-network.id"
docker image inspect "$IMG97" --format '{{.Id}}'
test "$(docker network inspect wa97c_net --format '{{.Id}}')" = "$(cat "$R/network.id")"
test "$(docker network inspect wa97c_net --format '{{len .Containers}}')" = 1
test "$(docker inspect "$DB_CONTAINER" --format '{{.State.Running}}')" = true
test -z "$(docker ps -aq --filter 'name=^/wa97c_engine$')"
test -z "$(docker volume ls -q --filter 'name=^wa97c_editor$')"
docker volume create --label "dietavity.wa97c.run=$RUN97" wa97c_editor
test "$(docker volume inspect wa97c_editor --format '{{index .Labels "dietavity.wa97c.run"}}')" = "$RUN97"
openssl rand -hex 32 > "$R/key"
printf 'N8N_ENCRYPTION_KEY=%s\n' "$(cat "$R/key")" > "$R/runtime.env"
docker run --pull=never -d --name wa97c_engine --label "dietavity.wa97c.run=$RUN97" --network "$(cat "$R/editor-network.id")" --env-file "$R/runtime.env" \
  -p 127.0.0.1:15678:5678 -v wa97c_editor:/home/node/.n8n \
  -e N8N_HOST="$HOST97" -e N8N_PROTOCOL=https -e WEBHOOK_URL="https://$HOST97/" \
  -e N8N_PROXY_HOPS=1 -e GENERIC_TIMEZONE=America/Mexico_City \
  -e N8N_DIAGNOSTICS_ENABLED=false -e N8N_BLOCK_ENV_ACCESS_IN_NODE=true \
  -e EXECUTIONS_DATA_SAVE_ON_SUCCESS=none -e EXECUTIONS_DATA_SAVE_ON_ERROR=none \
  -e EXECUTIONS_DATA_SAVE_MANUAL_EXECUTIONS=false -e EXECUTIONS_DATA_SAVE_ON_PROGRESS=false \
  "$IMG97"
ENGINE97=$(docker inspect --format '{{.Id}}' wa97c_engine)
test "$(docker inspect --format '{{index .Config.Labels "dietavity.wa97c.run"}}' "$ENGINE97")" = "$RUN97"
docker network connect "$(cat "$R/network.id")" "$ENGINE97"
test "$(docker network inspect wa97c_net --format '{{len .Containers}}')" = 2
test "$(docker inspect --format '{{len .NetworkSettings.Networks}}' "$DB_CONTAINER")" = 1
test -z "$(docker port "$DB_CONTAINER")"
test "$(docker port "$ENGINE97" 5678/tcp)" = 127.0.0.1:15678
docker exec "$ENGINE97" n8n --version
curl -fsS --retry 12 --retry-connrefused --retry-delay 3 http://127.0.0.1:15678/healthz
```

Require exactly 2.50.12, working task runners, synchronized UTC clocks and one trusted proxy hop for these settings. Use a private HTTPS editor route. Create a fresh local owner with MFA. If this runtime needs an external matching task runner or blocks outbound sandbox traffic, pause for infrastructure review. Keep execution saving disabled. Do not log raw Stripe expansions, provider errors with bodies or webhook secrets.

### Sandbox credentials and PostgreSQL configuration

**Required secrets and their owners.** The Stripe sandbox owner supplies the sandbox key and inspects the signing secret of the endpoint created by n8n. The Twilio subaccount owner supplies the subaccount SID, its own token, isolated sandbox sender and consenting recipient. The local DBA supplies the local passwords, one-time catalog mapping and separate owner login. The V4 operator supplies the sandbox-only HTTP header and any required service bindings. Discard any credential whose account, mode or permission set cannot be independently verified. Stripe product and price identifiers are public catalog references, yet both must be rechecked through the authenticated sandbox API. Store confidential values only in the approved local credential vault.

1. Prepare one Stripe **sandbox** Product named `WA90 qualification <run>`, one active one-time Price, currency `mxn`, unit amount **49900** centavos ($499 MXN), no tiers, automatic renewal, trial, coupon, shipping, add-on or extra tax. Use a dedicated Price distinct from all 28-day and subscription Prices. Enable card and OXXO only in the authorized sandbox. Use a private HTTPS success page with no fulfillment, redirect into the historical portal, login or payment side effects. The worker uses `mode=payment`, one unit, `wa90:<attempt UUID>` and attempt/product markers on Session and intent. The browser return is never proof of payment.
2. Prefer existing isolated resources. If absent, have the authorized sandbox administrator provision them **after approval** through the sandbox Dashboard. No resource creation or activation is part of the local preparation gate. Obtain the approved account ID independently. In a later authorized terminal, use this GET-only catalog check. Require effective endpoint permissions for sandbox webhook creation/read/delete, Checkout create/retrieve, Price and Product reads, Events list, and expanded intents, charges and refunds. Keep refunds with the owner. Reject a live key even if a credential display name says sandbox.

Run the [catalog preflight](#1--verify-the-offer-in-the-catalog) again in this disposable terminal after separate provider approval. It must set `ACCOUNT97`, `PRODUCT97`, `PRICE97`, `SUCCESS97` and `K97` for this exact sandbox and return three true results. Remove the key from the shell once the last approved read is complete.

3. Configure database-scoped roles only in this scratch cluster. At the password prompts use different vault-generated one-run values. Put no secrets in the workflow, history or the transcript. The worker receives only the service RPCs. The Sales clone needs the reviewed sandbox Sales DB role and private V4 dependencies, separate from the worker. Use the dedicated Supabase service role's backend permissions on this empty cluster only. Only the disposable function owner can attest refunds. Keep the worker on a direct connection, with no transaction pooler stripping settings.

```bash
db97 -i -v price="$PRICE97" -v product="$PRODUCT97" -v dest="$SUCCESS97" <<'SQL'
DO $$ BEGIN
  IF current_database()<>'wa97c_sandbox' OR EXISTS (SELECT 1 FROM public.wa_checkout_attempts)
    THEN RAISE EXCEPTION 'not an empty qualification database'; END IF;
END $$;
CREATE ROLE wa97c_worker LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE wa97c_sales LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE;
GRANT service_role TO wa97c_sales;
GRANT USAGE ON SCHEMA public TO wa97c_worker;
GRANT EXECUTE ON FUNCTION public.wake_wa_checkout(text),public.claim_wa_checkout(),
  public.record_wa_checkout(uuid,uuid,jsonb),public.claim_wa_notice(),
  public.finish_wa_notice(uuid,text) TO wa97c_worker;
ALTER DATABASE wa97c_sandbox SET app.wa97c_disposable TO 'wa97c';
ALTER DATABASE wa97c_sandbox SET app.wa_test_price TO :'price';
ALTER DATABASE wa97c_sandbox SET app.wa_test_product TO :'product';
ALTER DATABASE wa97c_sandbox SET app.wa_test_success_url TO :'dest';
ALTER DATABASE wa97c_sandbox SET app.wa_test_payments TO 'off';
ALTER DATABASE wa97c_sandbox SET app.dietavity_commercial_episode_enabled TO 'off';
SQL
db97 -it -c '\password wa97c_worker'
db97 -it -c '\password wa97c_sales'
```

Reconnect. Check both n8n roles with a temporary **read-only** Postgres query in the editor. Require the expected role, database, catalog values (compare privately), both flags off, and `false` for all three privileges. A role with Supabase default grants to the attempt table or the refund functions is a blocker.

```sql
SELECT current_user,current_database(),current_setting('app.dietavity_commercial_episode_enabled',true) AS episode,
 current_setting('app.wa_test_payments',true) AS payments,
 current_setting('app.wa_test_product',true) AS product,
 current_setting('app.wa_test_price',true) AS price,
 current_setting('app.wa_test_success_url',true) AS destination,
 has_table_privilege(current_user,'public.wa_checkout_attempts','SELECT') AS ledger_read,
 has_function_privilege(current_user,'public.owner_wa_refund(uuid,uuid)','EXECUTE') AS owner_call,
 has_function_privilege(current_user,'public.apply_wa_full_refund(public.wa_checkout_attempts,text)','EXECUTE') AS private_call;
```

### Isolation handoff

Check the container list and `docker network inspect wa97c_net`. The two members in this separately authorized A3 design would be the retained DB and a new integrated editor. This is never the A2 editor. Keep the private V4 route and dedicated TLS proxy on the separately reviewed editor side. Require exactly one editor-side member and verify the DB has only its original internal network. Keep the sandbox sender, account and tester in a sealed recipient register. Start with provider outbound egress denied. Map the existing proxy's disposable hostname to loopback 15678 and a fresh private success route. The sandbox callback success URL should return a static receipt-in-progress page. It must never allocate access, accept a customer ID or route to the historical site.

The standalone Supabase Postgres container supplies PostgreSQL rather than a running REST stack. For Sales paths that use Supabase HTTP, require the existing isolated PostgREST/private V4 services explicitly connected to **this same** restored DB with fresh keys. Verify a sandbox-only, non-sensitive probe from both before admitting ingress. Do not point the API at any CLI default database. If the reviewed sandbox services are unavailable, stop the affected E2E cases. A successful worker import does not qualify Sales ingress.

Worker SQL needs the five granted routines; the sales role separately needs `reserve_wa_checkout`, access reads, the canonical claim and finalize routines and the existing Sales ledger permissions. Check effective access with `has_function_privilege` using each n8n login. If Sales cannot read the reviewed access state or execute the reservations, resolve that as a sandbox binding discrepancy. Never substitute a global superuser. Ensure actual n8n execution settings match the credential probes. Stored credentials in this editor must all be new and disposable.

### A3 · Later connected copies and bindings, still inactive

These are the three reviewed artifacts in `n8n/`. The two legacy routes are isolation controls. The new worker is the **only** WA90 Stripe and delivery worker. Never run a 24A Checkout as the new purchase. Record file digests, node versions, environment differences and copied node names. Run this offline before importing through **Workflows → Import from file** in the fresh editor. This creates three inert local copies and removes imported identity, pinned data, original credentials and error-workflow routing. Node expressions, HTTP endpoints and literal recipients still require review.

```bash
cd "$R"
mkdir imports
node <<'JS'
const fs=require('node:fs'),crypto=require('node:crypto');
for(const f of ['Dietavity Sales Engine (Ticket 10)','Dietavity Stripe Checkout Sandbox','Dietavity WhatsApp Payments (Ticket 97B.3B)']) {
  const raw=fs.readFileSync('n8n/'+f+'.json'), w=JSON.parse(raw);
  if(w.active!==false) throw Error('active source');
  console.log(f,crypto.createHash('sha256').update(raw).digest('hex'));
  for(const k of ['id','versionId','activeVersionId','staticData','pinData','meta','tags','shared']) delete w[k];
  delete w.settings.errorWorkflow;
  for(const n of w.nodes){
    delete n.credentials;
    if(n.webhookId) n.webhookId=crypto.randomUUID();
  }
  w.name='WA97C '+w.name;
  fs.writeFileSync('imports/'+f+'.json',JSON.stringify(w,null,2));
}
JS
```

**Binding sequence**

1. Bind only the disposable credentials below. In **Credentials** create them anew. PostgreSQL host is `wa97c-db`, port `55432`, database `wa97c_sandbox`. Require a private Docker network, direct connections and TLS where configured. Never grant the worker administrator, role-switching, customer table or owner refund access. Test both connections after reconnecting. No default credential selection, imported IDs, fallback error destinations or manual retries.
2. Import **Dietavity Stripe Checkout Sandbox** first. Keep unpublished. Use the sandbox PostgreSQL/Supabase, Twilio and Stripe bindings if needed for an independently isolated historical test. Disconnect the manual creation and legacy fulfillment branches. Check the negative-control credential (the old POST references `STRIPE_TEST_API_KEY`) and the legacy Price in [Ticket 24A](TICKET-24A-STRIPE-SANDBOX.md). Leave that POST disconnected. Never map its historical Price to the 90-day item.
3. Import **Dietavity Sales Engine (Ticket 10)** second. Bind the isolated Sales role and dedicated sandbox Supabase, Twilio, Stripe, model and private header credentials as applicable. Replace every private address, sender, hard-coded API URL, error destination, fallback and account reference in the copy. Use a sandbox-only private V4 instance with the matching 97B.2B contract and synthetic data. Check both normal and recovery URLs. Remove unused triggers and their connections in the working copy. Keep the Stripe, program, cancellation, reminder, scheduling and setup branches unreachable. Retain a separate inactive copy for legacy event tests. Never route to a production backend, legacy Price, setup service or a second model classifier. Confirm **Read V4 Commercial Episode Access** receives the session, user or null, inbound UUID and current execution owner, and calls `reserve_wa_checkout` before generation.
4. Import **Dietavity WhatsApp Payments (Ticket 97B.3B)** last. Bind every Postgres node to `wa97c_worker`, **Stripe Sandbox Wake**, **Create Checkout**, **Read Checkout**, **Read Success Events** to the same sandbox Stripe account, and **Send Notice** to the isolated Twilio credential. Check linked-item expressions, both schedule triggers, HTTP timeout 20 seconds, expanded lines on create and retrieve, event cursor and no automatic send retry. Keep execution and manual payload saving off. Verify the endpoint API version copied from **Stripe Sandbox Wake** is accepted by the sandbox. No silent version changes.
5. Before exposing a webhook, review every enabled node and every connection, including branches using HTTP Basic/Bearer or an expression. Remove all pin data, foreign workflow references and dead-end notifications. Restrict network egress. Confirm the n8n error handler can never send to historical operations channels. Save, re-export and review the sanitized graph. Any deviation beyond sandbox routing, identity controls, transport tests and credential binding needs review. Record exact changes privately.

**The only permitted WhatsApp destination** is the consenting staff member's normalized E.164 number. Use the [Twilio WhatsApp Sandbox](https://www.twilio.com/docs/whatsapp/sandbox) in the isolated subaccount. After messaging approval, the staff member sends the console's join phrase to that Sandbox and starts a new inbound conversation. Confirm current membership and sender in the console. Keep the From sender and To recipient distinct. Check the 24-hour service window before every free-form send. Do not assume joining alone provides a fresh application inbound.

- Incoming Message → Authorize Production WhatsApp Recipient checks **To**, the sender owned by the business. That check alone does not restrict customers. In the isolated import, replace its expected destination lookup with the literal sandbox sender, retain its checks, and add a strict allowlist immediately after it, before any persistence. Require a valid Twilio signature over the exact callback, the sandbox account SID, `whatsapp:<sandbox sender>` and `whatsapp:<authorized tester>` as the exact To and From. Drop missing, mixed or disallowed batches. Verify a wrong signature and a different synthetic sender produce zero messages without contacting another person. If verified ingress is unavailable, mark inbound E2E blocked.
- Limit every reachable WhatsApp send in both graphs to the exact approved From/To pair. For **Send Notice**, the source reads `$env.WA_TEST_TWILIO_FROM`. With environment access blocked, bind a sandbox-only literal sender in the private copy. Keep `toWhatsapp=true`, use raw E.164 and verify the node adds the prefix once. Use a fail-closed To expression in the copy, substituting only the authorized test identity: `={{ $json.session_id === '+<approved digits>' ? $json.session_id : '' }}`. Validate it offline. Hardwire **no fallback recipient**. Verify every other reachable send has equivalent guards; disable nonessential sends. Keep Twilio credentials out of environment expressions. Record these sandbox edits as differences from the pinned import.
- Bind exactly one incoming Twilio subscription to the isolated sender. Check Twilio's actual event route and enforce ingress verification. Keep all other editor workflows inactive. No shared WhatsApp service, recovery poller, reminder, global error sink or production recipient. No setup or historical delivery path can run even when Stripe broadcasts to multiple endpoints.

**STOP for preparation review.** The following tests require explicit separate sandbox authorization. Record account aliases, workflow versions, permitted paths, approvers, test recipient consent and expiry privately. Recheck both gates off before endpoint qualification. No workflow should have received any provider callback yet.

**Preparation checklist for the reviewer**

- [ ] Checkout and database are disposable and contain synthetic data only. Secrets, networks, accounts and staff consent were reviewed out of band.
- [ ] Both commercial and payment gates remain off. The templates are unpublished and both historical entry points are isolated.
- [ ] The three reviewed payment migrations, catalog preflight, role checks and SQL evidence file have a recorded owner and test date.
- [ ] O4 has an assigned independent reviewer. Every provider-dependent row is still unrun.
- [ ] Provider registration and test delivery have their own written authorization. Until signed, stop here.

## B · Historical native Trigger probes · superseded and blocked

**Do not execute this archived procedure.** The original plan proposed publishing the worker with an empty queue and both gates off. The A3.0 design requires a disconnected sink and independent authorization instead. n8n's “production URL” label means the persistent registered webhook path **of this isolated instance**. Never use a customer hostname, test listener, Stripe CLI forwarding secret or a shared endpoint. The node owns its webhook registration. Do not manually create a parallel endpoint. Restrict access to the exact HTTPS route at the sandbox gateway.

1. First try the literal JSON event array. Check the imported, saved and published JSON, the actual endpoint created by the node and the test account's subscription after restart. In a separate run, unpublish and verify removal of the first endpoint, then test an expression returning the same array. Use exactly:
   `={{ ['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed'] }}`.
   Record any UI validation loss or rejected registration. A rendered expression is insufficient. If custom values disappear, qualify the completed-only fallback and loss recovery separately. Mark custom subscription **unsupported**. A callback that acknowledges and filters out the event does not count.
2. Copy the private sandbox endpoint ID and its registered URL from the isolated console. This GET check requires the test account from A1. Confirm the exact account, one worker endpoint, three enabled events, expected API version and persistent webhook URL. No wildcards, duplicate subscriptions or subscriptions to an existing merchant destination.

```bash
read -rp 'Worker sandbox endpoint ID: ' EP97
read -rp 'Registered sandbox production-path URL: ' HOOK97
[[ $EP97 =~ ^we_[A-Za-z0-9]+$ && $HOOK97 == "https://$HOST97/webhook/"* ]]
stripe_read "webhook_endpoints/$EP97" | jq -e --arg u "$HOOK97" '
 .livemode==false and .url==$u and .status=="enabled" and
 (.enabled_events|sort)==(["checkout.session.completed","checkout.session.async_payment_succeeded",
 "checkout.session.async_payment_failed"]|sort)'
```

3. Verify signing **before** creating a payment. n8n 2.50.12 Stripe Trigger stores the endpoint secret in node static data. Its helper can return true when both the static secret and fallback credential secret are absent. A credential name, the Trigger's presence and a 2xx alone prove nothing. Run these probes with a synthetic **unmatched** Session ID. Keep the signing key out of arguments and logs. The local secret is the sandbox endpoint's own signing secret from Workbench. Use HTTPS without redirects and have an observer verify the Trigger itself handles the request rather than a proxy supplying the result.

```bash
read -rsp 'Endpoint signing secret: ' SIGN97; echo
[[ $SIGN97 == whsec_* ]]
probe97() {
  local ts sig raw supplied expected code
  ts=$(date +%s)
  raw='{"id":"evt_Qualification","livemode":false,"type":"checkout.session.completed","data":{"object":{"id":"cs_test_Qualification"}}}'
  if [[ $1 == stale ]]; then ts=$((ts-900)); fi
  sig=$(printf '%s' "$SIGN97" | node -e '
    const c=require("crypto"),k=require("fs").readFileSync(0);
    process.stdout.write(c.createHmac("sha256",k).update(process.argv[1]+"."+process.argv[2]).digest("hex"))
  ' "$ts" "$raw")
  supplied="t=$ts,v1=$sig"; expected=401
  case "$1" in
    missing) supplied='' ;;
    bad) supplied="t=$ts,v1=bad" ;;
    altered) raw="$raw " ;;
    stale) : ;;
    valid) expected=2 ;;
    *) return 1 ;;
  esac
  code=$(printf 'header = "Stripe-Signature: %s"\n' "$supplied" |
    curl -qsS --config - --max-time 15 -o /dev/null -w '%{http_code}' \
      -H 'Content-Type: application/json' --data-binary "$raw" "$HOOK97")
  printf '%s %s\n' "$1" "$code"
  [[ $code == "$expected"* ]]
}
for variant in missing bad altered stale valid; do probe97 "$variant"; done
docker restart "$ENGINE97"
curl -fsS --retry 12 --retry-connrefused --retry-delay 3 http://127.0.0.1:15678/healthz
for variant in missing bad altered stale valid; do probe97 "$variant"; done
unset SIGN97
```

Require HTTP 401 **and zero wake executions** for each invalid input. The freshly signed probe must return 2xx and reach **Wake Matching Session** once without reserving anything. Use local node counters or a private observer with payload recording off. A timeout, 404 or proxy rejection is inconclusive. Check the same endpoint and secret survive restart. Use actual Stripe redelivery for the positive provider case later. A new endpoint needs a fresh secret and a repeat of this gate.

4. Confirm actual Stripe deliveries for completed, asynchronous success and asynchronous failure using the matched Sessions below. Correlate redacted event tags and wake execution times. The trigger acknowledges `onReceived` before PostgreSQL. Only `wake_wa_checkout` advances polling of a recognized waiting Session. A signed synthetic success, browser redirect or event for an unknown Session must grant nothing. No alternate webhook endpoint or policy bypass.

## Stage C review scope

**Decision requested:** approve the following limited sandbox scope for planning. Execution requires separate authorization. Keep both gates OFF. Retain the disabled Stripe destination and closed public route. Use the existing scheduled worker for payment reads. Record connected wake coverage separately as pending.

**Entry.** Pin the reviewed application and inactive workflows. Require independent review of the atomic wake migration and worker, a fresh disposable database with all four payment migrations in order, isolated test credentials, one approved staff recipient, a message cap and an observer. Exclude the preserved A1/A2 stack. Verify both gates OFF and zero case rows before handoff. Any future permission to enable both gates must name the disposable sandbox and stop time.

| Case | Minimum integrated evidence after authorization |
|---|---|
| Card decline then success | After an accepted offer, verify “ok” creates no attempt. Use a fresh explicit order. Replay the inbound SID and require one attempt, one payable Session and one link. Decline yields zero grants and confirmations. Pay the same eligible Checkout once. Require the paid evidence below. |
| Delayed OXXO | Observe a complete unpaid voucher through an authenticated poll. Require zero access and confirmations and block a second payable link. Observe settlement through scheduled reads and apply the same paid checks. |
| Terminal OXXO and O4 | Reuse the recorded provider findings. On a fresh integrated case require complete failure history, no funds or pending action and scheduled closure as `oxxo_expired`. Measure eligibility from terminal evidence within a pre-agreed limit (20-minute poll plus bounded queue lag). Only a fresh explicit order by the same identity may create one replacement. Replay its inbound, pay once and verify only the replacement grants access. |

**Paid checks.** Match the reserved owner, test Product and Price, quantity one, 49,900 centavos ($499 MXN), paid Session, succeeded intent, captured charge and matching authenticated success event. Compare the provider timestamp with database activation. Require one `paid_90_day` grant lasting 2,160 hours from activation, `paid_active=true` for the intended identity and false for an unrelated control, one canonical confirmation with sandbox acceptance and zero legacy writes. Compare counts and timestamps after further worker ticks. A redirect or webhook alone cannot grant access.

**Exit.** Use the [read-only evidence query](TICKET-97B3C-EVIDENCE.sql) and redacted provider observations before and after each transition. Stop on ambiguous evidence, duplicate effects, routing drift or manual state repair. Record PASS, FAIL or BLOCKED per case, restore both sandbox gates to OFF, verify isolation and hand off evidence. The wider matrix below tracks remaining release checks, including refunds, delivery exceptions and connected recovery. A Stage C subset pass grants no rollout authority.

## C · Full paid journey and exception matrix · HOLD

**Stop here without separate written approval for a sandbox payment exercise.** Before publication have the authorized DBA independently attest the isolated database identity, reviewed account, product and sender, the two sandbox-only settings and a time-limited authorization. The reviewed code requires `app.dietavity_commercial_episode_enabled` and `app.wa_test_payments` both equal to `on` on their respective backend connections. No command in this packet turns either gate on. Reconnect and repeat the role query. If either required setting is missing, leave the case blocked. Never enable a global default, reuse a checkout from another account, or fake a leased inbound to circumvent the gate.

For a subsequently approved case, qualify the worker first, then publish only the guarded **Incoming Message** route of the isolated Sales copy. Use exactly one worker. Keep the historical clones inactive. Record schedule lag and provider times in UTC. Allow two minutes per ready job on an otherwise empty queue. Confirm sandbox-only outbound routing with a local dry evaluation before enabling WhatsApp delivery. If credential remapping, verified ingress or the private V4 route is unavailable, label the run as component-only.

### Take evidence before and after each transition

Capture UTC timestamps at request, reservation, provider acceptance, settlement, activation, confirmation and revocation. Assign each case a private alias and record the eight-character local attempt tag separately. Track Stripe mode, linked account, enabled payment methods, unit amount and Checkout status directly in Workbench. Use the [local time and signature behavior of Stripe webhooks](https://docs.stripe.com/webhooks/signature) when investigating drift. A provider request log may include a Checkout URL even in test mode. Inspect it only inside the private console.

Keep the [read-only SQL](TICKET-97B3C-EVIDENCE.sql) copied during A1 alongside the pinned export. It executes in one read-only repeatable snapshot. It emits short attempt tags, flags, counts and UTC timestamps. It never calls a claim, wake, dispatch, reservation or refund routine. Use the same direct observer connection throughout, outside pooled n8n sessions. Check expected counts explicitly. An empty ledger after a successful payment is a failure even if no exception rows appear.

```bash
evidence97() {
  [[ $1 =~ ^[A-Za-z0-9_-]+$ && $PGDATABASE == wa97c_sandbox && $PGHOST == 127.0.0.1 && $PGPORT == 55432 ]] || return 1
  db97 -i -c 'SET default_transaction_read_only=on' -f - < "$R/evidence.sql" > "$R/$1.txt"
}
legacy97() {
  [[ $1 =~ ^[A-Za-z0-9_-]+$ && $PGDATABASE == wa97c_sandbox && $PGHOST == 127.0.0.1 && $PGPORT == 55432 ]] || return 1
  db97 -i -qAt > "$R/$1.legacy" <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT 'purchases', count(*),bit_xor(hashtextextended(ctid::text||xmin::text,17)) FROM public.purchases
UNION ALL SELECT 'programs',count(*),bit_xor(hashtextextended(ctid::text||xmin::text,17)) FROM public.programs
UNION ALL SELECT 'subscriptions',count(*),bit_xor(hashtextextended(ctid::text||xmin::text,17)) FROM public.subscriptions
UNION ALL SELECT 'meal_plans',count(*),bit_xor(hashtextextended(ctid::text||xmin::text,17)) FROM public.meal_plans
UNION ALL SELECT 'onboarding',count(*),bit_xor(hashtextextended(ctid::text||xmin::text,17)) FROM public.onboarding_sessions
UNION ALL SELECT 'users',count(*),bit_xor(hashtextextended(ctid::text||xmin::text,17)) FROM public.users
ORDER BY 1;
SELECT count(*) FROM public.messages WHERE direction='outbound'
 AND message_kind IN ('setup_link','welcome','legacy_cancellation');
COMMIT;
SQL
}
evidence97 empty
legacy97 before
```

On a completely fresh run require zero attempts, unsafe rows, orphan grants and duplicate exceptions. Rebaseline historical fingerprints **after** test identity creation and conversational preparation, immediately before checkout. Freeze all unrelated writers. Run `evidence97 card_paid`, `legacy97 after`, and `diff -u "$R/before.legacy" "$R/after.legacy"` for each case with unique labels. Investigate any change, including same-count updates. Also inspect the isolated Stripe account for exactly one intended payment, zero subscriptions and no new recurring invoices. Compare Twilio evidence with the ledger. PostgreSQL acceptance with a provider SID proves submission. Actual delivery requires the matching Twilio result and the staff device. Do not copy payment links, customer identifiers, request bodies, SIDs, provider payloads or voucher details into review evidence.

| Checkpoint | Required observations |
|---|---|
| Authorized | One new attempt, no entitlement or paid confirmation. Link count starts at zero. |
| Open | `waiting`, test Session bound, one link for the authorized inbound. Each link must be canonical and request-bound. |
| Unpaid, failed or expired | No activation, matching grant or paid confirmation. V4 access stays unpaid for an otherwise unentitled identity. |
| Paid | One `paid` row, authenticated intent, charge and success event. `grant_ok`, canonical and bound are true. One active grant, paid access true, 2,160 hours from **database activation**, earlier or equal Stripe success recorded separately. One confirmation once the notice scheduler runs. Recheck access with a new independent food request. |
| Full refund | Paid history retained. The same grant becomes revoked at the ledger refund instant. No second grant or confirmation. Access becomes false unless a separate grant qualifies. Compare every unrelated entitlement before and after. |

The observer can check the gates, test attempt, exact amounts and immutable provider bindings privately by comparing the sandbox Dashboard with the ledger. Use a UUID from the local console only. Enter the UUID at the prompt; never put a phone number or private URL into an assertion.

```sql
BEGIN READ ONLY;
\prompt 'Attempt UUID: ' aid
SELECT a.phase,a.method,a.live,a.activated_at,a.stripe_succeeded_at,
       a.price_id=current_setting('app.wa_test_price',true) AS expected_price,
       a.product_id=current_setting('app.wa_test_product',true) AS expected_product,
       a.checkout_id LIKE 'cs_test_%' AS test_session,a.intent_id IS NOT NULL AS has_intent,
       a.charge_id IS NOT NULL AS has_charge,a.success_event IS NOT NULL AS matched_event,
       a.refunded_at,a.refund_reference IS NOT NULL AS refund_recorded,
       a.link_request IS NOT NULL AS recovery_requested,a.tries,a.due_at,
       a.lease IS NOT NULL AS claimed,a.payment_deadline,a.review_reason,
       a.confirmation_state,a.event_cursor IS NOT NULL AS more_events,
       c.initial_offer_state,c.free_consumed_at IS NOT NULL AS free_consumed,
       s.paid_active
FROM public.wa_checkout_attempts a
JOIN public.conversation_commercial_access c USING(session_id)
CROSS JOIN LATERAL public.read_conversation_commercial_episode(a.session_id,a.user_id) s
WHERE a.id=:'aid'::uuid;
SELECT g.kind,g.status,g.starts_at,g.ends_at,g.revoked_at,
       g.source_reference='wa90:'||a.id AS targeted
FROM public.wa_checkout_attempts a JOIN public.commercial_entitlements g
  ON g.session_id=a.session_id OR (a.user_id IS NOT NULL AND g.user_id=a.user_id)
WHERE a.id=:'aid'::uuid ORDER BY g.starts_at;
SELECT m.metadata->>'wa_notice' AS notice,m.delivery_status,
       m.metadata ? 'wa_claimed' AS claimed,m.provider_message_sid IS NOT NULL AS provider_ack,
       m.metadata->>'wa_delivery' AS disposition,count(*) AS n
FROM public.messages m WHERE m.metadata->>'wa_attempt'=:'aid'
GROUP BY 1,2,3,4,5 ORDER BY 1,2;
COMMIT;
```

With the full snapshot also verify the commercial worker has no direct attempt table privileges and cannot call either privileged refund function. Never use privileged `record_wa_checkout` as an assertion. The real catalog, 49900 MXN minor units, quantity one, status, metadata and `livemode=false` on every object must be verified at Stripe as well. The application ledger does not store a separate amount-total column.

### Stop conditions on the initial payment read

An open Session must use test mode, a matching opaque attempt, a Stripe Checkout HTTPS host, at least two minutes of URL life, no attached intent, one server-chosen Price and Product, exactly one unit, no recurring plan and MXN 49,900 minor units. A second price with the same total must fail the item check. Require an actual `cs_test_` URL bound to the ledger. A coupon, surcharge, stale user, suppressed identity, reservation mismatch or recipient drift invalidates the exercise. A request for a fresh URL does not authorize a second payable Session.

### Close the race between reads and sends

For the lost-create-response drill, pause the sandbox worker between **Create Checkout** and **Commit Stripe Evidence** using a sandbox-only fault copy. Never edit a production node. Have the observer verify one POST in Stripe before interrupting execution. Wait for the two-minute lease to lapse. Require the same attempt and Stripe idempotency key, same test Session and a single ledger link. Check Stripe request logs for test mode and redacted timing only. Never rerun the POST manually. A stale lease must fail to commit. Stop the test before its 20-hour limit if the Session cannot be recovered.

### Start each case with a real authorized turn

Use the staff phone to request a new, ordinary food decision in Spanish. Complete the first free episode through the Sales graph. Require accepted free guidance, `free_consumed` true and exactly one accepted versioned offer ending **“¿Quieres que te envíe el enlace de pago?”**. Verify that the paid SKU is 90 days at $499 MXN, one payment, with no automatic renewal. Use a new isolated identity or database for each independent initial-offer case.

- **Authorization.** Reply immediately “Sí, por favor” on one run and “Sí” on another. Confirm one leased inbound, one reservation, one worker claim. Check the V4 output stops on the reserved turn. Repeat with “ok”, “perfecto”, “¿sí?”, “sí, pero cuánto cuesta”, “sí” after a different question, an intervening unrelated turn, an unaccepted offer and a grouped/media turn. Expect zero authorized attempts and checkout deliveries in the negative runs. Never manually set an authorization flag.
- **Catalog and ownership.** After separate approval use a second disposable database with a deliberately mismatched sandbox Product setting alongside the correct Price. Keep the same amount. Expect a catalog error and zero checkout ledger links or sends. Run the pinned projection and disposable tests separately for wrong Price, quantity, currency, recurring, live and amount mismatches. Restore the correct catalog on a fresh environment. If the Session token was returned but the write failed, reconcile the Stripe request and idempotency key before proceeding.
- **Link recovery.** Repeat the same inbound SID through the approved ingress replay mechanism. Expect zero new reservations. On a fresh turn, “Reenvíame el enlace de pago por favor” should retrieve the same open unpaid test Session, one additional message tied to the new inbound and no additional chargeable Session. Validate the same result after a definitive send failure or deferred delivery. To test deferral, pause Recover Notices in an isolated variant until the original notice is over 15 minutes old. For unknown submission, interrupt between provider acceptance and recording. Verify a repeated scheduler tick and fresh request cannot blindly resend. Match the original SID and reconcile via the authorized provider procedure. Escalate ambiguity.
- **Pre-voucher expiry control.** Separately expire an unused, open test Session through the sandbox Dashboard if available or the approved [Expire Session operation](https://docs.stripe.com/api/checkout/sessions/expire). Require `expired/unpaid`, no voucher deadline and no intent or validated canceled zero-funded intent. On the next authorized request require a different checkout ID and at most one payable Session. Check a second poll and repeat the same inbound SID. There must be no third Session. This is the open-Session control only.

### Settlement and delivery matrix

Before testing, the recipient should see each new link once. A confirmation has a distinct idempotency key with a single durable reservation. Confirm a matched SID privately in the provider console, destination in the authorized allowlist, one billable submission and receipt on the authorized phone. A sandbox-simulated failure that never reaches Twilio is an application fault test only. For delayed OXXO success, do not enter a real store, pay a voucher, share a voucher barcode or collect a customer receipt.

Mark cases `PASS` only when both the provider and the database agree. Browser redirects, UI messages and log entries are supplemental. After the estimated wait, use the evidence poll rather than resending the customer turn. If time is short, mark the outstanding cases `BLOCKED` with the next UTC observation, owner and deadline.

Use Stripe-hosted sandbox Checkout from the delivered message. Verify the sandbox indicator, merchant, reference and line item before entering any test values. Use synthetic email, a future card expiry and sandbox CVC only in Stripe's page. Use neither real card data nor real cash. Consult [Stripe test cards](https://docs.stripe.com/testing), [Checkout with OXXO](https://docs.stripe.com/payments/oxxo/accept-a-payment?payment-ui=checkout) and [settlement timing](https://docs.stripe.com/payments/oxxo).

| Case | Operator action and required proof |
|---|---|
| C1 · Card failure | Use Stripe decline card `4000 0000 0000 0002`. Confirm a failed payment attempt, no access and no confirmation. A decline does not establish expiry. Do not issue a second Session while the original could collect. |
| C2 · Card success | Use `4242 4242 4242 4242`. Require the matching completed event, paid Session, succeeded intent and captured charge at 49900 MXN minor units, and an authenticated matching `payment_intent.succeeded` event. Compare Stripe's event creation and DB activation separately. Verify paid checks and one recipient-visible confirmation. |
| C3 · Card expiry | Leave Checkout entirely untouched, expire the open Session as above, request another link and pay only the replacement. Require one paid grant and one expired attempt without a grant. Also observe natural expiry in a separate case. |
| O1 · Issued voucher | Select OXXO with an isolated synthetic address ending in `fill_never@example.com`. Observe the actual voucher deadline privately. Verify `complete/unpaid` and the processing intent. Run at least one authenticated read. Require waiting, no entitlement, no paid message and no second payable Checkout if the recipient asks again. |
| O2 · Success | Test `succeed_immediately@example.com` and then a normal sandbox email, for example `voucher@example.com`, in separate runs. The latter simulates payment after roughly three minutes. Record unpaid evidence first. Require actual async success delivery, later authenticated success evidence and precisely one grant. Repeat with the worker offline across settlement and longer than six days within the allowed horizon. Wait for real elapsed time or label long-delay coverage pending. |
| O3 · Failure and expiry | Use `expire_immediately@example.com` and `expire_with_delay@example.com` on separate vouchers, then follow O1 through its long failure. Require actual intent failure and inspect the Checkout async failure event, current intent, charge and voucher expiry. An unissued Checkout, a failed voucher and a delayed success have different replacement risks. Run O4 on each failed voucher. |
| W · Window closed | Keep the staff member silent after voucher issuance. Delay authoritative polling until more than 24 hours after the last real inbound using the loss procedure below. Verify payment still activates once. Expect one failed/deferred confirmation reservation, `confirmation_state=review` and zero Twilio submissions. After reopening, reconcile manually; no automatic retry or unapproved template. Repeat with opt-out in a separate case. |
| R1 · Full card refund | After sandbox approval, owner issues a full 49900 refund against the exact sandbox charge in Stripe, waits for `succeeded`, then queues owner verification below. Require method, currency, original charge, full refund evidence and atomic revocation. Replay the request and compare both timestamps and grant counts. No partial or dispute decision. |
| R2 · Completed external OXXO refund | [OXXO has no standard Stripe refund path](https://docs.stripe.com/payments/oxxo). Use an approved external **simulated** settlement process with named owner confirmation of completion. Only then pass the unique opaque receipt UUID below. A request, screenshots or a generated placeholder are insufficient. Require atomic revocation and stable replay. A different UUID on replay must fail closed. Mark blocked if an approved external test attestation is unavailable. Never request, transmit or store bank details. |

**Separate owner actions for later sandbox authorization only.** The owner uses `db97 -it` for the isolated migration owner connection. The following are controlled mutations, outside the read-only evidence file. Run the applicable call only, with the approved test attempt. Never run either to make an assertion pass. Set the input in a fresh private psql session using `\prompt 'Verified sandbox attempt UUID: ' aid` after independently verifying the payment, method and sandbox account.

```sql
-- Card only. Queues an authenticated GET; the Stripe refund must already exist.
SELECT public.owner_wa_refund(:'aid'::uuid);
```

```sql
-- OXXO only. Full external settlement has already been attested by its owner.
\prompt 'Opaque approved sandbox settlement receipt UUID: ' receipt
SELECT public.owner_wa_refund(:'aid'::uuid, :'receipt'::uuid);
```

Run evidence immediately before and after each refund and once more after replay. Match only `paid_90_day` with source `wa90:<attempt UUID>`. The historical attempt stays paid, the grant becomes revoked, and the refund and revocation instants match. Check other grants, earlier trials, the consumed free episode and other identities independently. No second confirmation or restoration of free use. Disputed, partial, conflicting and incomplete evidence require operator review. Never test a new partial-refund policy.

### O4 · Required repurchase proof

**Evidence order.** Use the observed provider pairs and repeat the paired reads for O1–O3 first. Apply the result to a fresh end-to-end purchase only with the required separate approvals. If enforcement stays off, evaluate the provider states and submit the engineering handoff without attempting another customer purchase. Report O4 as blocked until the actual new purchase passes under the same customer identity.

**Pending application proof after O3.** The logic is in [the correction migration](../database/migrations/20261226_ticket_97b3c_oxxo_terminal_failure.sql). Run the following without editing state.

1. Capture the first waiting attempt, the issued Session and intent tags, original voucher deadline, `payment_deadline` and zero new grants. Confirm the first complete/unpaid read established the 21-day deadline. Confirm a fresh explicit order cannot replace a voucher while it remains payable or uncertain.
2. Wait for Stripe's actual terminal test failure or expiry. Require authoritative confirmation that no funds were received or are still settling. Save redacted Session and intent statuses, charge count, asynchronous failure delivery time and two subsequent scheduled reads. Do not use an expired local URL, an elapsed deadline or a webhook alone as terminal payment evidence.
3. After the authorized tester starts a fresh conversation, send “Quiero comprar los 90 días por $499 MXN”. Observe at least two worker ticks, then repeat the same inbound SID. Require exactly one new attempt under a different Session and stable new idempotency key, a usable new link and zero access from the old voucher. Pay the new Session once in the sandbox and verify one 90-day grant. Replay the late failure and historical webhook. There must be no double payment exposure or activation.
4. For a **pass**, require a documented finite upper bound from authoritative terminal failure to renewed purchase eligibility, demonstrated within the agreed observation budget. An inconclusive state remains under reconciliation. The old voucher must be unpayable and a late-success conflict must be safely resolved. Collect the original status, next order result, old/new attempt counts, grants and notice counts. If an operator must delete, expire, clear, override or reassign an attempt, mark **FAIL**.
5. Pause the sandbox webhook wake path and let the existing schedule retrieve the failed Session. Inspect the authenticated charge list and Events reads. Expect `oxxo_expired`, zero grants, no confirmation and no automatic replacement. A pre-failure request must be discarded. After a **new** authorized order, expect a new inbound ID, attempt, idempotency key and Checkout. Verify the old grant count stays zero after failure replay. The normal 20-minute reconciliation interval plus queue latency is an observation budget, never an expiry rule.
6. Require a complete authenticated event scan matching the original OXXO action and both failures with no success, an empty non-truncated charge list, and current zero funds and no next action. Inspect n8n's bounded page continuation on the actual installation. More than ten pages, absent history, an API timeout, incompatible snapshot versions or a missing failure result keep the voucher unresolved. Queue operator review for a retry-limit row. Do not edit the ledger. A webhook for an already closed voucher can wake an authoritative re-read. If it contradicts closure, stop and inspect `late_oxxo_conflict` and any later Sessions before taking further action. A posted or already distributed link requires manual Stripe reconciliation.

### Redelivery, loss and concurrent recovery

- **Duplicate delivery.** Use Workbench's sandbox **Resend** for the same completed event twice and repeat with the same actual async success and failure. Race a resend with the scheduled read. Compare attempts, provider counts, grants, activation timestamps, Twilio evidence and confirmation keys before and after. The same event can wake the same job, never issue another grant, link, SID, historical purchase or confirmation. Repeat after restart. Retry delivery with a fresh signature. [Stripe webhook delivery and retries](https://docs.stripe.com/webhooks).
- **Loss before receipt.** In the isolated reverse proxy temporarily deny only the exact WA90 Stripe path. Keep both schedules running. Pay a sandbox Session and verify the lost delivery, an authenticated scheduled read without wakeup and activation within the polling budget. Repeat with delayed OXXO. Restore the exact ingress rule and replay. Compare the same grant and outbound keys.
- **Loss after acknowledgement.** In a disposable copy make only **Wake Matching Session** fail by binding an isolated login without its RPC permission. Verify absence of effective execute permission first. Preserve the trigger, HTTP read credentials, reconciliation and notice bindings. Confirm genuine 2xx at Stripe plus a downstream permission error and **no** successful wake write. Restore the binding and observe recovery without resending the original webhook. Recheck endpoint identity after republish. A wake without any matching database record is a different test.
- **Paging and bounds.** On a quiet sandbox an operator may use existing unrelated success events created after reservation, or run the pinned disposable greater-than-100 fixture separately with outbound network denied. Require `event_cursor` progression and the matching event on a later authenticated page. No grant on a miss. Qualify real pagination separately if that volume is unavailable. The worker claims at most one due attempt each minute; an unaccelerated read normally waits 20 minutes plus queue lag. Creation uses four bounded leases within 20 hours, paid refund reads have four claims and settlement has the O4 limits. Stripe [retains Events for 30 days](https://docs.stripe.com/api/events/list). Escalate before retention expiry. Do not reset counters to force a green result.
- **Delivery ambiguity.** In an approved fault copy, cut only the result write after Twilio accepts. Require one ledger row in `unknown` with a claim marker. No replay during further ticks. Stop the sender, check the provider privately and use verified acceptance evidence only. Escalate unknown outcomes. Never rerun Send Notice from the editor.

**Sandbox operator escalation.** The worker has no supported self-service recovery for `review`, missing authoritative timestamps, expired success-event retention or uncertain provider writes. Pause the sender and preserve evidence. Have the sandbox owner check the original provider objects and all outstanding Sessions. Require an independently reviewed correction or an approved recovery procedure. Never rewrite the event cursor, webhook secret, leases, retry counters or session phases manually.

### Historical fallback · missing async events remain HOLD

Record the failed import or Stripe registration as a finding. In a separately identified copy retain only `checkout.session.completed`, re-register through the isolated n8n node and verify one enabled event in Workbench. Repeat the signature suite and lost-delivery cases with that exact copy, including a delayed OXXO outcome. Leave both schedules intact. The fallback qualifies authenticated polling alone. It cannot certify asynchronous subscription support. Never substitute an unsigned Webhook, an editor-only listener or a new Express route.

### Legacy containment

Before the first charge and after every replay run, inspect **Normalize Stripe Checkout Event** in the Sales Engine and **Sandbox Normalize Stripe Checkout Event** in the historical sandbox. In disconnected offline copies feed a synthetic WA90 Session, then separate variants with just `purchase_type=wa90` in metadata, just `wa_attempt`, or just the `wa90:` client reference prefix. Require zero output items and no rejection, purchase, user setup, portal, meal-plan, subscription, cancellation or Twilio work. Run the pinned historical tests for genuine payment and subscription normalization. Inspect the Stripe sandbox endpoint inventory and the legacy table fingerprints again. A disconnected negative branch alone cannot prove production endpoint coverage. Escalate any unknown legacy subscriber without touching it.

### Decision sheet

| Gate | Required independently observed result | Recorded state |
|---|---|---|
| Database preparation | Approved PG17 image, pinned application snapshot, three migrations, atomic commit, isolation, SCRAM, exact independent readback, both gates off | **PASS · operator verified at `658b17e`** |
| A2: offline n8n | 24/24, runtime healthy, registered live runner, three inactive unpublished workflows, 310 nodes, zero credentials, executions and webhooks, isolated | **PASS · operator verified at `eb21ea8`** |
| A3.0 and A3.1 | Node ingress design and offline verification | **PASS · independent review** |
| A3.2 local loopback | Temporary OpenSSL 3.6.3 PATH selection, real Node and n8n, five handoff attempts | **PASS · operator verified at `8eba58a`** |
| Guarded worker | Both gates in one UPDATE, private branch, PostgreSQL replay and ledger evidence | **HOLD · independent review** |
| B.2 and B.3 transport | Offline R4, signed sandbox delivery, restart and automatic retry to disconnected receiver | **PASS · operator approved** |
| Card lifecycle | Decline, verified expiry, recovery and approved full revocation | Unrun |
| OXXO lifecycle | Issuance, failure, expiry, delayed settlement, completed external refund | Unrun |
| O4 recovery | Same customer can buy again within a bounded period after terminal voucher failure | **HOLD for integrated O4** |
| Recovery and privacy | Paging, duplicates, loss, closed window, ambiguity, legacy diff and ledger checks | Unrun |
| B cleanup | R4 teardown, Nginx restoration, website and route checks, temporary resources removed, destination disabled | **PASS · operator confirmed** |

## D · Stop, evidence handoff and cleanup

**Provider-only runs.** No local stack cleanup is needed for an OXXO-first run. Revoke the temporary key, let provider-side vouchers reach an observed outcome and confirm no outstanding collectible objects remain. Check that the endpoint inventory is unchanged. Retain only the approved minimal evidence under an explicit retention deadline. Dispose of each run-owned temporary directory after evidence handoff and close the test browser profile. A checkout link in shell output or a signing secret in a trace is a security incident.

Stop immediately on any account mismatch, unexpected checkout or send, unauthorized free-form delivery, unsigned acceptance, missing signature secret, false activation, duplicate effect, cross-grant revocation, historical fulfillment or an O4 failure. Block new inbound and dispatch first. Unpublish only this run's Sales and worker copies using the isolated editor and let in-flight work drain. Reconcile unknown claims privately. Verify removal of every worker-created sandbox Stripe endpoint and Twilio subscription in their own isolated accounts **before** deleting the n8n volume. Confirm the original inventory exactly. If automatic unregistration fails, have the sandbox owner remove only the recorded run-owned endpoint IDs and suspend delivery attempts. Never clear global subscriptions.

Close remaining open sandbox Sessions through the approved Stripe sandbox controls. A voucher remains a potential payment after Checkout completes. Preserve the isolated worker state securely until delayed outcomes are resolved or responsibility is formally handed off. Archive only run-created test Prices, then their Product. Retain only approved opaque refund references. Leave the Twilio Sandbox from the tester device and remove only that test registration. Revoke the run-specific credentials, remove only this run's TLS path mappings and dispose of the browser profile. Existing shared infrastructure and pre-existing sandbox catalog entries stay with their owners.

**A2 PASS · preservation hold.** Keep the A2 container and volume isolated for the reviewer. No teardown, addition of credentials or network changes are part of A2.

**Mac review hold (separate from completed B cleanup).** Preserve `/private/tmp/wa97c.z592njb1` and every associated Docker resource. Retain the private directory and the run-specific IDs from A1. Failed A1 line-278 disposal follows the separately reviewed procedure above. All other disposal stays on hold. The CLI does not own these containers. Avoid project-wide stop commands, cleanup by name, volume pruning and reset operations. A separately approved disposal must compare the pinned local context, recorded full IDs and matching run labels, local volume ownership, mounts and complete network membership with the original inventory. Stop on any mismatch or unexpected attachment. After evidence handoff, retire only that run's confirmed editor and DB by ID, then its verified detached volumes, empty run-owned bridges and private directory. Keep all pre-existing resources, including Ticket 98KD and historical volumes, outside disposal.

Use the approved encrypted evidence store **outside** the temporary root. For each row record the case, UTC start/end, revision, runtime digest, masked account and endpoint aliases, sender/recipient consent check, API version, enabled events, attempt tag, before/after counts, signature response and node-count delta, Stripe outcome, entitlement timestamps, notice state, matched provider result, legacy diff, operator, reviewer and PASS / FAIL / BLOCKED. Include no health details, bodies, phone numbers, URLs carrying state, signatures, API keys, execution payloads, PAN, vouchers, bank details or signing/static data. Destroy any ephemeral logs after redaction. Report any surviving endpoint or assertion mismatch immediately. The final action is independent operator review. No merge, activation decision or live rollout.
