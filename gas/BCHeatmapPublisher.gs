/** Aggregate-only heatmap handoff. No BC invocation, private ledger download or new trigger. */
var OCHAP_HEATMAP_PRIVATE_ = 'https://api.github.com/repos/saktaksaktak-art/ochap-hiyori';
var OCHAP_HEATMAP_PUBLIC_ = 'https://api.github.com/repos/saktaksaktak-art/ochap-press/contents/data/bc-heatmap.json';
var OCHAP_HEATMAP_PAGES_ = 'https://saktaksaktak-art.github.io/ochap-press/data/bc-heatmap.json';
var OCHAP_HEATMAP_RECEIPT_ = 'OCHAP_BC_HEATMAP_PUBLISH_RECEIPT_V1';

function OCHAP_HEATMAP_ASSERT_(ok, reason) { if (!ok) throw new Error(reason); }
function OCHAP_HEATMAP_KEYS_(o, ks) {
  return o && typeof o === 'object' && Object.keys(o).sort().join('|') === ks.slice().sort().join('|');
}
function OCHAP_HEATMAP_CORE_(d) {
  var c = Object.assign({}, d); delete c.updated_at; return c;
}
function OCHAP_HEATMAP_CANON_(x) {
  if (Array.isArray(x)) return '[' + x.map(OCHAP_HEATMAP_CANON_).join(',') + ']';
  if (x !== null && typeof x === 'object') return '{' + Object.keys(x).sort().map(function(k) {
    return JSON.stringify(k) + ':' + OCHAP_HEATMAP_CANON_(x[k]);
  }).join(',') + '}';
  return JSON.stringify(x);
}
function OCHAP_HEATMAP_VALIDATE_(d, published) {
  var keys = ['n','accuracy_n','head_hits','main_hits','exacta_hits','stake_yen','return_yen'];
  var fields = ['schema','scope','source_revision','source_blob_sha','ledger_sha256','period_start','period_end','totals','venues'];
  if (published && Object.prototype.hasOwnProperty.call(d,'updated_at')) fields.push('updated_at');
  var names = '桐生 戸田 江戸川 平和島 多摩川 浜名湖 蒲郡 常滑 津 三国 びわこ 住之江 尼崎 鳴門 丸亀 児島 宮島 徳山 下関 若松 芦屋 福岡 唐津 大村'.split(' ');
  var integer = function(n) { return Number.isSafeInteger(n) && n >= 0; };
  OCHAP_HEATMAP_ASSERT_(OCHAP_HEATMAP_KEYS_(d, fields) &&
    d.schema === 'ochap.public.bc_heatmap.v1' && d.scope === 'ocha_M0_formal_period2' &&
    integer(d.source_revision) && /^[a-f0-9]{40}$/.test(d.source_blob_sha) &&
    /^[a-f0-9]{64}$/.test(d.ledger_sha256) &&
    /^\d{4}-\d{2}-\d{2}$/.test(d.period_start) && /^\d{4}-\d{2}-\d{2}$/.test(d.period_end) &&
    d.period_start <= d.period_end && Array.isArray(d.venues) && d.venues.length === 24 &&
    OCHAP_HEATMAP_KEYS_(d.totals, keys), 'INVALID_HEATMAP_SCHEMA');
  var totals = {}; keys.forEach(function(k) { totals[k] = 0; });
  d.venues.forEach(function(v,i) {
    OCHAP_HEATMAP_ASSERT_(OCHAP_HEATMAP_KEYS_(v,['name','venue_code','races']) &&
      v.name === names[i] && v.venue_code === i+1 && Array.isArray(v.races) && v.races.length === 12, 'INVALID_VENUE');
    v.races.forEach(function(c,j) {
      OCHAP_HEATMAP_ASSERT_(OCHAP_HEATMAP_KEYS_(c,keys.concat('race')) && c.race === j+1 &&
        keys.every(function(k) { return integer(c[k]); }) && c.accuracy_n <= c.n &&
        ['head_hits','main_hits','exacta_hits'].every(function(k) { return c[k] <= c.accuracy_n; }) &&
        (c.n || keys.every(function(k) { return c[k] === 0; })) && (c.stake_yen || !c.return_yen), 'INVALID_CELL');
      keys.forEach(function(k) { totals[k] += c[k]; });
    });
  });
  OCHAP_HEATMAP_ASSERT_(totals.n > 0 && keys.every(function(k) { return integer(totals[k]) && totals[k] === d.totals[k]; }), 'INVALID_TOTALS');
  return d;
}
function OCHAP_HEATMAP_PREPARE_(old, incoming, now) {
  OCHAP_HEATMAP_VALIDATE_(old,true); OCHAP_HEATMAP_VALIDATE_(incoming,false);
  OCHAP_HEATMAP_ASSERT_(incoming.source_revision >= old.source_revision && incoming.totals.n >= old.totals.n &&
    incoming.period_start === old.period_start && incoming.period_end >= old.period_end, 'ROLLBACK_REFUSED');
  var same = OCHAP_HEATMAP_CANON_(OCHAP_HEATMAP_CORE_(old)) === OCHAP_HEATMAP_CANON_(incoming);
  OCHAP_HEATMAP_ASSERT_(incoming.source_revision !== old.source_revision || same, 'DIVERGENT_SAME_REVISION');
  return same && old.updated_at && Number.isFinite(Date.parse(old.updated_at)) ? old :
    Object.assign({}, incoming, {updated_at:now.toISOString()});
}
function OCHAP_HEATMAP_STATE_(token) {
  var root=OCHAP_HEATMAP_PRIVATE_;
  var ref=OCHAP_PRESS_GH_REQ_(root+'/git/ref/heads/bc-state','get',null,token);
  var commit=ref.object.sha;
  OCHAP_HEATMAP_ASSERT_(/^[a-f0-9]{40}$/.test(commit),'INVALID_STATE_REF');
  var tree=OCHAP_PRESS_GH_REQ_(root+'/git/commits/'+commit,'get',null,token).tree.sha;
  var entry=OCHAP_PRESS_GH_REQ_(root+'/git/trees/'+tree,'get',null,token);
  var found=entry.tree.filter(function(x){return x.path==='state.json'&&x.type==='blob';});
  OCHAP_HEATMAP_ASSERT_(!entry.truncated&&found.length===1&&/^[a-f0-9]{40}$/.test(found[0].sha),'INVALID_STATE_BLOB');
  return {commit:commit,blob:found[0].sha};
}
function OCHAP_HEATMAP_SHA256_(bytes) {
  return OCHAP_PRESS_HEX_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes));
}
function OCHAP_HEATMAP_UNZIP_(artifact, token) {
  OCHAP_HEATMAP_ASSERT_(!artifact.expired && Number.isSafeInteger(artifact.id) &&
    artifact.size_in_bytes>0 && artifact.size_in_bytes<250000,'INVALID_ARTIFACT');
  var r=UrlFetchApp.fetch(OCHAP_HEATMAP_PRIVATE_+'/actions/artifacts/'+artifact.id+'/zip',{
    headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},
    followRedirects:false,muteHttpExceptions:true});
  OCHAP_HEATMAP_ASSERT_(r.getResponseCode()===302,'ARTIFACT_DOWNLOAD_UNAVAILABLE');
  var h=r.getAllHeaders(), location=h.Location||h.location;
  OCHAP_HEATMAP_ASSERT_(typeof location==='string' && /^https:\/\/[a-z0-9.-]+\.(blob\.core\.windows\.net|actions\.githubusercontent\.com)\//i.test(location),'UNTRUSTED_ARTIFACT_REDIRECT');
  // Never forward the private credential to the signed storage URL.
  var zip=UrlFetchApp.fetch(location,{followRedirects:false,muteHttpExceptions:true});
  OCHAP_HEATMAP_ASSERT_(zip.getResponseCode()===200 && zip.getContent().length<250000,'ARTIFACT_BYTES_UNAVAILABLE');
  var files=Utilities.unzip(zip.getBlob().setContentType('application/zip'));
  OCHAP_HEATMAP_ASSERT_(files.length===2,'INVALID_ARTIFACT_FILE_COUNT');
  var found={};
  files.forEach(function(f){
    var n=f.getName();
    OCHAP_HEATMAP_ASSERT_((n==='bc-heatmap.json'||n==='binding.json')&&!found[n]&&f.getBytes().length<250000,'INVALID_ARTIFACT_FILE');
    found[n]=f;
  });
  OCHAP_HEATMAP_ASSERT_(found['bc-heatmap.json']&&found['binding.json'],'MISSING_ARTIFACT_FILE');
  return {data:JSON.parse(found['bc-heatmap.json'].getDataAsString('UTF-8')),
    binding:JSON.parse(found['binding.json'].getDataAsString('UTF-8')),
    digest:OCHAP_HEATMAP_SHA256_(found['bc-heatmap.json'].getBytes())};
}
function OCHAP_HEATMAP_BIND_(pkg,run,state) {
  var b=pkg.binding,d=OCHAP_HEATMAP_VALIDATE_(pkg.data,false);
  OCHAP_HEATMAP_ASSERT_(OCHAP_HEATMAP_KEYS_(b,['schema','run_id','run_attempt','code_commit','state_commit','source_blob_sha','source_revision','ledger_sha256','aggregate_sha256']) &&
    b.schema==='ochap.bc.heatmap_handoff.v1'&&b.run_id===String(run.id)&&b.run_attempt===String(run.run_attempt)&&
    b.code_commit===run.head_sha&&b.state_commit===state.commit&&b.source_blob_sha===state.blob&&
    d.source_blob_sha===state.blob&&b.source_revision===d.source_revision&&b.ledger_sha256===d.ledger_sha256&&
    b.aggregate_sha256===pkg.digest,'HANDOFF_BINDING_MISMATCH');
  return d;
}
function OCHAP_HEATMAP_FIND_(token,state) {
  var root=OCHAP_HEATMAP_PRIVATE_;
  var runs=OCHAP_PRESS_GH_REQ_(root+'/actions/workflows/backcheck_deterministic.yml/runs?branch=main&event=schedule&status=completed&per_page=4','get',null,token).workflow_runs;
  for(var i=0;i<runs.length;i++){
    var r=runs[i];
    if(r.event!=='schedule'||r.head_branch!=='main'||r.status!=='completed'||!Number.isSafeInteger(r.id)||!Number.isSafeInteger(r.run_attempt))continue;
    var jobs=OCHAP_PRESS_GH_REQ_(root+'/actions/runs/'+r.id+'/attempts/'+r.run_attempt+'/jobs?per_page=100','get',null,token).jobs;
    if(!jobs.some(function(j){return j.name==='public_bc_heatmap'&&j.conclusion==='success';}))continue;
    var list=OCHAP_PRESS_GH_REQ_(root+'/actions/runs/'+r.id+'/artifacts?per_page=100','get',null,token).artifacts;
    var matches=list.filter(function(a){return a.name==='public-bc-heatmap-'+r.id+'-'+r.run_attempt&&!a.expired;});
    OCHAP_HEATMAP_ASSERT_(matches.length<=1,'DUPLICATE_ARTIFACT');
    if(!matches.length)continue;
    var pkg=OCHAP_HEATMAP_UNZIP_(matches[0],token);
    if(pkg.binding.state_commit!==state.commit)continue;
    return OCHAP_HEATMAP_BIND_(pkg,r,state);
  }
  return null;
}
function OCHAP_HEATMAP_READ_(token) {
  var meta=OCHAP_PRESS_GH_REQ_(OCHAP_HEATMAP_PUBLIC_+'?ref=main','get',null,token);
  OCHAP_HEATMAP_ASSERT_(/^[a-f0-9]{40}$/.test(meta.sha)&&meta.encoding==='base64','INVALID_PUBLIC_BLOB');
  return {sha:meta.sha,data:OCHAP_HEATMAP_VALIDATE_(JSON.parse(Utilities.newBlob(Utilities.base64Decode(meta.content.replace(/\s/g,''))).getDataAsString('UTF-8')),true)};
}
function OCHAP_HEATMAP_PAGES_CHECK_(data) {
  var resp=UrlFetchApp.fetch(OCHAP_HEATMAP_PAGES_+'?revision='+data.source_revision+'&check='+Date.now(),{muteHttpExceptions:true,headers:{'Cache-Control':'no-cache'}});
  return resp.getResponseCode()===200 && OCHAP_HEATMAP_CANON_(JSON.parse(resp.getContentText()))===OCHAP_HEATMAP_CANON_(data);
}
function OCHAP_BC_HEATMAP_PUBLISH_TICK_() {
  var props=PropertiesService.getScriptProperties(),readToken=props.getProperty('OCHAP_GITHUB_READ_TOKEN');
  if(!readToken)return {status:'HOLD_EXISTING_READ_CREDENTIAL'};
  var writeToken=OCHAP_PRESS_GET_TOKEN_();
  var state=OCHAP_HEATMAP_STATE_(readToken);
  var previous=null;
  try{previous=JSON.parse(props.getProperty(OCHAP_HEATMAP_RECEIPT_)||'null');}catch(e){}
  // A branch commit can change without changing canonical state.json. Only
  // a completed Git+Pages receipt for that exact state blob can be reused.
  // Keep its original observation time/commit, never fabricate a new receipt.
  if(previous&&previous.status==='PAGES_VERIFIED'&&previous.source_blob_sha===state.blob&&
      /^[a-f0-9]{40}$/.test(previous.state_commit||'')&&/^[a-f0-9]{40}$/.test(previous.public_blob_sha||'')&&
      Number.isInteger(previous.source_revision)&&previous.source_revision>=0&&
      Number.isInteger(previous.n)&&previous.n>=0&&isFinite(Date.parse(previous.checked_at)))return previous;
  var old=OCHAP_HEATMAP_READ_(writeToken),desired=old.data,wrote=false;
  if(old.data.source_blob_sha!==state.blob){
    var incoming=OCHAP_HEATMAP_FIND_(readToken,state);
    if(!incoming)return {status:'HOLD_CURRENT_HANDOFF_NOT_READY',state_commit:state.commit};
    desired=OCHAP_HEATMAP_PREPARE_(old.data,incoming,new Date());
    OCHAP_HEATMAP_ASSERT_(OCHAP_HEATMAP_STATE_(readToken).commit===state.commit,'STATE_ADVANCED');
    if(OCHAP_HEATMAP_CANON_(old.data)!==OCHAP_HEATMAP_CANON_(desired)){
      var content=Utilities.base64Encode(Utilities.newBlob(JSON.stringify(desired)+'\n').getBytes());
      OCHAP_PRESS_GH_REQ_(OCHAP_HEATMAP_PUBLIC_,'put',{message:'Refresh verified formal BC heatmap',branch:'main',sha:old.sha,content:content},writeToken);
      wrote=true;
    }
  }
  // If no write took place the initial verified Git read is the readback;
  // pending Pages verification must still run, and writes always read back.
  var saved=wrote?OCHAP_HEATMAP_READ_(writeToken):old;
  OCHAP_HEATMAP_ASSERT_(OCHAP_HEATMAP_CANON_(saved.data)===OCHAP_HEATMAP_CANON_(desired),'PUBLIC_GIT_READBACK_MISMATCH');
  var verified=false;
  try{verified=OCHAP_HEATMAP_PAGES_CHECK_(desired);}catch(e){}
  var receipt={status:verified?'PAGES_VERIFIED':'GIT_VERIFIED_PAGES_PENDING',state_commit:state.commit,source_blob_sha:state.blob,
    source_revision:desired.source_revision,n:desired.totals.n,period_end:desired.period_end,public_blob_sha:saved.sha,checked_at:new Date().toISOString()};
  props.setProperty(OCHAP_HEATMAP_RECEIPT_,JSON.stringify(receipt));return receipt;
}

/** Read-only runtime preflight; no BC invocation, Git writes or trigger changes. */
function OCHAP_BC_HEATMAP_STATUS() {
  var props=PropertiesService.getScriptProperties(),token=props.getProperty('OCHAP_GITHUB_READ_TOKEN');
  if(!token)return {status:'HOLD_EXISTING_READ_CREDENTIAL'};
  var report={status:'HOLD',checked_at:new Date().toISOString()};
  try {
    var state=OCHAP_HEATMAP_STATE_(token);
    report.state_ref_read=true;
    report.state_commit=state.commit;
    var runs=OCHAP_PRESS_GH_REQ_(OCHAP_HEATMAP_PRIVATE_+'/actions/workflows/backcheck_deterministic.yml/runs?branch=main&event=schedule&per_page=1','get',null,token);
    report.actions_read=Array.isArray(runs.workflow_runs);
    if(runs.workflow_runs.length){
      var id=runs.workflow_runs[0].id;
      var artifacts=OCHAP_PRESS_GH_REQ_(OCHAP_HEATMAP_PRIVATE_+'/actions/runs/'+id+'/artifacts?per_page=1','get',null,token);
      report.artifact_list_read=Array.isArray(artifacts.artifacts);
    }
    var writeToken=OCHAP_PRESS_GET_TOKEN_();
    var pub=OCHAP_HEATMAP_READ_(writeToken);
    report.public_read=true;report.source_revision=pub.data.source_revision;
    report.pages_readback=OCHAP_HEATMAP_PAGES_CHECK_(pub.data);
    report.public_matches_current_state=pub.data.source_blob_sha===state.blob;
    report.status=report.actions_read&&report.artifact_list_read?'READ_ONLY_PREFLIGHT_PASS':'HOLD_ARTIFACT_ACCESS';
    // No write probe here: existing credential write capability is verified on real publication only.
  } catch(e) { report.status='HOLD_RUNTIME_ACCESS_OR_READBACK'; }
  console.log(JSON.stringify(report));return report;
}
