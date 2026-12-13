'use strict';
// Historical real regression: immutable good/bad snapshots and current reader.
const fs=require('node:fs'),vm=require('node:vm'),zlib=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const date='2026-12-13',path='data/consensus/'+date+'.json';
const historical=ref=>JSON.parse(execFileSync('git',['show',ref+':'+path],{encoding:'utf8',maxBuffer:8*1024*1024}));
const good=historical('5d8c101d211074b513903cce6e039ae6bebb0328');
const stale=historical('eee4a9c424fbef0bf74d5e89ba5545385eaa7b4a');
const issue=JSON.parse(fs.readFileSync('data/issue-index.json')).issues.find(i=>i.date===date);
const decode=p=>zlib.gunzipSync(Buffer.from(fs.readFileSync(p,'utf8'),'base64'));
const html=decode(issue.path),rawGemi=decode(issue.gemi_json),gemi=JSON.parse(rawGemi);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
assert.equal(sha(html),good.public_source_hashes.newspaper_html_sha256);
assert.equal(sha(rawGemi),good.public_source_hashes.gemi_public_json_sha256);
const marks={};
for(const m of html.toString('utf8').matchAll(/<article\b[^>]*\bid="(v\d+-r\d+)"[^>]*>([\s\S]*?)<\/article>/g)){
  const lead=m[2].match(/<([a-z0-9]+)\b[^>]*\bclass="[^"]*\blead\b[^"]*"[^>]*>([\s\S]*?)<\/\1>/i);
  const mark=lead?.[2].replace(/<[^>]+>/g,'').match(/◎\s*([1-6])/);
  if(mark)marks[m[1]]=mark[1];
}
assert.equal(Object.keys(marks).length,204);
const forecasts=Object.fromEntries(good.races.map(r=>{
  const g=gemi.races[r.race_id];
  return [r.race_id,{ocha:{...r.reporters.ocha.categories,published_main_mark:marks[r.race_id]},
    gemi:{...g.bets,published_main_mark:String(g.marks?.main??'')},
    gemiTiming:{closing_at:g.closing_at,freeze_at:g.freeze_at,frozen_before_race_closing:g.frozen_before_race_closing,observed_public_sha256:sha(rawGemi)}}];
}));
const mk=()=>({children:[],textContent:'',append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x}});
const headers=Object.fromEntries(good.races.map(r=>[r.race_id,mk()]));
for(const h of Object.values(headers))h.querySelector=()=>h.children.length?h.children[0]:null;
async function run(data,forecasts){
  const document={createElement:mk,querySelectorAll:()=>[],getElementById:id=>({querySelector:()=>headers[id]})};
  const context={window:{},document,fetch:async()=>({ok:true,json:async()=>data})};
  for(const f of ['consensus','hit-reporters','special-races','live-results'])
    vm.runInNewContext(fs.readFileSync('assets/'+f+'.js','utf8'),context);
  const api=context.window.OchaPSpecial,picks=await api.load(date,issue,forecasts);
  return {api,picks};
}
(async()=>{
  const {api,picks}=await run(good,forecasts);
  assert.equal(picks.incomplete,false);
  assert.equal(picks.size,49);
  assert.equal([...picks.values()].filter(p=>p.special_teppan.length).length,24);
  assert.equal([...picks.values()].filter(p=>p.special_myoumi.length).length,25);
  assert.ok([...picks.values()].every(p=>p.reference_only&&p.reader_timing_verified&&p.reference_timing_unverified));
  api.tagForecastCards(picks);
  assert.equal(Object.values(headers).filter(h=>h.children.length).length,49);
  api.tagForecastCards(picks);
  assert.ok(Object.values(headers).every(h=>h.children.length<=1));
  const rows=JSON.parse(fs.readFileSync('data/public-results/'+date+'.json')).races;
  assert.equal(api.score(rows,picks,'special_teppan').target,24);
  assert.equal(api.score(rows,picks,'special_myoumi').target,25);
  const wrong=Object.fromEntries(Object.entries(forecasts).map(([id,f])=>[id,{...f,gemiTiming:{...f.gemiTiming,observed_public_sha256:'0'.repeat(64)}}]));
  assert.equal(api.score(rows,api.select(good,issue,wrong),'special_teppan').target,0);
  const bad=await run(stale,{}),root=mk();bad.api.mount(root,bad.picks,()=>{});
  assert.equal(bad.picks.incomplete,true);assert.equal(bad.picks.size,0);
  assert.ok(root.children[1].textContent.includes('確認中'));
  const zero={...good,races:good.races.map(r=>({...r,reporters:{...r.reporters,gemi:{...r.reporters.gemi,categories:{...r.reporters.gemi.categories,main:['1-2-3']}}}}))};
  const z=await run(zero,{}),empty=mk();z.api.mount(empty,z.picks,()=>{});
  assert.equal(z.picks.incomplete,false);assert.equal(z.picks.size,0);
  assert.ok(empty.children[1].textContent.includes('ありません'));
  console.log('PASS No16-D recurrence: 204R source hashes, 24 iron, 25 myoumi, 49 tags, verified reader-only score, stale vs zero');
})().catch(e=>{console.error(e);process.exitCode=1;});
