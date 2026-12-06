const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('assets/gemi-reporter.js','utf8');
const slice=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const context=vm.createContext({});
vm.runInContext(
  slice('  const esc =','  const BOAT_PALETTE')+
  slice('  function boatBadge','  // Build Gemi')+
  'let records={};let issueDate="2026-12-06";let sharedInputMeta=null;'+
  'function buildGemiSlitSvg(){return ""} function buildGemi1MSvg(){return "SVG"}'+
  slice('  function resolveRaceRecord','  const WRONG_REPORTER_LABEL')+
  'globalThis.api={mainTicketReason,renderRankedMain,editorialBranch,completeTurnBranch,gemiContent,gemiQuickBanner,set(r,d){records=r;issueDate=d||"2026-12-06"}}',context);
const api=context.api;
const base={status:'published',freeze_at:'2026-12-06T06:00:00+09:00',source_ref:'fixture',marks:{main:4},bets:{main:['4-3-2','4-3-1'],reverse:['1-2-3'],navi:[]},reason:'Gemi original',scenarios:{escape:'original escape',collapse:'original collapse'},diagrams:{escape_branch:{winner:1,method:'逃げ',order_2nd:[3,2],order_3rd:[2,5]},collapse_branch:{winner:4,method:'差し',order_2nd:[3],order_3rd:[1,2]}},main_rank_reasons:[{ticket:'4-3-1',rank:2,reason:'second'},{ticket:'4-3-2',rank:1,reason:'first <tag>'}]};
const render=(r,date)=>{api.set({'v2-r1':r},date);return api.gemiContent('v2-r1',null)};
test('ranked reasons match explicit ticket not array position; escape text',()=>{const h=render(base);assert.match(h,/data-ticket="4-3-2"[\s\S]*?1位[\s\S]*?first &lt;tag&gt;/);assert.match(h,/data-ticket="4-3-1"[\s\S]*?2位[\s\S]*?second/);assert.ok(!h.includes('<tag>'));assert.ok(h.indexOf('first &lt;tag&gt;')<h.indexOf('second'));});
test('legacy positional reason and ticket-keyed map',()=>{assert.equal(api.mainTicketReason({...base,main_rank_reasons:['legacy']},'4-3-2',0).reason,'legacy');assert.equal(api.mainTicketReason({...base,main_rank_reasons:[],main_rank_reasons_by_ticket:{'4-3-2':'map'}},'4-3-2',0).reason,'map');});
test('wrong ticket object never attached by position',()=>{const r={...base,main_rank_reasons:[{ticket:'2-1-3',rank:1,reason:'WRONG'}]};assert.ok(!render(r).includes('WRONG'));});
test('missing branch data not invented, including old diagram mode',()=>{const r={...base,diagrams:{},scenarios:{}};for(const day of ['2026-12-06','2026-11-06']){const h=render(r,day);assert.match(h,/2着：未登録/);assert.match(h,/3着：未登録/);assert.ok(!h.includes('まくり差し'));assert.ok(!h.includes('SVG'));assert.ok(!h.includes('1-2-流'));}});
test('legacy alias ranks and explicit scenarios retained',()=>{const r={...base,diagrams:{escape_branch:{paused_winner_reference:1,method:'逃げ',order2:[2],order3:[3]},collapse_branch:{winner:4,method:'差し',order2:[1],order3:[5]}}};const h=render(r);assert.match(h,/original escape/);assert.match(h,/original collapse/);assert.match(h,/差し/);assert.match(h,/2着：<span class="boat b2">2/);});
test('different reporter marks and missing race remain isolated',()=>{api.set({'v2-r1':base,'v2-r2':{...base,marks:{main:2},reason:'OTHER RECORD',main_rank_reasons:[]}});const a=api.gemiContent('v2-r1',null);const b=api.gemiContent('v2-r2',null);assert.ok(!a.includes('OTHER RECORD'));assert.ok(!b.includes('first &lt;tag&gt;'));assert.match(api.gemiContent('v2-r3',null),/原稿未登録/);assert.match(b,/OTHER RECORD/);});
test('missing quick bar has no fabricated axis or four-ticket count',()=>{api.set({'v2-r1':{...base,bets:{},diagrams:{}}});const h=api.gemiQuickBanner('v2-r1');assert.ok(!h.includes('本線4点'));assert.ok(!h.includes('見送り'));});
const st=fs.readFileSync('assets/reader-st-supplement.js','utf8');
function fixture({numeric=false,valid=true,network=false,lazy=false}={}){
 const cell=t=>({textContent:t,hasAttribute(){return false},setAttribute(){}});
 const rows=Array.from({length:6},(_,i)=>({cells:[cell(String(i+1)),cell('未取得'),cell(i===0&&numeric?'0':i===2?'0':'未取得'),cell('未取得')]}));
 if(!valid)rows[1].cells[0].textContent='9';
 const table={tHead:{rows:[{cells:['艇','ST安定%','抜出%','出遅%'].map(cell)}]},tBodies:[{rows}],dataset:{},closest(){return this},before(){},previousElementSibling:null};
 const detail={dataset:{richKey:'v2-r1:st'},querySelector:()=>cell('03 ST詳細'),querySelectorAll:()=>lazy?[]:[table]};
 const article={id:'v2-r1',dataset:{venue:'2',race:'1',deadline:'2026-12-06T10:45:00+09:00'},querySelectorAll:()=>[detail]};
 const root={querySelectorAll:()=>[article]};let observer;
 vm.runInNewContext(st,{window:{__OCHAP_SELECTED_DATE__:'2026-12-06'},document:{getElementById:()=>root,addEventListener(){}},MutationObserver:class{constructor(f){observer=f}observe(){}},fetch:async()=>({ok:network,json:async()=>({})}),setInterval(){},Date});
 return {rows,hydrate(){lazy=false;observer([{target:{closest:()=>article}}]);}};
}
test('ST target-only change without supplement; zero and other missing preserved',()=>{const {rows}=fixture();assert.equal(rows[0].cells[2].textContent,'対象外');assert.equal(rows[1].cells[2].textContent,'未取得');assert.equal(rows[2].cells[2].textContent,'0');assert.equal(rows[0].cells[1].textContent,'未取得');});
test('ST numeric original and malformed table untouched',()=>{assert.equal(fixture({numeric:true}).rows[0].cells[2].textContent,'0');assert.equal(fixture({valid:false}).rows[0].cells[2].textContent,'未取得');});
test('lazy ST table annotation even without supplement',()=>{const f=fixture({lazy:true});assert.equal(f.rows[0].cells[2].textContent,'未取得');f.hydrate();assert.equal(f.rows[0].cells[2].textContent,'対象外');});
