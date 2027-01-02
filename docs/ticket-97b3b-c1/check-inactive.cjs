'use strict';

// Pure projection and inventory fixtures. No n8n process, Docker, SQL or workflow code.
const assert = require('node:assert/strict');
const { packet, verifyRows, render, createSpec, checkIsolation } = require('./inactive.cjs');
const { IMAGE, HOME } = require('../TICKET-97B3C-N8N.cjs');
const fs = require('node:fs');
const path = require('node:path');
const src = process.argv[2];
const flows = packet(src);
assert.deepEqual(flows.map(w => w.nodes.length), [18,54]);
for (const [index, f] of ['worker.json','sales.json'].entries()) {
  const reviewed = JSON.parse(fs.readFileSync(path.join(src, f)));
  const copy = structuredClone(flows[index]);
  for (const node of copy.nodes) {
    if (node.disabled) {
      assert.ok(['n8n-nodes-base.scheduleTrigger','n8n-nodes-base.twilioTrigger'].includes(node.type));
      delete node.disabled;
    }
  }
  assert.deepEqual(copy, reviewed);
}
const drafts = flows.map((flow,i) => ({
  id:'local'+i, versionId:'revision'+i, name:flow.name, active:0, activeVersionId:null, isArchived:0,
  pinData:'{}', staticData:null, nodes:JSON.stringify(flow.nodes),
  settings:JSON.stringify(flow.settings),connections:JSON.stringify(flow.connections),
  historyNodes:JSON.stringify(flow.nodes),historyConnections:JSON.stringify(flow.connections),
}));
assert.deepEqual(verifyRows(drafts,flows).map(x=>x.disabledEntries),[2,1]);
for (const patch of [{active:1},{activeVersionId:'published'}, {isArchived:1}, {pinData:'{"x":true}'},
  {staticData:'{"s":1}'},{settings:'{"errorWorkflow":"external"}'}, {historyNodes:'[]'}, {connections:'{}'}]) {
  assert.throws(()=>verifyRows([{...drafts[0],...patch},drafts[1]],flows));
}
for (const patch of [{disabled:false},{credentials:{twilioApi:{id:'unapproved'}}},{parameters:{}},{typeVersion:99}]) {
  const row = structuredClone(drafts[1]);
  const nodes = JSON.parse(row.nodes);
  Object.assign(nodes.find(node=>node.disabled),patch);
  row.nodes = row.historyNodes = JSON.stringify(nodes);
  assert.throws(()=>verifyRows([drafts[0],row],flows));
}
assert.throws(()=>verifyRows([...drafts,drafts[0]],flows));
assert.throws(()=>render('execute',flows));
for (const phase of ['blank','stage','release','watch']) {
  const code = render(phase,flows);
  new Function(code);
  if (phase === 'blank') assert.doesNotMatch(code,/api\.stripe\.com|c1-v4\.invalid|__C1_|public\.claim_wa_/);
  assert.ok(code.includes('function permitInertBoot('));
  assert.ok(code.includes('function health('));
  assert.ok(code.includes('function verifyCatalog(') && code.includes('function runnerIdentity('));
  assert.doesNotMatch(code,/stripeProbe\(|importOnly\(|a2-approved/);
}
const name = 'wa97c1q_s3_'+'3'.repeat(32);
const args = createSpec(name, IMAGE);
assert.throws(()=>createSpec('previous',IMAGE));
assert.throws(()=>createSpec(name,'latest'));
assert.ok(args.includes('--pull=never') && args.includes('--network') && args.includes('none'));
assert.equal(args.at(-1).includes('/tmp/c1-reviewed'), true);
const id='1'.repeat(64), labels={'wa97c1.s3.owner':name};
const image = {Id:'sha256:'+'2'.repeat(64), Os:'linux',Architecture:'arm64',RepoDigests:[IMAGE],Config:{
  User:'node',Labels:{'org.opencontainers.image.version':'2.50.12'},Env:['PATH=/bin']}};
const snapshot = {
  image, owners:id, volume:{Name:name,Labels:labels,Driver:'local',Options:null},
  container:{
    Id:id,Name:'/'+name,Image:image.Id,RestartCount:0,State:{Running:true},
    Config:{User:'node',Labels:labels,Image:IMAGE, Entrypoint:['/bin/sh'],Cmd:args.slice(-2),
      Env:[...image.Config.Env,...args.filter((_,i)=>args[i-1]==='--env')]},
    NetworkSettings:{Networks:{none:{IPAddress:'',GlobalIPv6Address:''}},Ports:{'5678/tcp':null}},
    HostConfig:{Init:true,NetworkMode:'none',RestartPolicy:{Name:'no'},ReadonlyRootfs:true,
      CapDrop:['ALL'],SecurityOpt:['no-new-privileges'],LogConfig:{Type:'local'},Tmpfs:{'/tmp':'','/home/node/.cache':''}},
    Mounts:[{Type:'volume',Name:name,Destination:HOME,RW:true}],
  }
};
const verify = sample => checkIsolation(sample,id,name,image.Id);
verify(snapshot);
for (const alter of [
  x=>x.container.NetworkSettings.Networks.none.IPAddress='192.0.2.6',
  x=>x.container.NetworkSettings.Networks.other={},
  x=>x.container.HostConfig.PortBindings={'5678/tcp':[{}]},
  x=>x.container.Mounts.push({Type:'bind'}),
  x=>x.container.Config.Env.push('PGHOST=unreviewed'),
  x=>x.owners+='extra',
  x=>x.volume.Options={device:'unreviewed'},
  x=>x.container.RestartCount++,
  x=>x.container.HostConfig.Dns=['192.0.2.5'],
  x=>x.container.HostConfig.NetworkMode='host',
  x=>x.container.HostConfig.PublishAllPorts=true,
  x=>x.container.Config.Env.push('STRIPE_API_KEY=forbidden'),
]) {
  const sample=structuredClone(snapshot);
  alter(sample);
  assert.throws(()=>verify(sample));
}
console.log('PASS: 72-node identity, three interlocks, stored-state drift, isolation fixtures and probe syntax.');
