'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),zlib=require('node:zlib');
const {assess,decodePayload,digest}=require('./r05_policy_review');
const date='2026-12-05',rid='v1-r1',hash=x=>x.repeat(64),policy='ochap.strict-pair.v1';
const deadline=date+'T12:00:00+09:00',cats={main:['1-2-3','1-2-4','1-3-2','1-3-4'],reverse:['2-1-3'],navi:['1-2-5']};
function fixture(){
 const pins={ocha:hash('1'),gemi:hash('2')};
 const rec={status:'published',freeze_at:date+'T06:00:00+09:00',closing_at:deadline,source_ref:'fixture',input_sha256:hash('a'),effective_input_sha256:hash('a'),input_read_receipt_sha256:hash('6'),input_handoff_sha256:hash('b'),bets:cats};
 const meta={date,reporter:'gemi',comparison_policy:policy,shared_input:{sha256:hash('a'),effective_input_sha256:hash('a')},instructions:{version:'v8',sha256:hash('c')},races:{[rid]:rec}};
 const proof={schema:policy,status:'match',reference_only:false,date,edition:'M0',race_id:rid,effective_input_sha256:hash('a'),handoff_sha256:hash('b'),instruction_sha256:hash('c'),instruction_version:'v8',original_sha256:pins,freeze_receipt_sha256:{ocha:hash('3'),gemi:hash('4')},read_receipt_sha256:{ocha:hash('5'),gemi:hash('6')},provider_observation_sha256:{ocha:hash('8'),gemi:hash('9')}};
 const projection={date,edition:'M0',comparison_policy:policy,source_hashes:pins,races:[{race_id:rid,deadline,reference_only:false,formal_pair_verified:true,strict_pair_evidence:proof,reporters:{gemi:{categories:cats}}}]};
 const issue={date,comparison_policy:policy,forecast_sha256:pins.ocha,gemi_original_sha256:pins.gemi};
 return {meta,rec,proof,projection,issue};
}
function bytes(f){return Buffer.from(JSON.stringify(f.meta)+'\n');}
let n=0;
function check(label,edit,status,display,blocked,encoding='plain'){
 const f=fixture();edit(f);const raw=bytes(f);
 if(f.issue.gemi_public_payload_sha256===undefined&&!f.noPin)f.issue.gemi_public_payload_sha256=digest(raw);
 const payload=encoding==='plain'?raw:Buffer.from(zlib.gzipSync(raw).toString('base64'));
 const r=assess(payload,encoding,f.issue,f.projection,rid);
 assert.equal(r.status,status,label);assert.equal(r.display,display,label);assert.equal(r.blocked,blocked,label);
 assert.equal(r.formalBCDecision,null);assert.equal(r.formalWrites,0);assert.equal(r.uiAuditText,'');n++;
}
check('synthetic declared match',()=>{},'DECLARED_PREDEADLINE_BINDING_MATCH',true,false);
check('gzip exact decoded bytes',()=>{},'DECLARED_PREDEADLINE_BINDING_MATCH',true,false,'base64gzip');
check('legacy input mismatch not integrity',f=>{delete f.meta.comparison_policy;delete f.issue.comparison_policy;f.projection=null;f.rec.input_sha256=hash('e');f.rec.effective_input_sha256=hash('e');},'MISMATCH_ABORT',true,false);
check('today issue flag',f=>{f.issue.reporter_input_versions_differ=true;},'MISMATCH_ABORT',true,false);
check('effective mismatch',f=>{f.rec.effective_input_sha256=hash('e');},'MISMATCH_ABORT',true,false);
check('actual payload mismatch overrides input difference',f=>{f.issue.gemi_public_payload_sha256=hash('0');f.issue.reporter_input_versions_differ=true;},'MISMATCH_ABORT',false,true);
check('pin absent',f=>{f.noPin=true;},'UNVERIFIED_HOLD',true,false);
check('provider missing',f=>{delete f.proof.provider_observation_sha256;},'UNVERIFIED_HOLD',true,false);
check('same receipt',f=>{f.proof.read_receipt_sha256.ocha=f.proof.read_receipt_sha256.gemi;},'UNVERIFIED_HOLD',true,false);
check('late is not automatic BC exclusion',f=>{f.rec.freeze_at=deadline;},'UNVERIFIED_HOLD',true,false);
check('wrong issue day',f=>{f.issue.date='2026-12-04';},'UNVERIFIED_HOLD',false,false);
check('duplicate normalized race',f=>{f.meta.races['v01-r01']=f.rec;},'UNVERIFIED_HOLD',false,false);
check('missing original',f=>{delete f.meta.races[rid];},'UNVERIFIED_HOLD',false,false);
check('ticket binding mismatch',f=>{f.rec.bets={...cats,main:['1-2-3']};},'MISMATCH_ABORT',true,false);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const issue=read('data/issue-index.json').issues.find(x=>x.date===date);
const projection=read('data/consensus/'+date+'.json');
const raw=fs.readFileSync('data/gemi/'+date+'.json'),gz=fs.readFileSync(issue.gemi_json);
const a=decodePayload(raw),b=decodePayload(gz,'base64gzip');
assert.equal(Object.keys(a.meta.races).length,168);
assert.deepEqual(a.meta,b.meta);
const result=Object.keys(a.meta.races).map(id=>assess(raw,'plain',issue,projection,id));
assert.equal(result.filter(x=>x.display).length,168);assert.ok(result.every(x=>!x.blocked&&x.status==='MISMATCH_ABORT'&&x.formalBCDecision===null&&x.uiAuditText===''));
const ctx={window:{},fetch:async()=>({ok:false})};
for(const name of ['consensus','hit-reporters','special-races'])vm.runInNewContext(fs.readFileSync('assets/'+name+'.js','utf8'),ctx);
const normalized=ctx.window.OchaPConsensus.normalizePublishedData(projection);
const picks=ctx.window.OchaPSpecial.select(projection,issue);
const report={delta_tests:n,actual_races:result.length,display_allowed:result.filter(x=>x.display).length,strict_claims:result.filter(x=>x.status==='DECLARED_PREDEADLINE_BINDING_MATCH').length,actual_payload_pin_present:!!issue.gemi_public_payload_sha256,plain_sha256:a.sha256,gzip_expanded_sha256:b.sha256,decoded_bytes_equal:a.sha256===b.sha256,exacta:normalized.races.filter(r=>r.exacta.length).length,trifecta:normalized.races.filter(r=>r.trifecta.length).length,super_teppan:Array.from(picks.values()).filter(p=>p.special_teppan.length===4).length,myoumi:Array.from(picks.values()).filter(p=>p.special_myoumi.length).length,union:picks.size,formal_writes:0,live_ui_connected:false};
assert.equal(report.exacta,147);assert.equal(report.trifecta,167);assert.equal(report.super_teppan,22);assert.equal(report.union,36);
console.log('R05_DELTA '+JSON.stringify(report));if(process.env.RUNNER_TEMP)fs.writeFileSync(process.env.RUNNER_TEMP+'/r05-policy-report.json',JSON.stringify(report,null,2));
