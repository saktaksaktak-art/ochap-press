// Offline GAS VM: all Drive/GitHub/Pages access is mocked.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),
  path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const src=fs.readFileSync(path.join(__dirname,'../gas/PressPublisher.gs'),'utf8');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const day='2026-12-22',date='2026-12-22T05:00:00Z';
function context(){
  const ctx=vm.createContext({console:{log(){}},Utilities:{newBlob:b=>({getBytes:()=>Buffer.from(b)}),formatDate:()=>date,
    DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(k,b)=>Array.from(crypto.createHash(k).update(Buffer.from(b)).digest())}});
  vm.runInContext(src,ctx);return ctx;
}
function fixture(){
  const ctx=context(),cfg=ctx.OCHAP_PRESS_PUBLISHER_CFG;
  const inv=[{id:'html',name:'ochap_press_'+day+'.html',size:'4',modifiedTime:date,sha256Checksum:sha(Buffer.from('html'))},
    {id:'archive',name:day+'.html.gz.b64.txt',size:'3',modifiedTime:date,sha256Checksum:sha(Buffer.from('zip'))}];
  const snapshot=ctx.OCHAP_PRESS_SOURCE_CHECKSUM_SNAPSHOT_(inv,day,cfg);
  let receipt={schema:cfg.receiptSchema,date:day,repository:cfg.owner+'/'+cfg.repo,branch:cfg.branch,
    status:'PUBLISHED_AND_GIT_COMMIT_VERIFIED',git_commit_sha:'a'.repeat(40),drive_input_fingerprint:'b'.repeat(64),
    html_gz_b64_sha256:'c'.repeat(64),drive_source_checksums_v1:snapshot,pages_deployment_verified:true,
    public_readback_confirmed_at_jst:date,pages_http_evidence:{verified:true}};
  let loads=0,writes=0,pages=0,publishes=0,inventory=inv,inventoryCalls=0;
  ctx.LockService={getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})};
  ctx.DriveApp={getFolderById:()=>({})};
  ctx.OCHAP_PRESS_GET_TOKEN_=()=> 'mock';
  ctx.OCHAP_PRESS_DISCOVER_DATES_IN_FOLDER_=()=>[day];
  ctx.OCHAP_PRESS_DRIVE_CHECKSUM_INVENTORY_=()=>{inventoryCalls++;return inventory;};
  ctx.OCHAP_PRESS_READ_RECEIPT_=()=>receipt;
  ctx.OCHAP_PRESS_LOAD_DRIVE_ISSUE_BUNDLE_=(_,d,cfg,snap)=>{loads++;return {date:d,driveInputFingerprint:'b'.repeat(64),driveSourceChecksums:snap,
    htmlGzB64Sha256:'c'.repeat(64)};};
  ctx.OCHAP_PRESS_PAGES_HTTP_CHECK_=()=>{pages++;return {verified:true,checked_at_jst:date};};
  ctx.OCHAP_PRESS_WRITE_RECEIPT_=()=>{writes++;};
  ctx.OCHAP_PRESS_COMMIT_BUNDLES_TO_GITHUB_=()=>{publishes++;throw Error('publish path reached');};
  return {ctx,cfg,inv,snapshot,receipt,run:(force=false)=>ctx.OCHAP_PRESS_GITHUB_PUBLISH_TICK([day],force),
    counts:()=>[loads,pages,writes,publishes,inventoryCalls],setInventory:i=>{inventory=i;}};
}
test('verified exact source checksums skip all input loads, Pages checks and writes',()=>{
  const f=fixture();assert.equal(f.run().status,'IDEMPOTENT_SKIP_ALL_UP_TO_DATE');
  assert.deepEqual(f.counts(),[0,0,0,0,1]);
});
test('pending public deployment retries only Pages verification',()=>{
  const f=fixture();f.receipt.pages_deployment_verified=false;f.receipt.public_readback_confirmed_at_jst=null;
  f.run();assert.deepEqual(f.counts(),[0,1,1,0,1]);assert.equal(f.receipt.pages_deployment_verified,true);
});
test('legacy receipt bootstraps actual snapshot once, then skips',()=>{
  const f=fixture();delete f.receipt.drive_source_checksums_v1;
  f.run();f.run();assert.deepEqual(f.counts(),[1,0,1,0,2]);
});
test('changed or inaccessible source checksum cannot skip full existing input path',()=>{
  const f=fixture();f.inv[0].sha256Checksum='d'.repeat(64);
  f.run();assert.equal(f.counts()[0],1);
  f.setInventory(null);f.run();assert.equal(f.counts()[0],2);
});
test('missing proof or same-time duplicate input does not enable early skip',()=>{
  const f=fixture();f.receipt.pages_http_evidence=null;
  f.run();assert.equal(f.counts()[0],1);
  f.inv.push({...f.inv[0],id:'other'});
  assert.equal(f.ctx.OCHAP_PRESS_SOURCE_CHECKSUM_SNAPSHOT_(f.inv,day,f.cfg),null);
});
test('manual forced publish is not a no-op',()=>{
  const f=fixture();assert.throws(()=>f.run(true),/publish path reached/);
  assert.deepEqual(f.counts(),[1,0,0,1,0]);
});
test('raw byte checksum and actual file id must match metadata before caching',()=>{
  const f=fixture(),proof={expected:f.snapshot,valid:true};
  const make=(id,s)=>({getId:()=>id,getBlob:()=>({getBytes:()=>Buffer.from(s),getDataAsString:()=>s})});
  assert.equal(f.ctx.OCHAP_PRESS_SOURCE_TEXT_(make('html','html'),0,proof),'html');
  assert.equal(proof.valid,true);
  f.ctx.OCHAP_PRESS_SOURCE_TEXT_(make('archive','bad'),1,proof);assert.equal(proof.valid,false);
  const wrong={expected:f.snapshot,valid:true};
  f.ctx.OCHAP_PRESS_SOURCE_TEXT_(make('wrong','html'),0,wrong);assert.equal(wrong.valid,false);
  const absent={expected:f.snapshot,valid:true};
  f.ctx.OCHAP_PRESS_SOURCE_TEXT_(null,1,absent);assert.equal(absent.valid,false);
});
test('Drive inventory paginates completely and rejects incomplete or denied reads',()=>{
  const c=context(),cfg=c.OCHAP_PRESS_PUBLISHER_CFG;
  let calls=0;
  c.ScriptApp={getOAuthToken:()=> 'mock'};
  const f={id:'one',name:'a',modifiedTime:date};
  c.UrlFetchApp={fetch:()=>{calls++;const p=calls===1?{files:[f],nextPageToken:'p'}:{files:[{...f,id:'two'}]};
    return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(p)};}};
  assert.equal(c.OCHAP_PRESS_DRIVE_CHECKSUM_INVENTORY_(cfg).length,2);
  assert.equal(calls,2);
  c.UrlFetchApp.fetch=()=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify({files:[f],incompleteSearch:true})});
  assert.equal(c.OCHAP_PRESS_DRIVE_CHECKSUM_INVENTORY_(cfg),null);
  c.UrlFetchApp.fetch=()=>({getResponseCode:()=>403});
  assert.equal(c.OCHAP_PRESS_DRIVE_CHECKSUM_INVENTORY_(cfg),null);
});
test('metadata permission failure backs off instead of making repeated denied calls',()=>{
  const c=context(),cfg=c.OCHAP_PRESS_PUBLISHER_CFG,props={};let calls=0;
  c.ScriptApp={getOAuthToken:()=> 'mock'};
  c.PropertiesService={getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v})};
  c.UrlFetchApp={fetch:()=>{calls++;return {getResponseCode:()=>403};}};
  assert.equal(c.OCHAP_PRESS_DRIVE_CHECKSUM_INVENTORY_(cfg),null);
  assert.equal(c.OCHAP_PRESS_DRIVE_CHECKSUM_INVENTORY_(cfg),null);
  assert.equal(calls,1);
});
