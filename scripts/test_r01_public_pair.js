'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={window:{},URL,fetch:async()=>({ok:false})};
for(const name of ['consensus','hit-reporters','special-races'])vm.runInNewContext(fs.readFileSync('assets/'+name+'.js','utf8'),ctx);
const {comparisonStatus,comparisonRows}=ctx.window.OchaPConsensus;
const {select}=ctx.window.OchaPSpecial;
const date='2026-12-05',policy='ochap.strict-pair.v1',hash=x=>x.repeat(64);
const pins={ocha:hash('1'),gemi:hash('2')};
const issue={date,forecast_sha256:pins.ocha,gemi_original_sha256:pins.gemi,comparison_policy:policy};
const cats={main:['1-2-3','1-2-4','1-3-2','1-3-4'],reverse:[],navi:[]};
const race={race_id:'v1-r1',venue_code:1,race_no:1,venue:'桐生',deadline:date+'T12:00:00+09:00',
 pair_timing_eligible:true,reference_only:false,formal_pair_verified:true,exacta:['1-2','1-3'],trifecta:cats.main,
 reporters:{ocha:{categories:cats},gemi:{categories:cats}},
 strict_pair_evidence:{schema:policy,status:'match',reference_only:false,date,edition:'M0',race_id:'v1-r1',
 effective_input_sha256:hash('a'),handoff_sha256:hash('b'),instruction_sha256:hash('c'),instruction_version:'v8',
 original_sha256:pins,freeze_receipt_sha256:{ocha:hash('3'),gemi:hash('4')},read_receipt_sha256:{ocha:hash('5'),gemi:hash('6')},
 provider_observation_sha256:{ocha:hash('8'),gemi:hash('9')}}};
const data={schema_version:'ochap.public.consensus.v1',date,edition:'M0',comparison_policy:policy,source_hashes:pins,races:[race]};
const cmp=(r=race,d=data,i=issue)=>comparisonStatus(d,r,i);
assert.equal(cmp(),'match');
assert.equal(cmp({...race,strict_pair_evidence:undefined}),'unverified');
assert.equal(cmp({...race,strict_pair_evidence:{...race.strict_pair_evidence,status:'mismatch'}}),'mismatch');
assert.equal(cmp({...race,strict_pair_evidence:{...race.strict_pair_evidence,effective_input_sha256:undefined},input_sha256:hash('a')}),'unverified');
assert.equal(cmp({...race,strict_pair_evidence:{...race.strict_pair_evidence,read_receipt_sha256:{ocha:hash('5'),gemi:hash('5')}}}),'unverified');
assert.equal(cmp(race,data,{...issue,forecast_sha256:hash('7')}),'unverified');
assert.equal(cmp(race,data,null),'unverified');
assert.equal(cmp(race,data,{...issue,post_deadline_reference_races:[race.race_id]}),'unverified');
assert.equal(cmp(race,{...data,input_versions_differ:true}),'mismatch');
assert.equal(cmp(race,{...data,comparison_policy:undefined},{...issue,comparison_policy:undefined}),'legacy');
const reference={...race,strict_pair_evidence:undefined};
assert.equal(comparisonRows(data,[race,reference],issue,'strict').length,1);
assert.equal(comparisonRows(data,[race,reference],issue,'reference').length,1);
assert.equal(select(data,issue).size,1);
assert.equal(select({...data,races:[reference]},issue).size,0);
assert.equal(select({...data,comparison_policy:undefined,races:[reference]},issue).size,0);
const old=JSON.parse(fs.readFileSync('data/consensus/2026-12-04.json','utf8'));
assert.equal(comparisonStatus(old,old.races[0],{date:old.date}),'legacy');
assert.equal(comparisonRows(old,old.races,{date:old.date},'strict').length,old.races.length);
console.log('R01_PUBLIC_SCOPE 17/17 PASS: prospective strict/reference separation; historical data unchanged');
