'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const sales = require(path.join(root, 'n8n/Dietavity Sales Engine (Ticket 10).json'));
const byName = name => sales.nodes.find(node => node.name === name);
const credentials = byName('Reserve V4 Reply With Memory').credentials;
const twilio = structuredClone(byName('Respond to V4 Chat'));
const node = (name, type, position, parameters, extra = {}) => ({ name, type, typeVersion: extra.typeVersion || 2, position, id: extra.id, parameters, ...extra });
const pg = (name, position, query, replacement, id) => node(name, 'n8n-nodes-base.postgres', position, { operation: 'executeQuery', query, options: { queryReplacement: replacement } }, { id, typeVersion: 2.6, credentials });
const proactivePrompt = 'Return only JSON: {"result":"SKIP"} or {"result":"SEND","body":"..."}. Mexican Spanish, grounded only in the supplied history, at most one easy question, max 280 characters. Continue a meaningful food-assistance or meal-personalization conversation naturally; never repeat, restate, summarize, or expand an answer already given. Never send an unsolicited recipe, ingredient list, or cooking instructions. If the customer said they were at a restaurant, ask a neutral check-in such as how the restaurant visit went; never assume they ordered, ate, or enjoyed a specific meal. If the history only shows confusion about GLP-1 terminology without a meaningful food-assistance interest, return SKIP. Return SKIP when the customer clearly ended the conversation or a useful, non-repetitive follow-up is not possible. Never promote payment, price, offers, checkout, links, trials, or medical advice.';
const proactiveValidator = String.raw`const context=$('Build Follow-up Context').item.json;
const followup_id=context.followup_id;
const reject=reason=>[{json:{followup_id,result:'SKIP',validation_reason:reason}}];
if(!followup_id) throw new Error('PROACTIVE_CONTEXT_INVALID');
if(context.force_skip) return reject(context.force_skip);
const own=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.getOwnPropertySymbols(value).length===0&&Object.getOwnPropertyNames(value).length===keys.length&&keys.every(key=>Object.prototype.hasOwnProperty.call(value,key));
const raw=$json;
let text=null;
if(typeof raw.output==='string') text=raw.output;
else if(Array.isArray(raw.output)) {
  const texts=raw.output
    .filter(item=>item&&item.type==='message'&&item.status==='completed'&&item.role==='assistant'&&Array.isArray(item.content))
    .flatMap(item=>item.content.filter(part=>part&&part.type==='output_text'&&typeof part.text==='string').map(part=>part.text));
  if(texts.length===1) text=texts[0];
}
if(typeof text!=='string'||!text.trim()) return reject('invalid_or_ambiguous_openai_response');
let value;
try { value=JSON.parse(text); } catch { return reject('invalid_proactive_json'); }
if(!own(value,['result'])&&!own(value,['result','body'])) return reject('invalid_proactive_shape');
if(value.result==='SKIP'&&own(value,['result'])) return [{json:{followup_id,result:'SKIP'}}];
if(value.result!=='SEND'||!own(value,['result','body'])) return reject('invalid_proactive_result');
const body=typeof value.body==='string'?value.body.trim():'';
if(!body||body.length>280||/(https?:\/\/|\b(pago|pagar|precio|descuento|oferta|checkout)\b)/i.test(body)) return reject('invalid_proactive_body');
return [{json:{followup_id,result:'SEND',body}}];`;
twilio.name = 'Dispatch Reserved Proactive Follow-up'; twilio.id = '98000000-0000-4000-8000-000000000010'; twilio.position = [1840, 160]; twilio.parameters.to = '={{ $json.session_id }}'; twilio.parameters.message = '={{ $json.body }}'; twilio.continueOnFail = true; twilio.onError = 'continueRegularOutput';
const workflow = { name: 'Dietavity WhatsApp Proactive Follow-up (Ticket 98)', active: false, settings: { executionOrder: 'v1', timezone: 'America/Mexico_City', errorWorkflow: sales.settings.errorWorkflow, callerPolicy: 'workflowsFromSameOwner' }, nodes: [
  node('Every 15 Minutes', 'n8n-nodes-base.scheduleTrigger', [0, 240], { rule: { interval: [{ field: 'minutes', minutesInterval: 15 }] } }, { id: '98000000-0000-4000-8000-000000000001', typeVersion: 1.2 }),
  pg('Claim Eligible Proactive Follow-ups', [240, 240], 'SELECT * FROM public.claim_whatsapp_proactive_followups($1::jsonb);', "={{ JSON.stringify({ owner: $execution.id, audience_mode: String($env.PROACTIVE_FOLLOWUP_AUDIENCE_MODE || '').trim(), staff_identities: String($env.PROACTIVE_FOLLOWUP_STAFF_IDENTITIES || '').split(',').map(value => value.trim()).filter(Boolean) }) }}", '98000000-0000-4000-8000-000000000002'),
  node('Expand Claimed Follow-ups', 'n8n-nodes-base.code', [480, 240], { jsCode: "return $input.all().map(item => ({ json: item.json }));" }, { id: '98000000-0000-4000-8000-000000000003' }),
  pg('Get Proactive Canonical Context', [680, 240], "SELECT f.id, f.whatsapp_identity, COALESCE(jsonb_agg(jsonb_build_object('role', CASE WHEN m.direction='inbound' THEN 'customer' ELSE 'assistant' END, 'text', m.body) ORDER BY m.\"timestamp\",m.id) FILTER (WHERE m.id IS NOT NULL),'[]'::jsonb) AS canonical_history FROM public.whatsapp_proactive_followups f LEFT JOIN LATERAL (SELECT direction,body,\"timestamp\",id FROM public.messages WHERE session_id=f.whatsapp_identity AND body IS NOT NULL AND (direction='inbound' OR (direction='outbound' AND delivery_status IN ('accepted','sent','delivered'))) ORDER BY \"timestamp\" DESC,id DESC LIMIT 8) m ON true WHERE f.id=$1::uuid GROUP BY f.id,f.whatsapp_identity;", "={{ [ $json.id ] }}", '98000000-0000-4000-8000-000000000004'),
  node('Build Follow-up Context', 'n8n-nodes-base.code', [880, 240], { mode: 'runOnceForEachItem', jsCode: "const value=$json; if(!value.id) throw new Error('PROACTIVE_CONTEXT_INVALID'); try { const history=typeof value.canonical_history==='string'?JSON.parse(value.canonical_history):value.canonical_history; return [{json:{followup_id:value.id,history:Array.isArray(history)?history:[],force_skip:Array.isArray(history)?null:'invalid_proactive_context'}}]; } catch { return [{json:{followup_id:value.id,history:[],force_skip:'invalid_proactive_context'}}]; }" }, { id: '98000000-0000-4000-8000-000000000005' }),
  node('Generate Proactive Follow-up', '@n8n/n8n-nodes-langchain.openAi', [1080, 240], { modelId: { __rl: true, value: 'gpt-5-mini', mode: 'list', cachedResultName: 'GPT-5-MINI' }, responses: { values: [{ role: 'system', content: proactivePrompt }, { role: 'user', content: '={{ JSON.stringify({ history: $json.history }) }}' }] }, builtInTools: {}, options: { responseFormat: 'json_object' } }, { id: '98000000-0000-4000-8000-000000000006', typeVersion: 2.3, credentials: byName('Dietavity Nutrition Model').credentials, continueOnFail: true, onError: 'continueRegularOutput' }),
  node('Validate Proactive Result', 'n8n-nodes-base.code', [1280, 240], { mode: 'runOnceForEachItem', jsCode: proactiveValidator }, { id: '98000000-0000-4000-8000-000000000007' }),
  node('Route Proactive Result', 'n8n-nodes-base.if', [1450, 240], { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 }, conditions: [{ leftValue: '={{ $json.result }}', rightValue: 'SEND', operator: { type: 'string', operation: 'equals' } }], combinator: 'and' } }, { id: '98000000-0000-4000-8000-000000000008', typeVersion: 2.2 }),
  pg('Finalize Proactive Skip', [1640, 400], 'SELECT * FROM public.finalize_whatsapp_proactive_followup($1::jsonb);', '={{ JSON.stringify($json) }}', '98000000-0000-4000-8000-000000000009'),
  pg('Reserve Proactive Outbound', [1640, 160], 'SELECT * FROM public.finalize_whatsapp_proactive_followup($1::jsonb);', '={{ JSON.stringify($json) }}', '98000000-0000-4000-8000-000000000011'),
  pg('Begin Proactive Dispatch', [1840, 160], 'SELECT * FROM public.begin_whatsapp_proactive_dispatch($1::uuid);', "={{ [ $('Validate Proactive Result').item.json.followup_id ] }}", '98000000-0000-4000-8000-000000000012'), twilio,
  pg('Persist Proactive Delivery', [2050, 160], 'SELECT * FROM public.record_whatsapp_proactive_delivery($1::jsonb);', "={{ JSON.stringify({ idempotency_key: $('Begin Proactive Dispatch').item.json.idempotency_key, provider_message_sid: $json.sid || $json.messageSid || '', provider_status: $json.status || '', status_code: $json.statusCode || '', error_code: $json.code || '' }) }}", '98000000-0000-4000-8000-000000000013'),
  node('Assert Proactive Accepted', 'n8n-nodes-base.code', [2260, 160], { mode: 'runOnceForEachItem', jsCode: "if($json.delivery_status!=='accepted')throw new Error('TICKET_98_TWILIO_RECONCILIATION_REQUIRED');return [{json:$json}];" }, { id: '98000000-0000-4000-8000-000000000014' })
], connections: {}, pinData: {}, meta: {}, nodeGroups: [] };
const chain = [['Every 15 Minutes','Claim Eligible Proactive Follow-ups'],['Claim Eligible Proactive Follow-ups','Expand Claimed Follow-ups'],['Expand Claimed Follow-ups','Get Proactive Canonical Context'],['Get Proactive Canonical Context','Build Follow-up Context'],['Build Follow-up Context','Generate Proactive Follow-up'],['Generate Proactive Follow-up','Validate Proactive Result'],['Validate Proactive Result','Route Proactive Result'],['Reserve Proactive Outbound','Begin Proactive Dispatch'],['Begin Proactive Dispatch','Dispatch Reserved Proactive Follow-up'],['Dispatch Reserved Proactive Follow-up','Persist Proactive Delivery'],['Persist Proactive Delivery','Assert Proactive Accepted']];
for (const [from,to] of chain) workflow.connections[from]={main:[[{node:to,type:'main',index:0}]]}; workflow.connections['Route Proactive Result']={main:[[{node:'Reserve Proactive Outbound',type:'main',index:0}],[{node:'Finalize Proactive Skip',type:'main',index:0}]]};
fs.writeFileSync(path.join(root,'n8n','Dietavity WhatsApp Proactive Follow-up (Ticket 98).json'),JSON.stringify(workflow,null,2)+'\n');
