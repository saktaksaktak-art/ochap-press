// Display-only supplement. No global side effects until explicitly mounted.
// Caller supplies independent approved binding and the actual archive response bytes.
const hex = x => typeof x==='string' && /^[a-f0-9]{64}$/.test(x);
const dayOK = x => typeof x==='string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
const stamp = x => typeof x==='string' && /(?:Z|[+-]\d\d:\d\d)$/.test(x) ? Date.parse(x) : NaN;
const pct = x => typeof x==='number' && Number.isFinite(x) && x>=0 && x<=100;
const keys = ['艇/C','母数','逃げ／逃し','差し','まくり','まくり差し'];
const text = n => n?.textContent.trim() ?? '';
const regOK = x => typeof x==='string' && /^[1-9]\d{3}$/.test(x);
const same = (a,b) => a.length===b.length && a.every((x,i)=>x===b[i]);
const bytes = x => typeof x==='string'?new TextEncoder().encode(x):x;
export async function digest(x) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(x))),b=>b.toString(16).padStart(2,'0')).join('');
}
export function validatePayload(p, binding, issue) {
  // Only Ocha's independently bound original is supported by this revision.
  if(!p || !binding || !issue || p.schema!=='ochap.public-method-supplement.v1' ||
     binding.reporter!=='ocha' || p.reporter!=='ocha' || p.scope!=='national_all_6m' ||
     !dayOK(p.date) || p.date!==binding.date || p.date!==issue.date ||
     !hex(binding.payload_sha256) ||
     ['archive_sha256','parent_sha256','effective_sha256'].some(k=>!hex(binding[k]) || p[k]!==binding[k]) ||
     issue.reporters?.ocha?.input_sha256!==binding.parent_sha256 ||
     !p.races || Array.isArray(p.races) || typeof p.races!=='object') return null;
  const cutoff=Date.parse(p.date+'T06:30:00+09:00');
  if(!Number.isFinite(cutoff))return null;
  const good=new Map();
  for(const [id,r] of Object.entries(p.races)){
    if(!/^v(?:[1-9]|1\d|2[0-4])-r(?:[1-9]|1[0-2])$/.test(id) ||
       r?.reporter!=='ocha' || typeof r.deadline_jst!=='string' ||
       !r.deadline_jst.startsWith(p.date+'T') || !r.deadline_jst.endsWith('+09:00') ||
       !Number.isFinite(stamp(r.deadline_jst)) || !Array.isArray(r.rows) || r.rows.length!==6 ||
       new Set(r.rows.map(x=>x?.registration_number)).size!==6) continue;
    if(!r.rows.every((x,i)=>{
      if(!x || x.boat!==i+1 || !regOK(x.registration_number) ||
         !Number.isSafeInteger(x.sample_count)||x.sample_count<0 ||
         !hex(x.source_html_sha256)||!hex(x.source_sha256) ||
         !(stamp(x.fetched_at)<=stamp(x.available_at_jst)&&stamp(x.available_at_jst)<=cutoff&&
           stamp(x.fetched_at)<stamp(r.deadline_jst)) ||
         !Array.isArray(x.rates)||x.rates.length!==4||!x.rates.every(v=>v===null||pct(v)) ||
         (i>=2&&x.rates[0]!==null))return false;
      const applicable=i>=2?x.rates.slice(1):x.rates;
      if(x.sample_count===0)return x.status==='no_starts'&&x.rates.every(v=>v===null);
      return x.status===(applicable.every(pct)?'observed':'unpublished');
    }))continue;
    good.set(id,r);
  }
  return good;
}
export async function authenticate({rawPayload,archiveBytes,binding,issue}) {
  try {
    if(!binding || !hex(binding.payload_sha256) ||
       await digest(archiveBytes)!==binding.archive_sha256 ||
       await digest(rawPayload)!==binding.payload_sha256)return null;
    const p=JSON.parse(typeof rawPayload==='string'?rawPayload:new TextDecoder().decode(rawPayload));
    return validatePayload(p,binding,issue);
  }catch{return null;}
}
export function raceMatches(r, id, deadline, regs, reporter, caption, headers) {
  return !!r && r.reporter==='ocha' && reporter==='ocha' &&
    /^v(?:[1-9]|1\d|2[0-4])-r(?:[1-9]|1[0-2])$/.test(id) &&
    deadline===r.deadline_jst && same(regs,r.rows.map(x=>x.registration_number)) &&
    /^全国・全レース区分・直近6か月(?:｜全国平均は公式結果の着順確定艇で集計)?$/.test(caption) &&
    same(headers,keys);
}
// Never rewrite an existing numeric observation, baseline, or archived HTML.
// A separate table is explicitly identified as Ocha's saved-input supplement.
export function planRows(r, existing) {
  if(!Array.isArray(existing)||existing.length!==6)return null;
  let additions=0;
  const rows=r.rows.map((row,i)=>{
    if(!Array.isArray(existing[i])||existing[i].length!==5)return null;
    const values=[row.sample_count,...row.rates.map((v,j)=>
      i>=2&&j===0?null:row.sample_count===0?'0走':v===null?null:String(v)+'%')];
    return values.map((v,j)=>{
      const old=existing[i][j];
      if(old!=='未取得'||v===null)return null;
      additions++;return String(v);
    });
  });
  return rows.some(x=>x===null)||!additions?null:rows;
}
export function mount(root, races, day) {
  if(!root || !(races instanceof Map))return ()=>{};
  const live=new Map();
  function sync(a){
    const old=live.get(a);
    // Old archive has no initial reporter attribute. Accept the explicit, initialized
    // Ocha button state only; never assume an unknown reporter is Ocha.
    const tabs=[...a.querySelectorAll(':scope > .ochap-report-tabs button')];
    const ocha=tabs.find(b=>b.textContent.includes('お茶P'));
    const gemi=tabs.find(b=>b.textContent.includes('Gemi兄'));
    const explicit=ocha?.getAttribute('aria-pressed')==='true'&&gemi?.getAttribute('aria-pressed')==='false'?'ocha':
      gemi?.getAttribute('aria-pressed')==='true'&&ocha?.getAttribute('aria-pressed')==='false'?'gemi':null;
    const declared=a.dataset.ochapReporterActive;
    const reporter=explicit&&(!declared||declared===explicit)?explicit:null;
    // Compact reader moves the original 01/02 details into its own docket.
    // Accept only these two Ocha-owned structural paths, not Gemi or arbitrary descendants.
    const details=[...a.querySelectorAll(':scope > .copy > details, :scope > .copy > .compact-docket > details')];
    const entries=details.filter(d=>/^01\s+出走表/.test(text(d.querySelector(':scope > summary'))));
    const sections=details.filter(d=>/^02\s.*決まり手$/.test(text(d.querySelector(':scope > summary'))));
    const entry=entries.length===1?entries[0]:null;
    const section=sections.length===1?sections[0]:null;
    const table=section?.querySelector('.ochap-method-table');
    const wrap=table?.closest('.ochap-method-section');
    const rows=[...(table?.tBodies[0]?.rows??[])];
    const roster=[...(entry?.querySelector('table')?.tBodies[0]?.rows??[])];
    const regs=roster.map((tr,i)=>text(tr.cells[0])===String(i+1)?text(tr.cells[1]?.querySelector('small')).match(/^\d{4}(?!\d)/)?.[0]:null);
    const id='v'+Number(a.dataset.venue)+'-r'+Number(a.dataset.race);
    const r=races.get(id);
    if(a.id!==id || !table || !wrap || rows.length!==6 ||
       rows.some((tr,i)=>tr.cells.length!==6||text(tr.cells[0].querySelector('.bnum'))!==String(i+1)) ||
       !raceMatches(r,id,a.dataset.deadline,regs,reporter,text(wrap.querySelector(':scope > p.small')),
         [...(table.tHead?.rows[0]?.cells??[])].map(text))){
      if(old){old.remove();live.delete(a);}return;
    }
    const existing=rows.map(tr=>[...tr.cells].slice(1).map(td=>{
      const muted=td.querySelector('.method-muted');
      return muted&&text(muted)==='未取得'?'未取得':text(td);
    }));
    const planned=planRows(r,existing);
    if(!planned){if(old){old.remove();live.delete(a);}return;}
    if(old&&old.parentElement===section)return;
    old?.remove();
    const div=document.createElement('div');div.className='ochap-method-supplement';
    const note=document.createElement('p');note.className='small';
    note.textContent='おちゃっぴー・発行時保存入力による表示補足（'+day+'）。予想・買い目は変更していません。— は補足なし。';
    const t=document.createElement('table');const hr=t.createTHead().insertRow();
    keys.forEach(k=>{const th=document.createElement('th');th.textContent=k;hr.append(th);});
    const body=t.createTBody();
    planned.forEach((vals,i)=>{const tr=body.insertRow();tr.insertCell().textContent=(i+1)+'C';
      vals.forEach((v,j)=>{const td=tr.insertCell();td.textContent=v??'—';
        if(v!==null){td.title='取得: '+r.rows[i].fetched_at+' / source SHA: '+r.rows[i].source_sha256;}
        if(i===0&&j>=2&&v!==null)td.textContent=['差され','まくられ','まくり差され'][j-2]+' '+v;});});
    div.append(note,t);section.append(div);live.set(a,div);
  }
  function scan(){root.querySelectorAll('article[data-venue][data-race]').forEach(sync);}
  const observer=new MutationObserver(records=>{
    const touched=new Set();
    for(const m of records){const a=m.target.closest?.('article[data-venue][data-race]');if(a)touched.add(a);}
    touched.forEach(sync);
  });
  observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['data-ochap-reporter-active','aria-pressed']});
  scan();
  return ()=>{observer.disconnect();for(const x of live.values())x.remove();live.clear();};
}
export async function load({root,day,issue,binding,archiveBytes,fetchImpl=fetch}){
  if(!dayOK(day)||day!==binding?.date||day!==issue?.date)return null;
  try{
    const response=await fetchImpl('./data/method-supplements/'+day+'.json',{cache:'no-store'});
    if(!response.ok)return null;
    const map=await authenticate({rawPayload:new Uint8Array(await response.arrayBuffer()),archiveBytes,binding,issue});
    return map?mount(root,map,day):null;
  }catch{return null;}
}
