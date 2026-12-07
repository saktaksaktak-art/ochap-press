import test from 'node:test';
import assert from 'node:assert/strict';
import {digest,authenticate,validatePayload,raceMatches,planRows} from '../assets/reader-method-supplement.mjs';
const day='2026-12-07', h='a'.repeat(64), p='b'.repeat(64), e='c'.repeat(64);
const rows=Array.from({length:6},(_,i)=>({boat:i+1,registration_number:String(4001+i),
 sample_count:10,status:'observed',rates:[i<2?50:null,0,20,5],
 source_html_sha256:h,source_sha256:h,fetched_at:'2026-12-06T00:00:00+09:00',
 available_at_jst:'2026-12-06T01:00:00+09:00'}));
const race={reporter:'ocha',deadline_jst:day+'T09:00:00+09:00',rows};
const payload={schema:'ochap.public-method-supplement.v1',date:day,reporter:'ocha',scope:'national_all_6m',archive_sha256:h,parent_sha256:p,effective_sha256:e,races:{'v10-r1':race}};
const binding={date:day,reporter:'ocha',archive_sha256:h,parent_sha256:p,effective_sha256:e,payload_sha256:h};
const issue={date:day,reporters:{ocha:{input_sha256:p}}};
const valid=(x=payload,b=binding,i=issue)=>validatePayload(x,b,i);
const change=fn=>{const x=structuredClone(payload);fn(x);return x;};
const headers=['艇/C','母数','逃げ／逃し','差し','まくり','まくり差し'];
const regs=rows.map(x=>x.registration_number);
const match=(reporter='ocha',reg=regs,caption='全国・全レース区分・直近6か月',deadline=race.deadline_jst)=>raceMatches(race,'v10-r1',deadline,reg,reporter,caption,headers);
test('01 valid six registered rows',()=>assert.equal(valid().size,1));
test('02 wrong issue date',()=>assert.equal(valid(payload,binding,{...issue,date:'2026-12-06'}),null));
test('03 parent mismatch',()=>assert.equal(valid(payload,binding,{...issue,reporters:{ocha:{input_sha256:e}}}),null));
test('04 cross-reporter data rejected',()=>assert.equal(valid({...payload,reporter:'gemi'}),null));
test('05 grade scope rejected',()=>assert.equal(valid({...payload,scope:'sg_g1'}),null));
test('06 effective mismatch',()=>assert.equal(valid({...payload,effective_sha256:h}),null));
test('07 race reporter mismatch',()=>assert.equal(valid(change(x=>x.races['v10-r1'].reporter='gemi')).size,0));
test('08 duplicate registration',()=>assert.equal(valid(change(x=>x.races['v10-r1'].rows[1].registration_number=regs[0])).size,0));
test('09 late source rejected',()=>assert.equal(valid(change(x=>x.races['v10-r1'].rows[0].available_at_jst=day+'T06:31:00+09:00')).size,0));
test('10 numeric zero distinguished',()=>{const x=planRows(race,rows.map(()=>Array(5).fill('未取得')));assert.equal(x[0][2],'0%');assert.equal(x[2][1],null);});
test('11 no starts distinct',()=>{const x=change(p=>Object.assign(p.races['v10-r1'].rows[0],{sample_count:0,status:'no_starts',rates:[null,null,null,null]}));assert.equal(valid(x).size,1);assert.equal(planRows(x.races['v10-r1'],rows.map(()=>Array(5).fill('未取得')))[0][1],'0走');});
test('12 existing numeric preserved',()=>{const old=rows.map(()=>Array(5).fill('12%'));old[0][1]='未取得';const x=planRows(race,old);assert.equal(x[0][0],null);assert.equal(x[0][1],'50%');assert.equal(x[1][1],null);});
test('13 reporter switch guard',()=>{assert.equal(match(),true);assert.equal(match('gemi'),false);assert.equal(match(undefined,regs.slice().reverse()),false);});
test('14 grade and deadline guard',()=>{assert.equal(match('ocha',regs,'全国SG・G1のみ・直近6か月'),false);assert.equal(match('ocha',regs,undefined,day+'T09:01:00+09:00'),false);});
test('15 invalid rates and no starts conflict',()=>{for(const v of [101,-1,'0'])assert.equal(valid(change(x=>x.races['v10-r1'].rows[0].rates[1]=v)).size,0);assert.equal(valid(change(x=>x.races['v10-r1'].rows[0].sample_count=0)).size,0);});
test('16 authenticated actual archive/payload bytes, rejects tamper',async()=>{const ar='archive bytes', ah=await digest(ar);const x={...payload,archive_sha256:ah};const raw=JSON.stringify(x);const b={...binding,archive_sha256:ah,payload_sha256:await digest(raw)};assert.equal((await authenticate({rawPayload:raw,archiveBytes:ar,binding:b,issue})).size,1);assert.equal(await authenticate({rawPayload:raw+' ',archiveBytes:ar,binding:b,issue}),null);assert.equal(await authenticate({rawPayload:raw,archiveBytes:'other',binding:b,issue}),null);});
