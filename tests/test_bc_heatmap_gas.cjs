const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const ctx=vm.createContext({console});
vm.runInContext(fs.readFileSync(path.join(root,'gas/BCHeatmapPublisher.gs'),'utf8'),ctx);
const clone=x=>JSON.parse(JSON.stringify(x));
const old=JSON.parse(fs.readFileSync(path.join(root,'data/bc-heatmap.json'),'utf8'));
const incoming=clone(old);delete incoming.updated_at;
const valid=()=>clone(incoming);
test('aggregate whitelist, totals, and 288 cells',()=>{
  assert.equal(ctx.OCHAP_HEATMAP_VALIDATE_(valid(),false).totals.n,old.totals.n);
  const d=valid();d.venues[0].races[0].private_row={secret:1};
  assert.throws(()=>ctx.OCHAP_HEATMAP_VALIDATE_(d,false),/INVALID_CELL/);
  const x=valid();x.totals.n++;
  assert.throws(()=>ctx.OCHAP_HEATMAP_VALIDATE_(x,false),/INVALID_TOTALS/);
});
test('idempotence, revision rollback, and same-revision conflict',()=>{
  assert.equal(ctx.OCHAP_HEATMAP_PREPARE_(old,valid(),new Date()),old);
  const d=valid();d.source_revision--;
  assert.throws(()=>ctx.OCHAP_HEATMAP_PREPARE_(old,d,new Date()),/ROLLBACK/);
  const x=valid();x.ledger_sha256='f'.repeat(64);
  assert.throws(()=>ctx.OCHAP_HEATMAP_PREPARE_(old,x,new Date()),/DIVERGENT/);
  const y=valid();y.source_revision++;y.source_blob_sha='a'.repeat(40);
  const z=ctx.OCHAP_HEATMAP_PREPARE_(old,y,new Date('2026-12-17T00:00:00Z'));
  assert.equal(z.updated_at,'2026-12-17T00:00:00.000Z');
});
test('handoff binding requires current state, run, code and aggregate digest',()=>{
  const d=valid(),run={id:123,run_attempt:1,head_sha:'b'.repeat(40)};
  const state={commit:'c'.repeat(40),blob:d.source_blob_sha},digest='d'.repeat(64);
  const pkg={data:d,digest,binding:{schema:'ochap.bc.heatmap_handoff.v1',run_id:'123',run_attempt:'1',
    code_commit:run.head_sha,state_commit:state.commit,source_blob_sha:state.blob,
    source_revision:d.source_revision,ledger_sha256:d.ledger_sha256,aggregate_sha256:digest}};
  assert.equal(ctx.OCHAP_HEATMAP_BIND_(pkg,run,state),d);
  assert.throws(()=>ctx.OCHAP_HEATMAP_BIND_(pkg,run,{...state,commit:'e'.repeat(40)}),/HANDOFF_BINDING/);
  assert.throws(()=>ctx.OCHAP_HEATMAP_BIND_({...pkg,digest:'f'.repeat(64)},run,state),/HANDOFF_BINDING/);
});
test('verified state blob skips even when branch commit changes; pending pages never rewrite',()=>{
  const data=clone(old),state={commit:'c'.repeat(40),blob:data.source_blob_sha};
  let receipt={status:'PAGES_VERIFIED',state_commit:'e'.repeat(40),source_blob_sha:state.blob,
    public_blob_sha:'a'.repeat(40),source_revision:data.source_revision,n:data.totals.n,
    checked_at:'2026-12-21T01:00:00Z'},reads=0,pages=0,writes=0;
  ctx.PropertiesService={getScriptProperties:()=>({getProperty:k=>k==='OCHAP_GITHUB_READ_TOKEN'?'mock-read':JSON.stringify(receipt),setProperty:(k,v)=>{receipt=JSON.parse(v)}})};
  ctx.OCHAP_PRESS_GET_TOKEN_=()=> 'mock-write';
  ctx.OCHAP_HEATMAP_STATE_=()=>state;
  ctx.OCHAP_HEATMAP_READ_=()=>{reads++;return {sha:'a'.repeat(40),data}};
  ctx.OCHAP_HEATMAP_PAGES_CHECK_=()=>{pages++;return true};
  ctx.OCHAP_PRESS_GH_REQ_=()=>{writes++;throw Error('unexpected write')};
  assert.equal(ctx.OCHAP_BC_HEATMAP_PUBLISH_TICK_().status,'PAGES_VERIFIED');
  assert.equal(reads,0);
  assert.equal(receipt.state_commit,'e'.repeat(40));
  receipt.status='GIT_VERIFIED_PAGES_PENDING';
  assert.equal(ctx.OCHAP_BC_HEATMAP_PUBLISH_TICK_().status,'PAGES_VERIFIED');
  assert.equal(reads,1);assert.equal(pages,1);assert.equal(writes,0);
  receipt={status:'PAGES_VERIFIED',state_commit:state.commit}; // incomplete proof must not skip
  assert.equal(ctx.OCHAP_BC_HEATMAP_PUBLISH_TICK_().status,'PAGES_VERIFIED');
  assert.equal(reads,2);assert.equal(pages,2);assert.equal(writes,0);
});
test('missing read permission or current artifact does not publish',()=>{
  const state={commit:'e'.repeat(40),blob:'f'.repeat(40)};
  let calls=0;
  ctx.PropertiesService={getScriptProperties:()=>({getProperty:()=>null})};
  assert.equal(ctx.OCHAP_BC_HEATMAP_PUBLISH_TICK_().status,'HOLD_EXISTING_READ_CREDENTIAL');
  ctx.PropertiesService={getScriptProperties:()=>({getProperty:k=>k==='OCHAP_GITHUB_READ_TOKEN'?'mock-read':null})};
  ctx.OCHAP_HEATMAP_STATE_=()=>state;ctx.OCHAP_HEATMAP_FIND_=()=>null;
  ctx.OCHAP_HEATMAP_READ_=()=>({sha:'a'.repeat(40),data:old});
  ctx.OCHAP_PRESS_GH_REQ_=()=>{calls++;throw Error('unexpected write')};
  assert.equal(ctx.OCHAP_BC_HEATMAP_PUBLISH_TICK_().status,'HOLD_CURRENT_HANDOFF_NOT_READY');
  assert.equal(calls,0);
});
