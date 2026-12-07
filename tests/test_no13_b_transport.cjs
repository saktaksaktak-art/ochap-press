const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {gzipSync}=require('node:zlib');
const {webcrypto}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const src=fs.readFileSync('assets/reader-transport.js','utf8');
const hit=fs.readFileSync('assets/hit-reporters.js','utf8');
const day='2026-12-07',other='2026-12-06';
const path='data/gemi/'+day+'.json.gz.b64.txt';
const feed=(date=day,checked='2026-12-07T12:00:00+09:00')=>({schema_version:'1.0',date,checked_at_jst:checked,races:[]});
const rec={status:'published',closing_at:'2026-12-07T12:00:00+09:00',marks:{main:'1'},bets:{main:['1-2-3']}};
const doc={date:day,reporter:'gemi',races:{'v1-r1':rec}};
const raw=Buffer.from(JSON.stringify(doc,null,2)+'\n');
function setup(handler,extra={}){
  let time=Date.parse('2026-12-07T10:00:00+09:00'),calls=[],events=[];
  class Clock extends Date{static now(){return time}}
  const window={__OCHAP_SELECTED_DATE__:day,__OCHAP_ISSUE_INDEX__:{issues:[{date:day,gemi_json:path,...extra}]},dispatchEvent:e=>events.push(e),DecompressionStream};
  const ctx=vm.createContext({window,Date:Clock,fetch:async(...args)=>{calls.push(args[0]);return handler(...args)},Response,Blob,DecompressionStream,TextDecoder,Uint8Array,atob,CustomEvent,crypto:webcrypto});
  vm.runInContext(src,ctx);
  return {ctx,t:window.OchaPReaderTransport,window,calls,events,advance:n=>{time+=n}};
}
const packed=()=>new Response(gzipSync(raw).toString('base64')+'\n');
test('result concurrent callers share one request and bounded 10s reuse',async()=>{
  const s=setup(()=>new Response(JSON.stringify(feed())));
  const [a,b]=await Promise.all([s.t.readResult(day),s.t.readResult(day)]);
  assert.equal(a,b);assert.equal(s.calls.length,1);
  s.advance(9999);await s.t.readResult(day);assert.equal(s.calls.length,1);
  s.advance(1);await s.t.readResult(day);assert.equal(s.calls.length,2);
});
test('result dates are isolated and invalid date never fetches',async()=>{
  const s=setup(url=>new Response(JSON.stringify(feed(url.includes(other)?other:day))));
  const [a,b,c]=await Promise.all([s.t.readResult(day),s.t.readResult(other),s.t.readResult('../private')]);
  assert.equal(a.date,day);assert.equal(b.date,other);assert.equal(c,null);assert.equal(s.calls.length,2);
});
test('failed response never becomes successful cache; next call recovers',async()=>{
  let n=0;const s=setup(()=>++n===1?new Response('',{status:503}):new Response(JSON.stringify(feed())));
  assert.equal(await s.t.readResult(day),null);
  assert.equal((await s.t.readResult(day)).date,day);assert.equal(s.calls.length,2);
});
test('invalid schema and wrong date rejected without suppressing correction',async()=>{
  let n=0;const s=setup(()=>new Response(JSON.stringify(++n===1?feed(other):feed())));
  assert.equal(await s.t.readResult(day),null);assert.equal((await s.t.readResult(day)).date,day);
});
test('result refresh returns authoritative correction including empty valid feed',async()=>{
  let n=0;const s=setup(()=>new Response(JSON.stringify({...feed(),races:++n===1?[{race_no:1}]:[]})));
  assert.equal((await s.t.readResult(day)).races.length,1);s.advance(10000);assert.equal((await s.t.readResult(day)).races.length,0);
});
test('compressed Gemi shared bytes retain exact whitespace and one decode',async()=>{
  const s=setup(packed);const [a,b]=await Promise.all([s.t.readGemi(day,path),s.t.readGemi(day,path)]);
  assert.equal(a,b);assert.deepEqual(Buffer.from(a.bytes),raw);assert.equal(a.doc.date,day);assert.equal(s.calls.length,1);assert.equal(s.events.length,1);
});
test('wrong path or mismatched date cannot populate indexed Gemi data',async()=>{
  const s=setup(()=>new Response(JSON.stringify({...doc,date:other})));
  assert.equal(await s.t.readGemi(day,'data/gemi/'+other+'.json'),null);
  assert.equal(await s.t.readGemi(day,'data/gemi/'+day+'.json'),null);assert.equal(s.calls.length,1);
});
test('Gemi failure coalesces, cools down, then recovers on next caller',async()=>{
  let n=0;const s=setup(()=>++n===1?new Response('',{status:503}):packed());
  assert.deepEqual(await Promise.all([s.t.readGemi(day,path),s.t.readGemi(day,path)]),[null,null]);
  assert.equal(await s.t.readGemi(day,path),null);assert.equal(s.calls.length,1);
  s.advance(10000);assert.equal((await s.t.readGemi(day,path)).doc.date,day);assert.equal(s.calls.length,2);assert.equal(s.events.length,1);
});
test('hit loader evicts partial-failure promise and recovers without changing pending gate',async()=>{
  let n=0;const s=setup(()=>++n===1?new Response('',{status:503}):packed());
  vm.runInContext(hit,s.ctx);
  assert.equal((await s.window.OchaPHitReporters.load(day))['v1-r1'],undefined);
  s.advance(10000);const recovered=await s.window.OchaPHitReporters.load(day);
  assert.equal(recovered['v1-r1'].gemi.main[0],'1-2-3');assert.equal(s.calls.length,2);
  const held=setup(packed,{gemi_publication_pending:true});vm.runInContext(hit,held.ctx);
  assert.equal((await held.window.OchaPHitReporters.load(day))['v1-r1'],undefined);
});
test('actual SHA evidence stays bound to exact indexed bytes',async()=>{
  const sha=Buffer.from(await webcrypto.subtle.digest('SHA-256',raw)).toString('hex');
  for(const pin of [sha,'0'.repeat(64)]){
    const s=setup(packed,{gemi_public_sha256:pin,gemi_first_publication_confirmed_at_jst:'2026-12-07T07:00:00+09:00'});
    vm.runInContext(hit,s.ctx);
    const a=await s.window.OchaPHitReporters.load(day);
    if(pin===sha)assert.equal(a['v1-r1']?.gemiTiming.verified_public_sha256,sha);
    else {assert.equal(a['v1-r1']?.gemiTiming.verified_public_sha256,undefined);assert.equal(a['v1-r1']?.gemi.main[0],'1-2-3');}
  }
});
test('plain legacy indexed payload retains exact bytes without gzip support',async()=>{
  const s=setup(()=>new Response(raw));delete s.window.DecompressionStream;
  const a=await s.t.readGemi(day,'data/gemi/'+day+'.json');assert.deepEqual(Buffer.from(a.bytes),raw);
});
test('syntax and transport wiring retain protected reader checks',()=>{
  for(const f of ['reader-transport','gemi-reporter','hit-reporters','forecast-settlement','press-roles','consensus','special-races']){
    new vm.Script(fs.readFileSync('assets/'+f+'.js','utf8'));
  }
  const i=fs.readFileSync('index.html','utf8');
  assert(i.indexOf('reader-transport.js')<i.indexOf('hit-reporters.js'));
  const l=fs.readFileSync('scripts/check_press_ui_lock.sh','utf8');
  const matches=[...l.matchAll(/^check "index\.html" "([a-f0-9]{40})"/gm)];
  assert.equal(matches.length,1);
  assert.equal(execFileSync('git',['hash-object','index.html'],{encoding:'utf8'}).trim(),matches[0][1]);
});

test('manual refresh bypasses success cache but shares ongoing request',async()=>{
  let n=0;const s=setup(()=>new Response(JSON.stringify({...feed(),races:[{race_no:++n}]})));
  assert.equal((await s.t.readResult(day)).races[0].race_no,1);
  assert.equal((await s.t.readResult(day)).races[0].race_no,1);
  const [a,b,c]=await Promise.all([s.t.readResult(day,{force:true}),s.t.readResult(day,{force:true}),s.t.readResult(day)]);
  assert.equal(a,b);assert.equal(b,c);assert.equal(a.races[0].race_no,2);assert.equal(s.calls.length,2);
  assert.equal((await s.t.readResult(day)).races[0].race_no,2);assert.equal(s.calls.length,2);
});
test('failed forced refresh does not cache failure and next caller recovers',async()=>{
  let n=0;const s=setup(()=>++n===2?new Response('',{status:503}):new Response(JSON.stringify({...feed(),races:[{race_no:n}]})));
  assert.equal((await s.t.readResult(day)).races[0].race_no,1);
  assert.equal(await s.t.readResult(day,{force:true}),null);
  assert.equal((await s.t.readResult(day)).races[0].race_no,3);assert.equal(s.calls.length,3);
});
