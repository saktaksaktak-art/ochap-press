'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm'), crypto=require('node:crypto'), cp=require('node:child_process');
const base='bf00c04201fc491ff667c31607f4424acbc959c9';
const badCommit='d6242a739b285fad538b0732e158f97a418a602d';
const normal='6c0299263c3633b3e3c84381c836d0296a27f692', bad='e4aa1344c19d8ed2b364908caa2c1acefd40d551';
const date='2099-01-02', past='2099-01-01', idx='data/issue-index.json', asset='assets/gemi-reporter.js';
const sha=(b)=>crypto.createHash('sha1').update(Buffer.concat([Buffer.from('blob '+b.length+'\0'),b])).digest('hex');
const entry=(path,id)=>({path,mode:'100644',type:'blob',sha:id});
const bytes=(x)=>Array.from(Buffer.from(x));
const blob=(x)=>({getBytes:()=>bytes(x),getDataAsString:()=>Buffer.from(x).toString('utf8')});
const source=fs.readFileSync('gas/PressPublisher.gs','utf8');
function setup() {
 const blobs=new Map(), trees=new Map(), commits=new Map(), calls=[], logs=[], cache=new Map();
 const put=x=>{const b=Buffer.from(typeof x==='string'?x:JSON.stringify(x));const id=sha(b);blobs.set(id,b);return id};
 const old={issues:[{date:past,path:'archives/'+past+'.html.gz.b64.txt',forecast_sha256:'immutable',unknown:'keep'}],default_date:past,latest:past,unknown:{a:1}};
 const next={...old,issues:[{date,path:'archives/'+date+'.html.gz.b64.txt'},...old.issues],default_date:date,latest:date};
 const parent=[entry(idx,put(old)),entry(asset,normal),entry('assets/gemi-reporter.css','8bcd5451aee76486d2f3e108614f10d3eb6197af'),entry('archives/'+past+'.html.gz.b64.txt',put('original')),entry('data/gemi/'+past+'.json',put('frozen'))];
 const treeId=t=>crypto.createHash('sha1').update(JSON.stringify([...t].sort((a,b)=>a.path.localeCompare(b.path)))).digest('hex');
 const t0=treeId(parent);trees.set(t0,parent);
 let head='parent', beforePatch=null, failBeforeTree=false, unexpected=false, readbackWrong=false, refCount=0, conflictAt=0;
 commits.set(head,{tree:{sha:t0},parents:[]});
 const context=vm.createContext({console:{log:x=>logs.push(x)},Utilities:{newBlob:blob,base64Decode:x=>bytes(Buffer.from(x,'base64')),computeDigest:(alg,b)=>bytes(crypto.createHash(alg).update(Buffer.from(b)).digest()),DigestAlgorithm:{SHA_1:'sha1',SHA_256:'sha256'}},CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})}});
 vm.runInContext(source,context);
 context.OCHAP_PRESS_GH_REQ_=(url,method,payload)=>{
   const u=url.replace('https://example.test','');calls.push([u,method,payload]);
   if(u.startsWith('/git/ref/heads/')){refCount++;if(conflictAt===refCount)head='other';return {object:{sha:head}}}
   if(u.startsWith('/git/trees/')&&method==='get'){const id=u.split('/')[3].split('?')[0];return {sha:id,truncated:false,tree:trees.get(id)}}
   if(u.startsWith('/git/blobs/')){const id=u.split('/').pop();return {sha:id,encoding:'base64',content:blobs.get(id).toString('base64')}}
   if(u==='/git/trees'&&method==='post'){
     if(failBeforeTree)throw Error('HTTP 503');
     const m=new Map(trees.get(payload.base_tree).map(x=>[x.path,x]));payload.tree.forEach(e=>m.set(e.path,e));
     if(unexpected)m.set(asset,entry(asset,bad));
     const t=[...m.values()], id=treeId(t);trees.set(id,t);return {sha:id}
   }
   if(u==='/git/commits'&&method==='post'){assert.deepEqual(Array.from(payload.parents),['parent']);commits.set('new',{tree:{sha:payload.tree},parents:[{sha:'parent'}]});return {sha:'new'}}
   if(u.startsWith('/git/refs/heads/')&&method==='patch'){assert.equal(payload.force,false);if(beforePatch)beforePatch();if(head!=='parent')throw Error('non-fast-forward');head=payload.sha;return {}}
   if(u.startsWith('/git/commits/')){let c=commits.get(u.split('/').pop());return readbackWrong&&head==='new'?{...c,tree:{sha:'wrong'}}:c}
   if(u.startsWith('/contents/')){const path=u.slice(10).split('?')[0];const e=parent.find(e=>e.path===path);if(!e)throw Error('GitHub API HTTP 404 on GET /contents');return {sha:e.sha}}
   throw Error('unexpected API '+u)
 };
 context.OCHAP_PRESS_CREATE_BLOB_=(_api,x)=>put(x);
 context.OCHAP_PRESS_NOW_JST_=()=>date+'T07:00:00+09:00';
 const entries=(extra=[],index=next)=>[entry(idx,put(index)),...extra];
 const run=(e=entries(),dates=[date])=>context.OCHAP_PRESS_K07_PUBLISH_PLAN_('https://example.test','main','parent',t0,e,dates,'fixture-only');
 const posted=()=>calls.filter(x=>x[1]==='post'&&x[0]==='/git/trees').length;
 const patched=()=>calls.filter(x=>x[1]==='patch').length;
 const bundle=(extra={})=>({date,label:'fixture',htmlGzB64Text:'synthetic archive',ochapStatus:'fixture',gemiStatus:'fixture',...extra});
 const actual=(b)=>context.OCHAP_PRESS_COMMIT_BUNDLES_TO_GITHUB_([b],'fixture-only',{owner:'fixture',repo:'fixture',branch:'main'});
 // Route saved publisher's real entry through the same mock endpoints.
 const req=context.OCHAP_PRESS_GH_REQ_;context.OCHAP_PRESS_GH_REQ_=(u,...args)=>req(u.replace('https://api.github.com/repos/fixture/fixture','https://example.test'),...args);
 return {context,put,old,next,parent,t0,calls,logs,entries,run,posted,patched,bundle,actual,head:()=>head,tree:()=>trees.get(commits.get(head).tree.sha),setConflict:n=>conflictAt=n,setPatchConflict:()=>beforePatch=()=>head='other',fail:()=>failBeforeTree=true,unexpected:()=>unexpected=true,wrongReadback:()=>readbackWrong=true};
}
const reject=(extra,regex)=>{let s=setup();assert.throws(()=>s.run(s.entries(extra)),regex);assert.equal(s.posted(),0);assert.equal(s.patched(),0);assert.equal(s.head(),'parent')};
test('01 new issue: actual saved publisher stages data only',()=>{const s=setup();let r=s.actual(s.bundle());assert.equal(r.status,'PUBLISHED_SUCCESS');assert.equal(s.tree().find(e=>e.path===asset).sha,normal);assert.ok(s.tree().some(e=>e.path==='archives/'+date+'.html.gz.b64.txt'));assert.equal(s.patched(),1)});
test('02 Gemi data addition via saved publisher',()=>{const s=setup();s.actual(s.bundle({gemiPublicText:'{"races":{}}',gemiGzB64Text:'fixture'}));for(const suffix of ['.json','.json.gz.b64.txt'])assert.ok(s.tree().some(e=>e.path==='data/gemi/'+date+suffix));});
test('03 consensus addition via saved publisher',()=>{const s=setup();s.actual(s.bundle({consensusText:JSON.stringify({schema_version:'ochap.public.consensus.v1',date,races:[]})}));assert.ok(s.tree().some(e=>e.path==='data/consensus/'+date+'.json'));});
test('04 index retains unrelated issue and metadata; rejects changed original',()=>{let s=setup();s.actual(s.bundle());s=setup();const broken=JSON.parse(JSON.stringify(s.next));broken.issues[1].forecast_sha256='wrong';assert.throws(()=>s.run(s.entries([],broken)),/UNRELATED_INDEX_CHANGE/);assert.equal(s.posted(),0);});
test('05 idempotent same tree: no commit/ref write',()=>{const s=setup();const r=s.run([entry(idx,s.put(s.old))],[past]);assert.equal(r.noChanges,true);assert.equal(s.patched(),0);});
test('06 fixed historical normal and regression Git blobs; legacy tree append rejected before tree creation',()=>{for(const [commit,id] of [[base,normal],[badCommit,bad]]){const b=cp.execFileSync('git',['show',commit+':'+asset]);assert.equal(sha(b),id);if(id===bad){assert.equal(b.length,50907);assert.equal(crypto.createHash('sha256').update(b).digest('hex'),'f81ee6d2f612d462deb0eb95551483ae0e68faf48411bd926e76f41726498426');}}reject([entry(asset,bad)],/PATH_NOT_ALLOWED/);});
test('07 other JS rejected',()=>reject([entry('assets/reader-table-layout.js',bad)],/PATH_NOT_ALLOWED/));
test('08 CSS rejected',()=>reject([entry('assets/gemi-reporter.css',bad)],/PATH_NOT_ALLOWED/));
test('09 index.html rejected',()=>reject([entry('index.html',bad)],/PATH_NOT_ALLOWED/));
test('10 tests and lock rejected',()=>{for(const p of ['tests/a.cjs','scripts/check_press_ui_lock.sh','.github/workflows/a.yml','gas/PressPublisher.gs'])reject([entry(p,bad)],/PATH_NOT_ALLOWED/);});
test('11 stale HEAD rejects before tree',()=>{const s=setup();s.setConflict(1);assert.throws(()=>s.run(),/HEAD_CONFLICT/);assert.equal(s.posted(),0);assert.equal(s.patched(),0);});
test('12 concurrent change requires fresh parent; pre-ref and patch race rejected',()=>{let s=setup();s.setConflict(3);assert.throws(()=>s.run(),/HEAD_CONFLICT/);assert.equal(s.patched(),0);s=setup();s.setPatchConflict();assert.throws(()=>s.run(),/non-fast-forward/);assert.equal(s.head(),'other');});
test('13 invalid path/date, duplicate entries rejected',()=>{for(const p of ['data/gemi/../'+date+'.json','data/gemi/2099-01-03.json','data/gemi/'+date+'.json/','data/gemi/'+date+'.json\\x'])reject([entry(p,bad)],/PATH_NOT_ALLOWED/);let s=setup();assert.throws(()=>s.run(s.entries(),['2099-02-30']),/INVALID_PLAN/);assert.throws(()=>s.run(s.entries([entry(idx,bad)])),/INVALID_TREE_ENTRY/);assert.equal(s.posted(),0);});
test('14 frozen artifact and pointer changes rejected',()=>{const s=setup();assert.throws(()=>s.run(s.entries([entry('data/gemi/'+past+'.json',bad)]),[date,past]),/EXISTING_ARTIFACT_CHANGE/);assert.equal(s.posted(),0);const n=JSON.parse(JSON.stringify(s.next));n.issues[1].forecast_sha256='wrong';assert.throws(()=>s.run(s.entries([],n),[date,past]),/INDEX_ORIGINAL_CHANGE/);});
test('15 deletion, mode and unexpected actual tree diff rejected',()=>{for(const e of [{...entry('data/gemi/'+date+'.json',bad),sha:null},{...entry('data/gemi/'+date+'.json',bad),mode:'120000'},{...entry('data/gemi/'+date+'.json',bad),type:'tree'}])reject([e],/INVALID_TREE_ENTRY/);const s=setup();s.unexpected();assert.throws(()=>s.run(),/UNEXPECTED_TREE_DIFF/);assert.equal(s.patched(),0);});
test('16 pre-publication transport failure leaves prior tree and no patch',()=>{const s=setup();s.fail();assert.throws(()=>s.run(),/503/);assert.equal(s.head(),'parent');assert.equal(s.patched(),0);assert.equal(s.tree().find(e=>e.path===asset).sha,normal);});
test('17 duplicate refusal logs aggregated without arbitrary transport error content',()=>{const s=setup();let e;try{s.run(s.entries([entry(asset,bad)]))}catch(x){e=x}s.context.OCHAP_PRESS_K07_REPORT_(e);s.context.OCHAP_PRESS_K07_REPORT_(e);s.context.OCHAP_PRESS_K07_REPORT_(Error('fixture-sensitive-message'));assert.equal(s.logs.length,2);assert.match(s.logs[0],/PATH_NOT_ALLOWED/);assert.match(s.logs[0],/assets\/gemi-reporter.js/);assert.doesNotMatch(s.logs.join(' '),/fixture-sensitive-message/);});
test('18 committed tree readback; mismatch never rolls back',()=>{let s=setup();assert.equal(s.run().commitSha,'new');assert.equal(s.tree().find(e=>e.path===asset).sha,normal);s=setup();s.wrongReadback();assert.throws(()=>s.run(),/COMMIT_READBACK_MISMATCH/);assert.equal(s.patched(),1);assert.equal(s.head(),'new');});
