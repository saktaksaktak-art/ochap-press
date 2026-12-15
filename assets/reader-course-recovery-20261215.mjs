// Owner-approved, display-only projection for the exact 2026-12-15 Ocha archive.
// Do not change the archive, predictions, reporter attribution, or formal grade status.
import {digest} from './reader-method-supplement.mjs?v=2';
export const binding=Object.freeze({
  date:'2026-12-15', reporter:'ocha',
  archive_sha256:'f40ea99e82205a1d08ae2f63ba94b94c2f58aec790c7ea41f5f6c0716bde36c8',
  parent_sha256:'4a4bc5024a069b7c82ed83282f24851a760308039cc72315ca237b05710b3f2b',
  effective_sha256:'35c068fe6b96da2ba940fd7753e698f28daa52813689cce14f19568f82ddbd47',
  prefetch_sha256:'181d863a89dd042a8fbf93ef3095c4159f9d44e1cbeb64f66b612ce6dee1617b',
  source_parent_sha256:'3ea2b7be47b1a7914c8b15a2b08debdecdc9f1f27b0926959f99a8a539afda21',
  payload_sha256:'98b4f4e3e2fe35e8df864a93fb028e9fec3f03141ce261c7cc5bec70d6b1ea6a',
  encoded_sha256:'516ba160fb1ddd56cab876e21eb30c3675d0fe69c9a057c5352063ef40f54bee'
});
const finite=(v,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max;
const rate=v=>v===null||finite(v,100);
const count=v=>Number.isSafeInteger(v)&&v>=0;
const text=n=>n?.textContent.trim()??'';
const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
export function validatePayload(p,issue){
  if(!p||p.schema!=='ochap.public-course-recovery.v1'||p.date!==binding.date||
     p.reporter!==binding.reporter||p.grade_acquired_date!=='2026-10-29'||
     issue?.date!==binding.date||issue.path!=='archives/2026-12-15.html.gz.b64.txt'||
     (issue.reader_path&&issue.reader_path!==issue.path)||
     issue.reporters?.ocha?.input_sha256!==binding.parent_sha256||
     ['archive_sha256','parent_sha256','effective_sha256','prefetch_sha256','source_parent_sha256']
       .some(k=>p[k]!==binding[k])||!p.races||Object.keys(p.races).length!==12)return null;
  const good=new Map(),regs=new Set();let national=0,methods=0;
  for(let n=1;n<=12;n++){
    const id='v24-r'+n,r=p.races[id];
    if(!r||!/^2026-12-15T\d\d:\d\d:\d\d\+09:00$/.test(r.deadline)||
       !Number.isFinite(Date.parse(r.deadline))||!Array.isArray(r.rows)||r.rows.length!==6)return null;
    const rowRegs=new Set();
    for(const [i,row] of r.rows.entries()){
      if(!Array.isArray(row)||row.length!==4)return null;
      const [reg,c,m,g]=row;
      if(typeof reg!=='string'||!/^[1-9]\d{3}$/.test(reg)||rowRegs.has(reg))return null;
      rowRegs.add(reg);regs.add(reg);
      if(c!==null){
        if(!Array.isArray(c)||c.length!==8||!count(c[0])||!c.slice(1,6).every(rate)||
           !(c[6]===null||finite(c[6],1))||!(c[7]===null||finite(c[7],6)))return null;
        national++;
      }
      if(m!==null){
        if(!Array.isArray(m)||m.length!==5||!count(m[0])||!m.slice(1).every(rate)||
           (i>=2&&m[1]!==null)||(m[0]===0&&m.slice(1).some(v=>v!==null)))return null;
        methods++;
      }
      if(!Array.isArray(g)||g.length!==6||!count(g[0])||!g.slice(1).every(rate)||
         [g[1],g[4],g[5]].some(v=>v===null)||g[1]>g[4]||g[4]>g[5])return null;
    }
    good.set(id,r);
  }
  return regs.size===54&&national===71&&methods===71?good:null;
}
export async function authenticate(encoded,archiveBytes,issue){
  try{
    if(await digest(archiveBytes)!==binding.archive_sha256||await digest(encoded)!==binding.encoded_sha256)return null;
    const compressed=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
    const raw=new Uint8Array(await new Response(new Blob([compressed]).stream()
       .pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    if(await digest(raw)!==binding.payload_sha256)return null;
    return validatePayload(JSON.parse(new TextDecoder().decode(raw)),issue);
  }catch{return null;}
}
export function raceMatches(r,id,deadline,regs,reporter){
  return !!r&&/^v24-r(?:[1-9]|1[0-2])$/.test(id)&&reporter==='ocha'&&
      r.deadline===deadline&&same(regs,r.rows.map(x=>x[0]));
}
function table(doc,title,headers,rows){
  const heading=doc.createElement('h3');heading.textContent=title;
  const wrap=doc.createElement('div');wrap.className='table-scroll';
  const t=doc.createElement('table'),head=t.createTHead().insertRow(),body=t.createTBody();
  headers.forEach(v=>{const th=doc.createElement('th');th.scope='col';th.textContent=v;head.append(th);});
  rows.forEach(values=>{const tr=body.insertRow();values.forEach(v=>tr.insertCell().textContent=v==null?'未取得':String(v));});
  wrap.append(t);return [heading,wrap];
}
export function mount(root,races){
  if(!root||!(races instanceof Map))return ()=>{};
  const doc=root.ownerDocument,live=new Map();
  function sync(a){
    const old=live.get(a),tabs=[...a.querySelectorAll(':scope > .ochap-report-tabs button')];
    const o=tabs.find(b=>b.textContent.includes('お茶P')),g=tabs.find(b=>b.textContent.includes('Gemi兄'));
    const explicit=o?.getAttribute('aria-pressed')==='true'&&g?.getAttribute('aria-pressed')==='false'?'ocha':null;
    const reporter=explicit&&(!a.dataset.ochapReporterActive||a.dataset.ochapReporterActive===explicit)?explicit:null;
    const sections=[...a.querySelectorAll(':scope > .copy > details, :scope > .copy > .compact-docket > details')];
    const entries=sections.filter(d=>/^01\s+出走表/.test(text(d.querySelector(':scope > summary'))));
    const courses=sections.filter(d=>/^02\s.*決まり手$/.test(text(d.querySelector(':scope > summary'))));
    const section=courses.length===1?courses[0]:null,entry=entries.length===1?entries[0]:null;
    const regs=[...(entry?.querySelector('table')?.tBodies[0]?.rows??[])].map((tr,i)=>
      text(tr.cells[0])===String(i+1)?text(tr.cells[1]?.querySelector('small')).match(/^\d{4}(?!\d)/)?.[0]:null);
    const id='v'+Number(a.dataset.venue)+'-r'+Number(a.dataset.race),r=races.get(id);
    if(!section||a.id!==id||!raceMatches(r,id,a.dataset.deadline,regs,reporter)||
       !section.querySelector('.ochap-method-table')||
       ![...section.querySelectorAll('h3')].some(h=>text(h)==='SG/G1コース成績')){
      if(old){old.remove();live.delete(a);}return;
    }
    if(old&&old.parentElement===section)return;
    old?.remove();
    const div=doc.createElement('div');div.className='ochap-course-recovery-20261215';
    const note=doc.createElement('p');note.className='small';
    note.textContent='おちゃっぴー・保存済み入力による表示補足（予想・買い目は変更なし）。全国成績は当日実効入力から、旧グレードは当日保存資料から復元した参考値です。予想時の使用を証明するものではありません。';
    div.append(note);
    const ch=['艇/C','母数','1着%','2着%','3着%','2連対%','3連対%','C平均ST','ST順位'];
    div.append(...table(doc,'全国全レースコース成績（直近6か月・表示補足）',ch,
      r.rows.map((x,i)=>[(i+1)+'C',...(x[1]??Array(8).fill(null))])));
    div.append(...table(doc,'全国全レース決まり手（直近6か月・表示補足）',['艇/C','母数','逃げ／逃し','差し／差され','まくり／まくられ','まくり差し／まくり差され'],
      r.rows.map((x,i)=>[(i+1)+'C',...(x[2]??Array(5).fill(null)).map((v,j)=>i>=2&&j===1?'—':v)])));
    div.append(...table(doc,'日和SG|G1旧表示区分（参考値・集計期間／級区分境界未確定）',['艇/C','母数','1着%','2着%','3着%','2連対%','3連対%'],
      r.rows.map((x,i)=>[(i+1)+'C',...x[3]])));
    const caveat=doc.createElement('p');caveat.className='small';
    caveat.textContent='旧区分の取得日：2026-10-29。2・3着率は表示差分の参考値。正式SG・G1限定成績・限定決まり手・全国平均の未取得はそのままです。';
    div.append(caveat);section.append(div);live.set(a,div);
  }
  function scan(){root.querySelectorAll('article[data-venue="24"][data-race]').forEach(sync);}
  const observer=new MutationObserver(records=>{
    const touched=new Set();
    for(const m of records){const a=m.target.closest?.('article[data-venue="24"][data-race]');if(a)touched.add(a);}
    touched.forEach(sync);
  });
  observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['data-ochap-reporter-active','aria-pressed']});
  scan();return ()=>{observer.disconnect();for(const x of live.values())x.remove();live.clear();};
}
async function boot(){
  const day=window.__OCHAP_SELECTED_DATE__,issue=window.__OCHAP_ISSUE_INDEX__?.issues?.find(x=>x.date===day);
  const archiveBytes=window.__OCHAP_METHOD_ARCHIVE_BYTES__;
  delete window.__OCHAP_METHOD_ARCHIVE_BYTES__;
  if(day!==binding.date||!(archiveBytes instanceof Uint8Array))return;
  try{
    const response=await fetch('./data/course-recovery/2026-12-15.json.gz.b64.txt',{cache:'no-store'});
    if(!response.ok)return;
    const map=await authenticate(await response.text(),archiveBytes,issue);
    if(map)mount(document.getElementById('cards')||document.querySelector('main'),map);
  }catch{}
}
if(typeof window!=='undefined')await boot();
