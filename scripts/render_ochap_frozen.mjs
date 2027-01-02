import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import {courseScope,displayMonths,gradeCourse,renderCourseMethodSections} from './reader_methods.mjs';
const root=new URL('../',import.meta.url).pathname,work=new URL('../../',import.meta.url).pathname;
const predictionPath=process.env.OCHAP_PREDICTION_JSON||work+'forecast1106/OchaP_predictions_20261106_M0_v1.json';
const inputPath=process.env.OCHAP_INPUT_JSON||work+'forecast1106/OCHAP_SHARED_INPUT_20261106_M0_v1.json';
const pred=JSON.parse(fs.readFileSync(predictionPath)),input=JSON.parse(fs.readFileSync(inputPath));
if(!(input.date||input.target_date)||pred.date!==(input.date||input.target_date)||(input.date&&input.target_date&&input.date!==input.target_date))throw new Error('Prediction/input date mismatch');
const issueDate=pred.date,compactDate=issueDate.replaceAll('-',''),dateLabel=Number(issueDate.slice(5,7))+'月'+Number(issueDate.slice(8))+'日';
const venueCount=new Set(pred.races.map(r=>r.venue_number)).size,raceCount=pred.races.length;
const predictionSHA=crypto.createHash('sha256').update(fs.readFileSync(predictionPath)).digest('hex');
for(const r of input.races)for(const b of r.boats){b.name??=b.program.name;b.registration_number??=b.program.number;b.fetched_at??=b.source_fetched_at;}

const diagrams=process.argv.includes('--diagrams');
// 2026-11-07: turn diagrams paused by the user. --diagrams now generates slits only.
const turnDiagrams=false;
const publicationAt=process.env.OCHAP_FIRST_PUBLICATION_AT||new Date().toISOString();
const late=r=>r.timing_status==='post_deadline_reference'||new Date(r.closed_at_jst)<=new Date(publicationAt);
const sessions=fs.existsSync(root+'data/official-sessions-'+issueDate+'.json')?JSON.parse(fs.readFileSync(root+'data/official-sessions-'+issueDate+'.json')).sessions:{};
const e=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>v==null?'未取得':String(v),badge=n=>`<span class="bnum b${n}">${n}</span>`;
const averageST=v=>v>0?String(v):'不明';
const combos=(ts,rankReasons=null)=>ts.map((t,i)=>`<b class="ticket">${rankReasons?.length===ts.length?`<small>${i+1}位</small>`:''}${t.map(badge).join('-')}${rankReasons?.length===ts.length?`<small class="ticket-reason">${e(rankReasons[i])}</small>`:''}</b>`).join('');
function naviTitle(navi){
 const ts=navi?.tickets||[],a=ts[0];
 return navi?.status==='recommended'&&ts.length===4&&new Set(ts.map(t=>t[2])).size===4&&ts.every(t=>t.length===3&&t[0]===a[0]&&t[1]===a[1])
  ?`舟券ナビ｜${badge(a[0])}-${badge(a[1])}-流（4点）`:'舟券ナビ';
}
const palette=['#fffdf2','#26302c','#d24048','#286db2','#e5bd29','#25855b'];
const textcol=n=>n===1||n===5?'#173d30':'#ffffff';
const svgtext=(x,y,t,size=14)=>`<text x="${x}" y="${y}" font-size="${size}" fill="#244b40">${e(t)}</text>`;
function slit(r,d){return richSlit(r,d);}
function turn(r,branch){
 const s=r.scenarios[branch],win=s.winner,k=.55228475,cx=315,cy=205;
 const routes=[1,2,3,4,5,6].filter(b=>b!==win).concat(win).map(b=>{
  const rin=47+b*17,base=47+b*17;let rout=base;
  if(b===win)rout=s.method==='まくり'?72:s.method==='まくり差し'?66:55;
  else if(s.method==='まくり'&&b<win)rout+=22;
  const rx=Math.max(rin,rout),x=cx+rx,yin=cy+rin,yout=cy-rout;
  const path=`M25 ${yin} L${cx} ${yin} C${cx+rx*k} ${yin} ${x} ${cy+rin*k} ${x} ${cy} C${x} ${cy-rout*k} ${cx+rx*k} ${yout} ${cx} ${yout} L${b===win?65:120+b*20} ${yout}`;
  const bx=b===win?85:145+b*20;
  return `<path d="${path}" fill="none" stroke="${b===1?'#728377':palette[b-1]}" stroke-width="${b===win?5:2.4}" opacity="${b===win?1:.55}"/><g transform="translate(${bx} ${yout})"><path d="M25 -11H-12Q-23 -11 -32 0Q-23 11 -12 11H25Z" fill="${palette[b-1]}" stroke="#71887a"/><text y="5" x="-2" text-anchor="middle" font-size="15" fill="${textcol(b)}">${b}</text></g>`;
 });
 return `<svg xmlns="http://www.w3.org/2000/svg" class="turn" viewBox="0 0 560 420" role="img" aria-label="${e(r.venue_name+r.race_number+'R '+(branch==='escape_established'?'①逃げ成立':'①逃げ崩壊')+' '+win+'号艇'+s.method)}"><rect width="560" height="420" rx="12" fill="#eaf3f4"/>${svgtext(18,22,'← バックストレッチ',12)}${svgtext(18,402,'スタンド側　進行 →',12)}<circle cx="${cx}" cy="${cy}" r="9" fill="#c25041"/>${svgtext(cx-12,cy-18,'1M',12)}${routes.join('')}${svgtext(330,402,win+'号艇 '+s.method,16)}</svg>`;
}
function ranked(boats,get,low=false){const vals=[...new Set(boats.map(get).filter(v=>v!=null))].sort((a,b)=>low?a-b:b-a);return b=>{const v=get(b);return v==null?null:vals.indexOf(v)+1;};}
function dataTables(d,r){
 const table=(head,body)=>`<div class="table-scroll"><table><thead><tr>${head.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
 const mark=b=>Object.entries(r.marks).find(([,n])=>n===b)?.[0]||'';
 const rows=d.boats.map(b=>{const p=b.program;return `<tr><td>${badge(b.boat)}</td><td>${mark(b.boat)} ${e(b.name.replaceAll(' ',''))}<small>${b.registration_number}・${p.rank_number_source}・F${fmt(p.flying_count)}</small></td><td>${averageST(p.average_start_timing)}</td><td>${p.national_win_rate}</td><td>${p.motor_number}<small>${p.motor_top_2_percent}%／${p.motor_top_3_percent}%</small></td></tr>`;}).join('');
 const keys=['starts','firstRate','secondRate','thirdRate','averageST','averageSTRank'];
 const ranks=keys.map(k=>ranked(d.boats,b=>b.course?.starts>0&&(k!=='averageST'||b.course[k]>0)?b.course[k]:null,k==='averageST'||k==='averageSTRank'));
 const course=d.boats.map(b=>`<tr><td>${badge(b.boat)} / ${b.boat}C</td>${keys.map((k,i)=>{const rank=i? ranks[i](b):null;return `<td class="${rank===1?'rank1':rank===2?'rank2':''}">${fmt(k==='averageST'&&!(b.course?.[k]>0)?null:b.course?.[k])}${rank===1||rank===2?`<small>${rank}位</small>`:''}</td>`;}).join('')}</tr>`).join('');
 const gradeOnly=courseScope(d,issueDate)==='sg_g1',months=displayMonths(d,issueDate);
 const mainCourse=renderCourseMethodSections(d,issueDate,courseBenchmark,badge,richCourseTable(d),
   gradeOnly?gradeTable(d,months):'',gradeOnly?legacyGradeReferenceTable(d):'');
 const st=d.boats.map(b=>`<tr><td>${badge(b.boat)}</td><td>${fmt(b.st_metrics.st_stability_pct)}</td><td>${fmt(b.st_metrics.st_breakout_pct)}</td><td>${fmt(b.st_metrics.st_late_pct)}</td></tr>`).join('');

 return `<details><summary>01 出走表</summary>${table(['艇','選手・印','平均ST','全国勝率','機番・2連/3連'],rows)}</details><details><summary>02 🍵Pコースデータ・決まり手</summary>${mainCourse}</details><details open><summary>03 ST詳細・スリット隊形</summary>${table(['艇','ST安定%','抜出%','出遅%'],st)}${diagrams?slit(r,d):''}</details>`;
}
const benchmarkPath=root+'data/course-national/'+issueDate+'.json';
let courseBenchmark=null;
if(fs.existsSync(benchmarkPath)){try{courseBenchmark=JSON.parse(fs.readFileSync(benchmarkPath,'utf8'));}
catch{console.warn('Invalid optional national course benchmark; continuing without it.');}}
function legacyGradeReferenceTable(d){
 const refs=d.boats.map(b=>({b,r:b.legacy_grade_reference}));
 if(!refs.some(x=>x.r))return '';
 const keys=['starts','first_rate_pct','second_rate_pct_estimated','third_rate_pct_estimated','top2_rate_pct','top3_rate_pct'];
 const heads=['表示母数','1着%','2着%参考差分','3着%参考差分','2連対%','3連対%'];
 return '<h3>日和SG|G1旧表示区分（参考値・集計期間／級区分境界未確定）</h3><p>現行の全国SG・G1限定・期間検証済み成績とは別資料です。順位付け・決まり手・平均STへの代用は行いません。</p><div class="table-scroll"><table class="rich-course legacy-grade-reference"><thead><tr><th>艇/C・選手</th>'+heads.map(h=>'<th>'+h+'</th>').join('')+'<th>取得時刻</th></tr></thead><tbody>'+refs.map(({b,r})=>{
  if(!r)return '<tr><td>'+badge(b.boat)+' / '+b.boat+'C<small>'+e(b.name)+'</small></td>'+keys.map(()=>'<td>未取得</td>').join('')+'<td>未取得</td></tr>';
  if(r.schema!=='ochap.press.legacy-grade-reference.v1'||r.status!=='reference_only'||r.course!==b.boat||r.source_period_label!=='last1Year_grade_table')throw Error('Legacy reference contract invalid');
  return '<tr><td>'+badge(b.boat)+' / '+b.boat+'C<small>'+e(b.name)+'</small></td>'+keys.map((k,i)=>'<td>'+e(i&&r.stats.starts===0?'0走':r.stats[k]==null?'未取得':r.stats[k])+'</td>').join('')+'<td>'+e(r.acquired_at_jst)+'</td></tr>';
 }).join('')+'</tbody></table></div>';
}
function gradeTable(d,months){
 const fields=[['母数','starts'],['1着%','first_rate_pct'],['2着%','second_rate_pct_estimated'],
  ['3着%','third_rate_pct_estimated'],['2連対%','top2_rate_pct'],['3連対%','top3_rate_pct'],['C平均ST','average_st'],['ST順位','average_st_rank']];
 const data=d.boats.map(b=>({b,c:gradeCourse(b,months,'expected_course_stats',issueDate)}));
 const get=(c,key)=>c?.starts>0&&num(c[key])!==null&&(key!=='average_st'&&key!=='average_st_rank'||c[key]>0)?c[key]:null;
 const ranks=fields.map(([_,k],i)=>ranked(data,x=>get(x.c,k),i>=6));
 return (issueDate>='2026-12-16'?'<h3>グレードレース（SG・PG1・G1／直近1年）コース成績</h3>':'<h3>SG/G1コース成績</h3>')+'<div class="table-scroll"><table class="rich-course"><thead><tr><th>艇/C・選手</th>'+
  fields.map(([h])=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+data.map(x=>{
   return '<tr><td>'+badge(x.b.boat)+' / '+x.b.boat+'C<small>'+e(x.b.name)+'</small></td>'+
    fields.map(([_,k],i)=>{const v=i?get(x.c,k):x.c?.starts,r=i?ranks[i](x):null;
     return '<td class="'+(r&&r<=2?'rank'+r:'')+'">'+(v==null?'未取得':i===6?stfmt(v):e(v))+
      (r&&r<=2?'<small>'+r+'位</small>':'')+'</td>';}).join('')+'</tr>';
  }).join('')+'</tbody></table></div>';
}
const sourcePath=process.env.OCHAP_SOURCE_JSON;
const source=sourcePath?JSON.parse(fs.readFileSync(sourcePath)):null;
const num=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const pct=v=>num(v)===null?'未取得':v+'%';
const stfmt=v=>num(v)>0?v.toFixed(2):'未取得';
const person=(d,n)=>d.boats.find(b=>b.boat===n);
const named=(d,n)=>n+'号艇 '+person(d,n)?.name?.replaceAll(' ','');
const roleOf=(r,n)=>r.all_six_judgment?.[n]?.role||(r.marks?.['◎']===n?'中心候補':r.attack_boat===n?'攻撃艇':'相手比較');
function richSlit(r,d){
 if(issueDate>='2027-01-02')return richSlitZero(r,d);
 const bs=d.boats,valid=bs.map(b=>b.course?.averageST).filter(x=>num(x)>0),ref=valid.length?valid.reduce((a,b)=>a+b,0)/valid.length:null;
 return `<svg xmlns="http://www.w3.org/2000/svg" class="slit" viewBox="0 0 640 320" role="img" aria-label="${e(r.venue_name+r.race_number+'R 過去コース平均STの相対隊形')}"><rect width="640" height="320" rx="12" fill="#edf5f4"/>${svgtext(18,25,'枠なり仮定｜過去のコース平均STによる相対比較',15)}${svgtext(470,48,'C平均 / 全体平均',12)}<path d="M350 42V287" stroke="#8caaa0" stroke-dasharray="4 4"/>${bs.map((b,i)=>{const avg=b.course?.averageST,known=num(avg)>0,x=known&&ref?350+Math.max(-.12,Math.min(.12,ref-avg))*475:350,y=75+i*38;return svgtext(14,y,b.boat+'C',14)+svgtext(50,y,b.name.replaceAll(' ',''),14)+`<g transform="translate(${x} ${y-5})" opacity="${known?1:.4}"><path d="M-25 -11H12Q23 -11 32 0Q23 11 12 11H-25Z" fill="${palette[i]}" stroke="#71887a"${known?'':' stroke-dasharray="3 3"'}/><text y="5" x="2" text-anchor="middle" font-size="15" fill="${textcol(b.boat)}">${b.boat}</text></g>`+svgtext(470,y,stfmt(avg)+' / '+stfmt(b.program?.average_start_timing),14);}).join('')}${svgtext(18,308,'右ほど過去STが早い傾向。未取得艇の前後位置は比較保留。',12)}</svg>`;
}

// 2027-01-02: reader-only slit redesign. The bow (local x=0) is the signed ST coordinate.
function slitZeroGeometry(values){
 // Reader-only magnification from Jan 3; preserve previously issued geometry.
 const zero=405,preferredScale=issueDate>='2027-01-03'?975:650,minBow=190,maxBow=480;
 const known=values.filter(v=>typeof v==='number'&&Number.isFinite(v));
 const maxLate=Math.max(0,...known),maxEarly=Math.max(0,...known.map(v=>-v));
 // Scale all six lanes equally; expand the represented range instead of clipping outliers.
 const scale=Math.min(preferredScale,maxLate?(zero-minBow)/maxLate:Infinity,maxEarly?(maxBow-zero)/maxEarly:Infinity);
 return {zero,scale,bow:v=>zero-v*scale};
}
function richSlitZero(r,d){
 const bs=[...d.boats].sort((a,b)=>a.boat-b.boat);
 // Preserve the M0 input convention: nonpositive historical averages are unavailable, not observed zero.
 const avg=bs.map(b=>num(b.course?.averageST)>0&&b.course?.starts!==0?b.course.averageST:null);
 const {zero,scale,bow}=slitZeroGeometry(avg);
 const colors=['#f4f4f4','#303030','#e64d4d','#367bd8','#f5d329','#249b58'];
 const tx=(x,y,t,size=16,fill='#f5f5f5',anchor='start',weight=400)=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+fill+'" text-anchor="'+anchor+'" font-weight="'+weight+'">'+e(t)+'</text>';
 const rows=bs.map((b,i)=>{
  const y=89+i*48,fill=colors[b.boat-1],v=avg[i],n=b.boat;
  const badge='<rect x="78" y="'+(y-16)+'" width="34" height="34" rx="8" fill="'+fill+'"/>'+tx(95,y+8,n,22,n===1||n===5?'#171717':'#fff','middle',700);
  const boat=v===null?tx(zero-12,y+6,'位置未取得',12,'#b6b6b6','end'):
   '<g class="slit-boat" data-st="'+v+'" data-bow-x="'+bow(v)+'" transform="translate('+bow(v)+' '+y+')"><path d="M-70 8 Q-63 4 -57 8 M-65 13 Q-60 10 -52 13" fill="none" stroke="#a7d6e8" stroke-width="1.8" stroke-linecap="round" opacity=".78"/><path d="M-57 0 L-46 0 L-15 -1 L0 -3 L-9 5 L-18 8 L-45 10 L-53 7 Z" fill="'+fill+'"/><path d="M-56 .5 L-46 .5 L-15 -.5 L-1.4 -2.6 L-9.5 4.5 L-18 7.4 L-45 9.4 L-52.5 6.5 Z" fill="none" stroke="#a2a2a2" stroke-width=".9" stroke-linejoin="round"/><path d="M-55 0 L-46 -1 Q-40 -7 -31 -7 L-20 -4 L-13 -1 L0 -3 L-9 1 Q-22 4 -53 3 Z" fill="#f3f3f3"/><path d="M-54 .3 L-46 -.6 Q-40 -6.6 -31 -6.6 L-20 -3.6 L-13 -.6 L-1.4 -2.6 L-9 1 Q-22 3.6 -53 2.6 Z" fill="none" stroke="#7d8589" stroke-width=".7" stroke-linejoin="round"/><path d="M-45 -2 Q-43 -12 -35 -14 Q-28 -14 -23 -3 Z" fill="'+fill+'" stroke="#92989b" stroke-width=".7"/><path d="M-39 -12 A7 7 0 0 1 -25 -13 L-25 -8 H-34 Q-39 -8 -39 -12 Z" fill="'+fill+'" stroke="#b0b5b7" stroke-width=".8"/><path d="M-30 -15 L-25 -14 L-25 -11 L-30 -11 Z" fill="#17232b"/><path d="M-51 6 L-43 8 L-20 6" fill="none" stroke="#d6d6d6" stroke-width=".8" opacity=".85"/></g>';
  return tx(14,y-2,n+'コース',15,'#d2d2d2')+tx(14,y+17,b.name?.replaceAll(' ',''),12,'#b6b6b6')+badge+boat+
   tx(524,y+6,v===null?'未取得':v.toFixed(2),18,'#f5f5f5','middle')+tx(603,y+6,stfmt(b.program?.average_start_timing),18,'#f5f5f5','middle');
 }).join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" class="slit" viewBox="0 0 640 390" role="img" aria-label="'+e(r.venue_name+r.race_number+'R 過去コース平均STの隊形・枠なり仮定')+'" font-family="system-ui,sans-serif"><rect x="0.5" y="0.5" width="639" height="389" rx="15" fill="#1c1c1c" stroke="#404040"/>'+
  tx(16,29,'過去コース平均ST｜枠なり仮定',17,'#f5f5f5','start',700)+tx(624,29,'進行方向 →',13,'#d5d5d5','end')+tx(zero,51,'0.00',13,'#e5b750','middle',700)+tx(524,51,'C平均',13,'#d5d5d5','middle')+tx(603,51,'全体平均',13,'#d5d5d5','middle')+
  '<path d="M16 60H624" stroke="#444"/><path data-zero-x="'+zero+'" d="M'+zero+' 65V345" stroke="#e5b750" stroke-width="1.5" stroke-dasharray="5 4"/>'+rows+
  tx(16,371,'右が早い｜点線=0.00秒｜過去平均・展示値ではない',12,'#b6b6b6')+tx(624,371,'0.01秒＝'+(scale/100).toFixed(1)+'px',10,'#b6b6b6','end')+'</svg>';
}

function rawCourse(d,b){return source?.racers?.[String(b.registration_number)]?.national_6m?.courses?.[String(b.boat)]||{};}
function richCourseTable(d){
 const fields=[['母数',b=>b.course?.starts],['1着%',b=>b.course?.firstRate],['2着%',b=>b.course?.secondRate],['3着%',b=>b.course?.thirdRate],['2連対%',b=>rawCourse(d,b).top2_rate_pct??b.course?.top2Rate],['3連対%',b=>rawCourse(d,b).top3_rate_pct??b.course?.top3Rate],['C平均ST',b=>b.course?.averageST],['ST順位',b=>b.course?.averageSTRank]];
 const ranks=fields.map(([_,get],i)=>ranked(d.boats,b=>b.course?.starts>0&&num(get(b))!==null&&(i<6||get(b)>0)?get(b):null,i>=6));
 return `<div class="table-scroll"><table class="rich-course"><thead><tr><th>艇/C・選手</th>${fields.map(([k])=>'<th>'+k+'</th>').join('')}</tr></thead><tbody>${d.boats.map(b=>'<tr><td>'+badge(b.boat)+' / '+b.boat+'C<small>'+e(b.name)+'</small></td>'+fields.map(([_,get],i)=>{const v=get(b),rank=i?ranks[i](b):null;const text=b.course?.starts===0&&i?'0走':v==null?'未取得':i>=6&&!(v>0)?'未取得':i===6?stfmt(v):v;return `<td class="${rank===1?'rank1':rank===2?'rank2':''}">${text}${rank&&rank<=2?'<small>'+rank+'位</small>':''}</td>`;}).join('')+'</tr>').join('')}</tbody></table></div>`;
}
function scopeBrief(b,key){
 const c=b.course_stats_by_scope?.[key]?.expected_course_stats;
 return !c||c.starts==null?'未取得':c.starts===0?'0走':`${c.starts}走／1着${pct(c.first_rate_pct)}・2着${pct(c.second_rate_pct_estimated)}・3着${pct(c.third_rate_pct_estimated)}`;
}
function evidence(d,n){const b=person(d,n),c=b.course||{};return named(d,n)+`（${c.starts==null?'母数未取得':c.starts+'走'}、2着${pct(c.secondRate)}・3着${pct(c.thirdRate)}、C平均ST ${stfmt(c.averageST)}、機2連${pct(b.program?.motor_top_2_percent)}）`;}
function richNotes(r,d){
 const attack=r.attack_boat||r.scenarios?.escape_collapsed?.winner;const a=person(d,attack),one=person(d,1),two=person(d,2);const gap=num(a?.course?.averageST)>0&&num(one?.course?.averageST)>0?(one.course.averageST-a.course.averageST):null;
 const gapText=gap===null?'攻撃艇と①のコース平均ST差は比較保留。':`${named(d,attack)}のC平均ST ${stfmt(a.course.averageST)}に対し①${stfmt(one.course.averageST)}。差は${Math.abs(gap).toFixed(2)}で、${gap>0?'攻撃艇が早い':gap<0?'①が早い':'同値'}履歴です。`;
 const ids=r.second_place_order||[...new Set(r.main.map(t=>t[1]))],third=r.third_place_comparison||[...new Set(r.main.map(t=>t[2]))];
 const branch=Object.entries(r.scenarios).map(([key,s])=>`<section><h4>${key==='escape_established'?'①が先マイする枝':'①が先行を失う枝'}：${badge(s.winner)} ${e(s.method)}</h4><p>${e(s.reason)}</p><p><b>2着の比較順</b> ${s.second_candidates.map(n=>badge(n)).join(' ＞ ')}</p><ul>${s.second_candidates.map(n=>'<li>'+e(evidence(d,n))+'</li>').join('')}</ul><p><b>3着候補の違い</b></p><ul>${s.third_candidates.map(n=>'<li>'+e(evidence(d,n))+'</li>').join('')}</ul>${s.failure_condition?'<p><b>この枝が崩れる条件：</b>'+e(s.failure_condition)+'</p>':''}</section>`).join('');
 const navi=r.navi?.tickets?.[0],navis=navi?d.boats.filter(b=>![navi[0],navi[1]].includes(b.boat)):[];
 return `<details class="rich-notes" open><summary>04 解説詳報｜攻撃・受益・2着と3着の比較</summary><h4>スリットから読む役割</h4><p>${e(gapText)}</p><p>②のC平均STは${stfmt(two?.course?.averageST)}、ST出遅れ率は${pct(two?.st_metrics?.st_late_pct)}。壁としての役割と、内差しで残る役割を分けて比較します。攻撃艇は${badge(attack)}、受益候補は${(r.beneficiary_boats||[]).map(badge).join('・')}です。</p><p><b>2着候補順：</b>${ids.map(badge).join(' ＞ ')}　<b>3着比較：</b>${third.map(badge).join('・')}</p><div class="rich-branches">${branch}</div><h4>舟券ナビの4艇比較</h4><p>${e(r.navi.axis_reason)}</p><ul>${navis.map(b=>'<li>'+e(evidence(d,b.boat))+'</li>').join('')}</ul><p><b>不成立条件：</b>${e(r.navi.failure_condition||'固定1・2着の成立経路を失う場合。')}</p><h4>全6艇の比較</h4><div class="table-scroll"><table class="boat-roles"><thead><tr><th>艇・選手</th><th>役割</th><th>全国想定C</th>${d.is_sg_g1_venue?'<th>SG/G1想定C</th>':''}</tr></thead><tbody>${d.boats.map(b=>`<tr><td>${badge(b.boat)} ${e(b.name)}<small>登番 ${b.registration_number}</small></td><td>${e(roleOf(r,b.boat))}</td><td>${e(evidence(d,b.boat))}</td>${d.is_sg_g1_venue?'<td>'+e(scopeBrief(b,'sg_g1_course'))+'</td>':''}</tr>`).join('')}</tbody></table></div></details>`;
}

const css=`.rich-notes{background:#f3f5eb;padding:12px;border-radius:8px}.rich-branches section{border-left:3px solid #819d84;padding:0 10px;margin:16px 0}.rich-notes h4{margin:14px 0 6px}.rich-notes li{margin:7px 0}.boat-roles td{white-space:normal;min-width:105px;text-align:left;vertical-align:top;line-height:1.65}.rich-course th{min-width:52px}.ochap-method-table col:nth-child(1){width:12%}.ochap-method-table col:nth-child(2),.ochap-method-table col:nth-child(5){width:17%}.ochap-method-table col:nth-child(3),.ochap-method-table col:nth-child(4){width:16%}.ochap-method-table col:nth-child(6){width:22%}.rich-fragment{min-height:40px}.slit{min-width:480px}.rich-fragment{overflow-x:auto}:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#faf7ed;color:#173f32;font:15px/1.7 system-ui,sans-serif}a{color:#1c6550}header#top{padding:26px 4vw;border-bottom:4px double #194f3c}h1{font:700 30px/1.3 serif;margin:0}header p{margin:6px 0}.toolbar,.venue-links,.race-links{display:flex;flex-wrap:wrap;gap:8px;padding:12px 3vw}.toolbar{background:#eeeede;align-items:center}.sort-group{display:flex;gap:4px}.venue-links{border-top:1px solid #cbd4c2}.venue-links a,.race-links a{padding:6px 10px;min-width:40px;background:#fffdf7;border:1px solid #cad5c7;border-radius:7px;text-decoration:none;white-space:nowrap;flex-shrink:0;text-align:center}.venue-links a.active,.race-links a.active{background:#1b503c;color:white;border-color:#1b503c}.result-box{margin:10px 0 0;padding:8px 12px;border-radius:8px;background:#eef5ee;border:1px solid #96b89d;font-size:13px;display:flex;flex-wrap:wrap;align-items:center;gap:8px}.result-box b{color:#174a36}.result-badge{display:inline-block;padding:2px 7px;border-radius:999px;background:#1b503c;color:#fff;font-size:11px;font-weight:700}.deadline-closed .race-head{background:#e9e8e2}button,select,input{font:inherit;padding:8px 10px;border:1px solid #aebfaf;border-radius:7px;color:#174a36;background:#fffdf7}input{min-width:100px;width:170px}main{max-width:1420px;padding:16px;margin:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,540px),1fr));gap:18px}article{background:#fffef9;border:1px solid #b8c9b9;border-radius:12px;overflow:hidden;scroll-margin-top:165px;content-visibility:auto;contain-intrinsic-size:auto 1400px}.race-head{padding:15px;background:#e8eee1}.race-head h2{font-size:23px;margin:0}.race-head p{margin:4px 0;font-size:13px}.copy{padding:16px}.copy p{margin:9px 0}.lead{font-weight:750;font-size:18px}h3{font-size:16px;margin:16px 0 7px}.tickets{display:flex;gap:8px;flex-wrap:wrap}.ticket-reason{max-width:240px;white-space:normal;font-weight:400}.ticket{border:1px solid #b7cbb8;background:#edf4e9;border-radius:6px;padding:6px 10px;font-size:18px}.reverse .ticket{background:#f5ecdd}.bnum{display:inline-block;width:25px;height:25px;line-height:23px;text-align:center;border:1px solid #8d9d91;border-radius:5px;font-weight:750}.b1{background:#fff;color:#172d23}.b2{background:#26302c;color:white}.b3{background:#d24048;color:white}.b4{background:#286db2;color:white}.b5{background:#e5bd29;color:#172d23}.b6{background:#25855b;color:white}.branches,.turns{display:grid;grid-template-columns:1fr 1fr;gap:14px}.branches section{background:#f1f2e7;border-left:3px solid #7e9e84;padding:10px}.branches h3{margin-top:0}.small,small{font-size:12px;color:#5e7264}small{display:block}details{border-top:1px solid #d7dfd1;padding:10px 0}summary{cursor:pointer;font-weight:700}.table-scroll{overflow-x:auto;max-width:100%}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border-bottom:1px solid #dbe1d5;padding:7px 5px;text-align:right;white-space:nowrap}th:first-child,td:first-child{text-align:left}th{background:#e7eee1;white-space:normal;line-height:1.4}.rank1{background:#f6e3a1}.rank2{background:#dcecf8}.slit,.turn{width:100%;height:auto}#digest{max-width:1360px;margin:20px auto;padding:0 15px}#digest table{background:#fffef9;font-size:14px}#digest td{text-align:left}#digest .ticket{font-size:14px;padding:3px}#pager{display:flex;justify-content:center;align-items:center;gap:15px;margin:15px}footer{padding:20px 4vw;margin-bottom:80px}.backtop{position:fixed;bottom:calc(18px + env(safe-area-inset-bottom));right:15px;padding:12px 18px;border-radius:30px;background:#1e5141d9;color:white;z-index:100;text-decoration:none}button.active{background:#1b503c;color:white}[hidden]{display:none!important}@media(max-width:600px){.branches,.turns{grid-template-columns:1fr}.venue-links,.race-links{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;padding:10px 14px 10px 12px}.venue-links::-webkit-scrollbar,.race-links::-webkit-scrollbar{display:none}main{padding:10px}.copy{padding:12px}h1{font-size:25px}td,th{padding:6px 3px;font-size:11px}}@media print{.toolbar,.venue-links,.race-links,#pager,.backtop{display:none}main{display:block}article{break-after:page;content-visibility:visible}details{display:block}body{background:white}}`;
const byVenue=[...new Set(pred.races.map(r=>r.venue_number))];
const nav=`<a href="#top" data-jump-venue="all" class="active">全場</a>`+byVenue.map(v=>{const n=pred.races.find(r=>r.venue_number===v).venue_name;return `<a href="#v${v}-r1" data-jump-venue="${v}">${n}</a>`;}).join('');
const articles=pred.races.map(r=>{const d=input.races.find(x=>x.race_id===r.race_id);return `<article id="${r.race_id}" data-venue="${r.venue_number}" data-race="${r.race_number}" data-postdeadline-reference="${late(r)}" data-deadline="${r.closed_at_jst}"><div class="race-head"><p class="timing-label">${late(r)?'締切後・参考':'予想'}</p><h2>${r.venue_name} ${r.race_number}R　締切 ${r.deadline_display}</h2><p>${e(d.title)}／${e(d.subtitle)}</p></div><div class="copy"><p class="lead">${Object.entries(r.marks).map(([m,b])=>m+badge(b)+e(d.boats.find(x=>x.boat===b).name.replaceAll(' ',''))).join('　')}</p><p><b>予想決まり手：${badge(r.main[0][0])} ${r.main_predicted_method}</b></p><p>${e(r.comment)}</p><h3>本線${r.main.length}点</h3><div class="tickets">${combos(r.main,r.main_rank_reasons)}</div><h3>逆張り</h3><div class="tickets reverse">${combos(r.reverse)}</div><p class="small">${[...new Set(r.reverse.map(t=>t[0]))].map(h=>h+'号艇 '+r.predicted_methods_by_head[h]).join('／')}</p><h3>${naviTitle(r.navi)}</h3><div class="tickets">${r.navi.status==='recommended'?combos(r.navi.tickets):'推奨不成立'}</div><p>${e(r.navi.axis_reason)}</p><div class="branches">${Object.entries(r.scenarios).map(([k,s])=>`<section><h3>${k==='escape_established'?'①逃げ成立':'①逃げ崩壊'}｜${badge(s.winner)} ${s.method}</h3><p>${e(s.reason)}</p><p>2着比較 ${s.second_candidates.map(badge).join(' ＞ ')}</p><p>3着比較 ${s.third_candidates.map(badge).join('・')}</p></section>`).join('')}</div>${dataTables(d,r)}${richNotes(r,d)}${turnDiagrams?`<details><summary>04 展開予想図</summary><div class="turns">${['escape_established','escape_collapsed'].map(k=>`<div><h3>${k==='escape_established'?'①逃げ成立':'①逃げ崩壊'}</h3>${turn(r,k)}</div>`).join('')}</div></details>`:''}<p class="small">想定進入：1-2-3-4-5-6</p></div></article>`;}).join('');
const digest=pred.races.map(r=>`<tr data-venue="${r.venue_number}" data-race="${r.race_number}"><td><a class="racejump" href="#${r.race_id}">${r.venue_name} ${r.race_number}R</a></td><td>${r.deadline_display}</td><td>◎${badge(r.marks['◎'])}</td><td>${r.main_predicted_method}</td><td><div class="tickets">${combos(r.main,r.main_rank_reasons)}</div></td></tr>`).join('');
const script=`(()=>{const venue=document.getElementById('venue'),q=document.getElementById('query'),race=document.getElementById('race'),session=document.getElementById('session'),cards=document.getElementById('cards'),digest=document.getElementById('digest'),digestBody=digest.querySelector('tbody'),all=[...cards.children],digestRows=[...digestBody.children];const sortStd=document.getElementById('sortStd'),sortDl=document.getElementById('sortDl');let page=0,dig=false,sortMode='std';function syncNav(){document.querySelectorAll('[data-jump-venue]').forEach(a=>a.classList.toggle('active',a.dataset.jumpVenue===venue.value));document.querySelectorAll('[data-jump-race]').forEach(a=>a.classList.toggle('active',a.dataset.jumpRace===race.value));sortStd.classList.toggle('active',sortMode==='std');sortDl.classList.toggle('active',sortMode==='deadline');}function isClosed(a,now){const t=Date.parse(a.dataset.deadline||'');return Number.isFinite(t)&&t<=now;}function sortItems(){const now=Date.now();const cmp=(a,b)=>{if(sortMode==='deadline'){const ca=isClosed(a,now)?1:0,cb=isClosed(b,now)?1:0;if(ca!==cb)return ca-cb;const da=Date.parse(a.dataset.deadline||''),db=Date.parse(b.dataset.deadline||'');if(Number.isFinite(da)&&Number.isFinite(db)&&da!==db)return da-db;}return all.indexOf(a)-all.indexOf(b);};const ordered=[...all].sort(cmp);ordered.forEach(a=>{cards.appendChild(a);a.classList.toggle('deadline-closed',isClosed(a,now));});const rowMap=new Map(digestRows.map(tr=>[tr.querySelector('a').hash.slice(1),tr]));ordered.forEach(a=>{const tr=rowMap.get(a.id);if(tr)digestBody.appendChild(tr);});return ordered;}function filter(){const ordered=sortItems();const list=ordered.filter(a=>(venue.value==='all'||a.dataset.venue===venue.value)&&(race.value==='all'||a.dataset.race===race.value)&&(session.value==='all'||a.dataset.session===session.value)&&(!q.value||a.textContent.includes(q.value)));page=Math.min(page,Math.max(0,Math.ceil(list.length/12)-1));const shownSet=new Set(list.slice(page*12,page*12+12));for(const a of all)a.hidden=!shownSet.has(a);const listIds=new Set(list.map(a=>a.id));for(const tr of digestRows)tr.hidden=!listIds.has(tr.querySelector('a').hash.slice(1));document.getElementById('shown').textContent=list.length+'R';document.getElementById('page-label').textContent=(list.length?page*12+1:0)+'〜'+Math.min(list.length,page*12+12)+' / '+list.length+'R';document.getElementById('prev').disabled=page===0;document.getElementById('next').disabled=(page+1)*12>=list.length;syncNav();}function mode(d){dig=d;cards.hidden=d;digest.hidden=!d;document.getElementById('pager').hidden=d;}for(const node of [venue,q,race,session])node.addEventListener('input',()=>{page=0;filter()});sortStd.onclick=()=>{sortMode='std';page=0;filter()};sortDl.onclick=()=>{sortMode='deadline';page=0;filter()};document.getElementById('cardsBtn').onclick=()=>mode(false);document.getElementById('digestBtn').onclick=()=>mode(true);document.getElementById('reset').onclick=()=>{venue.value=race.value=session.value='all';q.value='';sortMode='std';page=0;filter()};for(const [id,delta]of [['prev',-1],['next',1]])document.getElementById(id).onclick=()=>{page+=delta;filter();document.getElementById('venue-nav').scrollIntoView()};function jump(id){const target=document.getElementById(id);if(!target)return;venue.value=target.dataset.venue;race.value='all';session.value='all';q.value='';page=0;filter();mode(false);requestAnimationFrame(()=>target.scrollIntoView({block:'start'}))}document.querySelectorAll('[data-jump-venue]').forEach(a=>a.onclick=ev=>{ev.preventDefault();if(a.dataset.jumpVenue==='all'){venue.value='all';page=0;filter();}else jump(a.hash.slice(1));});document.querySelectorAll('[data-jump-race]').forEach(a=>a.onclick=ev=>{ev.preventDefault();const r=a.dataset.jumpRace;if(r==='all'){race.value='all';page=0;filter();}else{race.value=r;page=0;filter();mode(false);}});document.querySelectorAll('.racejump').forEach(a=>a.onclick=()=>jump(a.hash.slice(1)));function applyResultsOverlay(){const el=document.getElementById('ochap-results-data');if(!el)return;try{const data=JSON.parse(el.textContent);const results=data.results||data;for(const [rid,res] of Object.entries(results)){const card=document.getElementById(rid);if(!card||card.querySelector('.result-box'))continue;const head=card.querySelector('.race-head');if(!head||!res||!res.combo)continue;const box=document.createElement('div');box.className='result-box';const pay=res.payout!=null?' ¥'+Number(res.payout).toLocaleString():'';const method=res.method?' / '+res.method:'';box.innerHTML='<span class="result-badge">確定</span><b>'+String(res.combo)+'</b><span>'+pay+method+'</span>';head.appendChild(box);}}catch(e){}}applyResultsOverlay();filter();if(/^#v\\d+-r\\d+$/.test(location.hash))jump(location.hash.slice(1));})();`;
const pdfFooter=process.env.OCHAP_PDFS_READY==='1'?`<footer><details><summary>PDFを保存・印刷する</summary>${['morning','day','night'].map((k,i)=>`<p><a href="./pdf/${issueDate}-${k}.pdf" target="_blank" rel="noopener">${['モーニング','デイ','ナイター'][i]}PDF（別タブ）</a></p>`).join('')}</details></footer>`:'';
let html=`<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>お茶P新聞｜${issueDate.slice(0,4)}年${dateLabel} 全国予想</title><style>${css}</style></head><body><header id="top"><h1>お茶P新聞　${issueDate.slice(0,4)}年${dateLabel}</h1><p>全国${venueCount}場・${raceCount}R｜おちゃっぴー記者</p></header><nav class="toolbar"><select id="venue" aria-label="開催場"><option value="all">全国${venueCount}場</option>${byVenue.map(v=>`<option value="${v}">${pred.races.find(r=>r.venue_number===v).venue_name}</option>`).join('')}</select><select id="race" aria-label="レース"><option value="all">全R</option>${Array.from({length:12},(_,i)=>`<option value="${i+1}">${i+1}R</option>`).join('')}</select><select id="session" aria-label="時間帯"><option value="all">全時間帯</option><option value="morning">モーニング</option><option value="day">デイ</option><option value="night">ナイター</option></select><div class="sort-group" role="group" aria-label="並び順"><button id="sortStd" class="active">標準順</button><button id="sortDl">締切順</button></div><input id="query" type="search" placeholder="場名・選手名で検索" aria-label="検索"><button id="reset">条件解除</button><button id="cardsBtn">レース詳報</button><button id="digestBtn">全体ダイジェスト</button><span id="shown"></span></nav><nav id="venue-nav" class="venue-links" aria-label="開催場">${nav}</nav><nav class="race-links" aria-label="レース"><a href="#top" data-jump-race="all" class="active">全R</a>${Array.from({length:12},(_,i)=>`<a href="#" data-jump-race="${i+1}">${i+1}R</a>`).join('')}</nav><div id="pager"><button id="prev">前の12R</button><span id="page-label"></span><button id="next">次の12R</button></div><section id="digest" hidden><div class="table-scroll"><table><thead><tr><th>場・R</th><th>締切</th><th>印</th><th>決まり手</th><th>本線（支持順）</th></tr></thead><tbody>${digest}</tbody></table></div></section><main id="cards">${articles}</main>${pdfFooter}<a href="#top" class="backtop">↑ 上へ</a><script>${script}</script></body></html>`;
html=html.replace(/(<article[^>]*data-venue="(\d+)")/g,(match,prefix,v)=>sessions[v]?prefix+` data-session="${sessions[v]}" data-session-verified="true"`:match);
const richFragments={};
html=html.replace(/<article\s[^>]*>[\s\S]*?<\/article>/g,card=>{
 const id=card.match(/\bid="([^"]+)"/)[1];
 return card.replace(/<details\b[^>]*>\s*<summary>(01 出走表|02 [^<]*|03 ST詳細・スリット隊形|04 解説詳報[^<]*)<\/summary>[\s\S]*?<\/details>/g,(block,title)=>{
  const kind=title.startsWith('01')?'program':title.startsWith('02')?'course':title.startsWith('03')?'st':'notes',key=id+':'+kind;
  const openAttr=/^<details\b[^>]*\bopen\b/.test(block)?' open':'';
  richFragments[key]=block.replace(/^<details\b[^>]*>\s*<summary>[^<]*<\/summary>/,'').replace(/<\/details>$/,'');
  return `<details${openAttr} data-rich-key="${key}"><summary>${title}</summary><div class="rich-fragment">詳細を読み込み中…</div></details>`;
 });
});
// The companion JSON retains ingest/BC provenance. Only the reader projection is embedded.
const richBytes=Buffer.from(JSON.stringify({schema:'ochap.editorial-fragments.v2',date:issueDate,fragments:richFragments}));
const auditRichBytes=Buffer.from(JSON.stringify({schema:'ochap.editorial-fragments.v2',date:issueDate,forecast_sha256:predictionSHA,fragments:richFragments}));
const richSHA=crypto.createHash('sha256').update(auditRichBytes).digest('hex');
const richLoader=`(()=>{let pending;const load=()=>pending||(pending=Promise.resolve().then(async()=>{const s=document.getElementById('ochap-rich-payload').textContent.trim(),b=Uint8Array.from(atob(s),c=>c.charCodeAt(0));return JSON.parse(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text());}).catch(e=>{pending=null;throw e}));async function fill(el){if(el.dataset.richLoaded||!el.open||el.closest('article')?.hidden)return;el.dataset.richLoaded='loading';try{const d=await load();const fragment=d.fragments?.[el.dataset.richKey];if(d.schema!=='ochap.editorial-fragments.v2'||d.date!=='${issueDate}'||typeof fragment!=='string')throw Error('詳報が不正です');el.querySelector('.rich-fragment').innerHTML=fragment;el.dataset.richLoaded='true';}catch(e){delete el.dataset.richLoaded;el.querySelector('.rich-fragment').textContent='詳細を取得できませんでした。閉じて開くと再試行します。';}}const hydrate=()=>document.querySelectorAll('details[open][data-rich-key]').forEach(fill);document.addEventListener('toggle',e=>{if(e.target.matches('details[data-rich-key]'))fill(e.target)},true);let queued=false;new MutationObserver(()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;hydrate()})}}).observe(document.getElementById('cards'),{subtree:true,attributes:true,attributeFilter:['hidden']});hydrate();})();`;
html=html.replace('</body>','<script id="ochap-rich-payload" type="application/octet-stream">'+zlib.gzipSync(richBytes).toString('base64')+'</script><script>'+richLoader+'</script></body>');

const out=root+'archives/'+issueDate+'.html';fs.writeFileSync(out,html);
const archivePath='archives/'+issueDate+'.html.gz.b64.txt';
const archiveBytes=Buffer.from(zlib.gzipSync(html).toString('base64'));
fs.writeFileSync(root+archivePath,archiveBytes);
const gitBlobSha1=buf=>crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
const useAuditRef=issueDate>='2027-01-03'&&process.env.OCHAP_LEGACY_AUDIT_SIDECAR!=='1';
fs.mkdirSync(root+'data/editorial',{recursive:true});
let richDataFile,referenceMeta={};
if(useAuditRef){
 const refObj={
  schema:'ochap.editorial-audit-reference.v1',
  date:issueDate,
  forecast_sha256:predictionSHA,
  editorial_fragments:Object.keys(richFragments).length,
  legacy_audit_sha256:richSHA,
  legacy_audit_bytes:auditRichBytes.length,
  archive_path:archivePath,
  archive_blob_sha1:gitBlobSha1(archiveBytes),
  archive_raw_sha256:crypto.createHash('sha256').update(archiveBytes).digest('hex'),
  html_sha256:crypto.createHash('sha256').update(html).digest('hex'),
  reader_payload_sha256:crypto.createHash('sha256').update(richBytes).digest('hex')
 };
 const refBytes=Buffer.from(JSON.stringify(refObj,null,2)+'\n');
 const refSHA=crypto.createHash('sha256').update(refBytes).digest('hex');
 richDataFile='data/editorial/'+issueDate+'-'+richSHA.slice(0,12)+'.ref.json';
 fs.writeFileSync(root+richDataFile,refBytes);
 referenceMeta={editorial_data_format:'reference.v1',editorial_reference_sha256:refSHA};
}else{
 richDataFile='data/editorial/'+issueDate+'-'+richSHA.slice(0,12)+'.json.gz.b64.txt';
 fs.writeFileSync(root+richDataFile,zlib.gzipSync(auditRichBytes).toString('base64'));
}
const manifestPath=root+'data/issue-index.json',manifest=JSON.parse(fs.readFileSync(manifestPath));
const previousEntry=manifest.issues.find(x=>x.date===issueDate)||{};
const entry={...previousEntry,date:issueDate,path:archivePath,compression:'base64gzip',gemi_tabs:previousEntry.gemi_tabs||false,editorial_data:richDataFile,editorial_data_sha256:richSHA,editorial_fragments:Object.keys(richFragments).length,...referenceMeta,edition_status:'ocha_forecast_with_separate_postdeadline_reference',venues:venueCount,races:raceCount,forecast_frozen_at_jst:pred.frozen_at_jst,publication_timing_checked_at:publicationAt,forecast_sha256:predictionSHA,formal_bc_eligible:false,reporters:{ocha:{frozen_at_jst:pred.frozen_at_jst,input_sha256:pred.shared_input_sha256}},post_deadline_reference_races:pred.races.filter(r=>late(r)).map(r=>r.race_id),diagrams,diagram_policy:'slit-only.v1',turn_diagrams:turnDiagrams};
manifest.default_date=entry.date;manifest.issues=[entry,...manifest.issues.filter(x=>x.date!==entry.date)];fs.writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
const metaPath=root+'data/issue-source-'+issueDate+'.json';const prev=fs.existsSync(metaPath)?JSON.parse(fs.readFileSync(metaPath)):{};
const meta={...prev,...entry,forecast_drive_id:process.env.OCHAP_PREDICTION_DRIVE_ID||null,shared_input_drive_id:pred.shared_input_drive_id,prepared_at_jst:new Date().toISOString(),html_sha256:crypto.createHash('sha256').update(html).digest('hex'),model:pred.model};fs.writeFileSync(metaPath,JSON.stringify(meta,null,2)+'\n');
if(diagrams){const dir=root+'assets/'+compactDate;fs.mkdirSync(dir,{recursive:true});for(const r of pred.races){const d=input.races.find(x=>x.race_id===r.race_id);for(const [name,svg]of [['slit',slit(r,d)],...(turnDiagrams?[['escape',turn(r,'escape_established')],['collapse',turn(r,'escape_collapsed')]]:[])])fs.writeFileSync(`${dir}/${r.race_id}-${name}.svg`,svg);}}
console.log({html_bytes:Buffer.byteLength(html),articles:pred.races.length,svg_count:(html.match(/<svg /g)||[]).length,diagrams});
