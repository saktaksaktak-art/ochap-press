'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={window:{location:{search:''}},document:{querySelector:()=>null,querySelectorAll:()=>[],title:''},URLSearchParams,URL};
for(const file of ['consensus','gemi-reporter'])vm.runInNewContext(fs.readFileSync('assets/'+file+'.js','utf8'),ctx);
const {inputStatus,statusLabel}=ctx.window.OchaPGemiInputStatus;
const compare=ctx.window.OchaPConsensus.comparisonStatus;
const date='2026-12-05',policy='ochap.strict-pair.v1',hash=x=>x.repeat(64),id='v1-r1';
const pins={ocha:hash('1'),gemi:hash('2')},read={ocha:hash('5'),gemi:hash('6')};
const cats={main:['1-2-3','1-2-4','1-3-2','1-3-4'],reverse:['2-1-3'],navi:['1-2-5']};
const issue={date,forecast_sha256:pins.ocha,gemi_original_sha256:pins.gemi,comparison_policy:policy,gemi_public_payload_sha256:hash('d')};
const deadline=date+'T12:00:00+09:00';
const race={race_id:id,deadline,reference_only:false,formal_pair_verified:true,reporters:{gemi:{categories:cats}},
 strict_pair_evidence:{schema:policy,status:'match',reference_only:false,date,edition:'M0',race_id:id,
 effective_input_sha256:hash('a'),handoff_sha256:hash('b'),instruction_sha256:hash('c'),instruction_version:'v8',
 original_sha256:pins,freeze_receipt_sha256:{ocha:hash('3'),gemi:hash('4')},read_receipt_sha256:read,
 provider_observation_sha256:{ocha:hash('8'),gemi:hash('9')}}};
const data={date,reporter:'gemi',comparison_policy:policy,shared_input:{effective_input_sha256:hash('a'),sha256:hash('f')},
 instructions:{version:'v8',sha256:hash('c')}};
const rec={status:'published',freeze_at:date+'T06:00:00+09:00',closing_at:deadline,source_ref:'fixture#v1-r1',
 effective_input_sha256:hash('a'),input_read_receipt_sha256:read.gemi,input_handoff_sha256:hash('b'),bets:cats};
const projection={schema_version:'ochap.public.consensus.v1',date,edition:'M0',comparison_policy:policy,source_hashes:pins,races:[race]};
let n=0;
function check(name,want,opts={}){
 const o={meta:data,rec,issue,projection,payloadSha:hash('d'),compare,raceId:id,...opts};
 const s=inputStatus(o.meta,o.rec,o.raceId,o.issue,o.projection,o.payloadSha,o.compare);
 assert.equal(s.status,want,name);assert.equal(s.blocked,opts.blocked??false,name+' display gate');assert.ok(statusLabel(s).length);n++;
}
check('all evidence and display bytes bound','match');
check('padded race id','match',{raceId:'v01-r01'});
check('no public projection','unverified',{projection:null});
check('wrong projection date','unverified',{projection:{...projection,date:'2026-12-04'}});
check('missing issue','unverified',{issue:null});
check('missing payload pin','unverified',{issue:{...issue,gemi_public_payload_sha256:null}});
check('no WebCrypto','unverified',{payloadSha:null});
check('actual raw byte mismatch blocks only integrity failure','mismatch',{payloadSha:hash('e'),blocked:true});
check('missing R02 evidence','unverified',{projection:{...projection,races:[{...race,strict_pair_evidence:{...race.strict_pair_evidence,provider_observation_sha256:undefined}}]}});
check('same R02 receipt','unverified',{projection:{...projection,races:[{...race,strict_pair_evidence:{...race.strict_pair_evidence,provider_observation_sha256:{ocha:hash('8'),gemi:hash('8')}}}]}});
check('missing effective hash, matching base insufficient','unverified',{rec:{...rec,effective_input_sha256:null,input_sha256:hash('a')}});
check('malformed SHA','unverified',{rec:{...rec,effective_input_sha256:'a'.repeat(32)}});
check('different effective SHA','mismatch',{rec:{...rec,effective_input_sha256:hash('e')}});
check('different read receipt','mismatch',{rec:{...rec,input_read_receipt_sha256:hash('e')}});
check('different handoff','mismatch',{rec:{...rec,input_handoff_sha256:hash('e')}});
check('missing instruction','unverified',{meta:{...data,instructions:null}});
check('wrong instruction version','mismatch',{meta:{...data,instructions:{...data.instructions,version:'v9'}}});
check('conflicting own receipt','mismatch',{meta:{...data,input_read_receipt_sha256:hash('e')}});
check('public tickets changed','mismatch',{rec:{...rec,bets:{...cats,main:['1-2-3']}}});
check('missing category','unverified',{rec:{...rec,bets:{main:cats.main}}});
check('duplicate race row','unverified',{projection:{...projection,races:[race,race]}});
check('retrospective','unverified',{rec:{...rec,retrospective:true}});
check('late freeze','unverified',{rec:{...rec,freeze_at:deadline}});
check('deadline mismatch','unverified',{rec:{...rec,closing_at:date+'T13:00:00+09:00'}});
check('issue marked mismatched','mismatch',{issue:{...issue,input_versions_differ:true}});
check('missing comparator','unverified',{compare:null});
check('legacy no SHA','unverified',{meta:{date},rec:{status:'published'},issue:null,projection:null});
check('legacy base equality not effective equality','unverified',{meta:{date,shared_input:{sha256:hash('a')}},rec:{input_sha256:hash('a')},issue:null,projection:null});
check('legacy historical mismatch keeps gate','mismatch',{meta:{date,shared_input:{sha256:hash('a')}},rec:{input_sha256:hash('b')},issue:null,projection:null,blocked:true});
const old=JSON.parse(fs.readFileSync('data/gemi/2026-12-04.json','utf8'));
const oldIssue=JSON.parse(fs.readFileSync('data/issue-index.json','utf8')).issues.find(x=>x.date===old.date);
let count=0;
for(const [rid,record] of Object.entries(old.races)){
 const s=inputStatus(old,record,rid,oldIssue,null,null,compare);assert.notEqual(s.status,'match');assert.equal(s.blocked,false);count++;
}
console.log('R05_TRISTATE '+JSON.stringify({tests:n,old_races:count,legacy_strict_matches:0}));
