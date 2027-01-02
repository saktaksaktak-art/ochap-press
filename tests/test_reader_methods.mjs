import {test} from 'node:test';
import assert from 'node:assert/strict';
import {courseScope,displayMonths,gradeCourse,renderReaderMethods,baselineOnly,readBaseline,nationalMethod,renderCourseMethodSections} from '../scripts/reader_methods.mjs';

const day='2026-11-17';
const badge=n=>'<b>'+n+'</b>';
const boats=Array.from({length:6},(_,i)=>({
  boat:i+1,method:{sample_count:21+i,win_rates_pct:{nige:52,sashi:[null,17,4,4,0,0][i],makuri:2,makurisashi:0},
    loss_rates_pct:{sasare:9,makurare:12,makuraresashi:10},nigashi_rate_pct:53}
}));
const verified=(n,months=6)=>({status:'verified',scope:'national',race_class:'sg_g1',grades:['SG','G1'],period_months:months,
  expected_course_stats:{course:n,starts:12,first_rate_pct:10},
  expected_method_stats:{course:n,sample_count:12,win_rates_pct:{nige:65,sashi:n,makuri:0,makurisashi:0}}});
const baseline = (scope, months=6) => ({
  schema:'ochap.course-national-benchmark.v1',as_of_date:day,
  groups:{[scope]:{[months]:{status:'verified',source:'official_results',scope:'national',race_class:scope,
    period_months:months,period_start:months===6?'2026-05-17':'2025-11-17',period_end:'2026-11-16',
    venue_count:24,grades:['SG','G1'],courses:boats.map((b,i)=>({...b.method,course:i+1,sample_count:27412+i}))}}}
});
test('six cells, exact numbers, separate losing measures, ties and missing baseline',()=>{
  const s=renderReaderMethods({boats},day,null,badge);
  assert.match(s,/逃げ／逃し/);
  assert.match(s,/差され<\/small>9%/);
  assert.match(s,/逃し<\/small>53%/);
  assert.match(s,/method-1"><small class="method-rank">1位<\/small>17%/);
  assert.equal((s.match(/同率2位/g)||[]).length,2);
  assert.match(s,/<tfoot>.*全国.*未取得.*<\/tfoot>/);
  assert.doesNotMatch(s,/data-ochap-baseline-picker/);
});
test('national comparisons use the exact matching group and keep unverified 2C escape unshown',()=>{
  const s=renderReaderMethods({boats},day,baseline('all'),badge);
  assert.equal((s.match(/data-ochap-baseline-course=/g)||[]).length,6);
  assert.match(s,/27,412/);
  assert.match(s,/照合中/);
  assert.doesNotMatch(renderReaderMethods({boats},'2026-11-18',baseline('all'),badge),/data-ochap-baseline-picker/);
});
test('SG/G1 rejects combined data with PG1, full fields without period evidence and all-grade values',()=>{
  const bare={...boats[0],course_stats_by_scope:{sg_g1_course:{expected_course_stats:{course:1,starts:66}}}};
  const wrong={...boats[1],course_stats_by_scope:{sg_g1_course:{...verified(2),grades:['SG','PG1','G1']}}};
  const genuine={...boats[2],course_stats_by_scope:{sg_g1_course:verified(3)}};
  const fixture={grade:'GⅠ',boats:[bare,wrong,genuine,...boats.slice(3)]};
  assert.equal(courseScope(fixture),'sg_g1');
  assert.equal(courseScope({grade:'PG1',is_sg_g1_venue:true}),'all');
  assert.equal(gradeCourse(bare,6,'expected_course_stats'),null);
  assert.equal(gradeCourse(wrong,6,'expected_course_stats'),null);
  assert.equal(gradeCourse(genuine,6,'expected_course_stats').starts,12);
  const s=renderReaderMethods(fixture,day,baseline('all'),badge);
  assert.match(s,/全国SG・G1のみ・直近6か月/);
  assert.doesNotMatch(s,/52%|53%|27,412|data-ochap-baseline-picker/);
  assert.match(s,/method-1"><small class="method-rank">1位<\/small>3%/);
});
test('only matching SG/G1 uses the official 2C reference, without treating it as a player rate',()=>{
  const data=baseline('sg_g1');
  const group=data.groups.sg_g1[6];
  const ref={definition:'official_c1_c2_numeric_finish',eligible_races:1376,escape_wins:860,rate_pct:62.5};
  group.nigashi_reference=ref;
  const grade={grade:'SG',boats};
  const s=renderReaderMethods(grade,day,data,badge);
  assert.match(s,/<tbody>.*全国参考<\/small>62\.5%.*<\/tbody>/);
  assert.match(s,/<tfoot>.*逃し（参考）<\/small>62\.5%.*<\/tfoot>/);
  assert.match(s,/選手別の成績ではありません。.*1,376レース/);
  assert.doesNotMatch(s,/照合中|53%/);
  const withOwn={...grade,boats:boats.map(b=>{
    if(b.boat!==2)return b;
    const stats=verified(2);
    stats.expected_method_stats.nigashi_rate_pct=32.5;
    return {...b,course_stats_by_scope:{sg_g1_course:stats}};
  })};
  assert.match(renderReaderMethods(withOwn,day,data,badge),/<tbody>.*逃し<\/small>32\.5%.*<\/tbody>/);
  const other=baseline('all');
  other.groups.all[6].nigashi_reference=ref;
  assert.doesNotMatch(renderReaderMethods({boats},day,other,badge),/全国参考|62\.5%/);
  assert.doesNotMatch(renderReaderMethods(grade,'2026-11-18',data,badge),/全国参考|62\.5%/);
  const year=baseline('sg_g1',12);
  year.groups.sg_g1[12].nigashi_reference=ref;
  assert.doesNotMatch(renderReaderMethods(grade,day,year,badge),/全国参考|62\.5%/);
  group.nigashi_reference={...ref,rate_pct:99};
  assert.doesNotMatch(renderReaderMethods(grade,day,data,badge),/全国参考|99%/);
});
test('twelve-month SG/G1 window must apply to every cell and to the baseline',()=>{
  const b=boats.map(x=>({...x,course_stats_by_scope:{sg_g1_course:verified(x.boat,12)}}));
  b[0].course_stats_by_scope.sg_g1_course=verified(1,6);
  const race={grade_number_source:'G1b',boats:b};
  assert.equal(displayMonths(race),12);
  assert.doesNotMatch(renderReaderMethods(race,day,baseline('sg_g1',6),badge),/data-ochap-baseline-picker/);
  const s=renderReaderMethods(race,day,baseline('sg_g1',12),badge);
  assert.match(s,/全国SG・G1のみ・直近1年/);
  assert.match(s,/27,412/);
  assert.doesNotMatch(s.split('</tbody>')[0],/65%/);
});

test('K05: exact six-month period is required, not just any past window',()=>{
  const data=baseline('all');
  assert.ok(readBaseline(data,day,'all',6));
  for(const [key,value] of [['period_start','2026-05-16'],['period_end','2026-11-15'],['venue_count',23]]){
    const x=structuredClone(data);x.groups.all[6][key]=value;
    assert.equal(baselineOnly('全国・全レース区分・直近6か月',day,x),null);
  }
});
test('K05: footer-only rendering cannot include player values or replace reporter rows',()=>{
  const markup=baselineOnly('全国・全レース区分・直近6か月',day,baseline('all'));
  assert.match(markup,/<tbody><\/tbody>/);
  assert.equal((markup.match(/data-ochap-baseline-course=/g)||[]).length,6);
  assert.match(markup,/照合中/);
});
test('K05: never substitute another date, grade population or period',()=>{
  const data=baseline('all');
  assert.equal(baselineOnly('全国・全レース区分・直近6か月','2026-11-18',data),null);
  assert.equal(baselineOnly('全国SG・G1のみ・直近6か月',day,data),null);
  assert.equal(baselineOnly('全国SG・G1のみ・直近1年',day,baseline('sg_g1')),null);
  assert.equal(baselineOnly('全国平均',day,data),null);
  assert.equal(baselineOnly('全国・全レース区分・直近6か月',day,null),null);
  assert.ok(baselineOnly('全国SG・G1のみ・直近1年',day,baseline('sg_g1',12)));
});

const k06day='2026-12-06';
function k06boat(boat=1,n=15) {
  const reg=String(4000+boat);
  const rows=Array.from({length:6},(_,i)=>{
    const c=i+1, starts=c===boat?n:15;
    const w={nige:null,sashi:null,makuri:null,makurisashi:null,nuki:null,megumare:null};
    const l={sasare:null,makurare:null,makuraresashi:null};
    let nigashi=null;
    if(starts){
      if(c===1){w.nige=33.33;l.sasare=6.67;l.makurare=20;l.makuraresashi=26.67;}
      else {w.sashi=0;w.makuri=5.26;w.makurisashi=0;if(c===2)nigashi=52.63;}
    }
    return {course:c,sample_count:starts,status:starts?'observed':'no_starts',win_rates_pct:w,loss_rates_pct:l,nigashi_rate_pct:nigashi};
  });
  const row=rows[boat-1];
  const alias={course:boat,sample_count:n,status:row.status,
    win_rates_pct:Object.fromEntries(Object.entries(row.win_rates_pct).filter(([,v])=>v!==null)),
    loss_rates_pct:Object.fromEntries(Object.entries(row.loss_rates_pct).filter(([,v])=>v!==null)),
    ...(row.nigashi_rate_pct!==null?{nigashi_rate_pct:row.nigashi_rate_pct}:{})};
  return {boat,registration_number:Number(reg),expected_entry_course:boat,program:{number:Number(reg)},
    course_stats_by_scope:{registration_number_verified:Number(reg),national_6m:{
      kimarite:{schema:'ochap.hiyori-kimarite.v1',status:'verified',registration_number:reg,scope:'national',race_class:'all',
        period:'last6Months',period_label:'直近6ヶ月',rate_unit:'percent_0_to_100',
        source_url:'https://kyoteibiyori.com/racer/racer_no/'+reg,source_html_sha256:'a'.repeat(64),
        fetched_at:'2026-12-05T05:00:00+09:00',courses:rows},
      kimarite_source_reference:{reference:'saved-fixture',sha256:'b'.repeat(64),available_at_jst:'2026-12-05T08:00:00+09:00'},
      kimarite_by_course:[alias]}}};
}
const k06source=b=>b.course_stats_by_scope.national_6m;
test('K06 projected Mode C scope without top-level method uses verified full source',()=>{
  const b=k06boat();assert.equal(b.method,undefined);
  assert.equal(nationalMethod(b,k06day).win_rates_pct.nige,33.33);
  const h=renderReaderMethods({boats:[b]},k06day,null,badge);
  assert.match(h,/33\.33%/);assert.match(h,/6\.67%/);assert.match(h,/26\.67%/);
});
test('K06 equal compact alias and top-level method are accepted',()=>{
  const b=k06boat(2);b.method=k06source(b).kimarite_by_course[0];
  assert.equal(nationalMethod(b,k06day).nigashi_rate_pct,52.63);
  assert.match(renderReaderMethods({boats:[b]},k06day,null,badge),/0%/);
});
test('K06 wrong identity, source, grade or period never falls back to alias',()=>{
  for(const [k,v] of [['registration_number','9999'],['source_url','https://example.com/4001'],['race_class','sg_g1'],['scope','local'],['period','last12Months'],['rate_unit','ratio'],['source_html_sha256','bad'],['status','unverified']]){
    const b=k06boat();b.method=k06source(b).kimarite_by_course[0];k06source(b).kimarite[k]=v;
    assert.equal(nationalMethod(b,k06day),null,k);
  }
});
test('K06 source availability and timezone must precede 06:30 cutoff',()=>{
  for(const [key,val] of [['available_at_jst','2026-12-06T06:31:00+09:00'],['available_at_jst','2026-12-05T04:00:00+09:00'],['available_at_jst','2026-12-05T08:00:00'],['sha256','bad']]){
    const b=k06boat();k06source(b).kimarite_source_reference[key]=val;assert.equal(nationalMethod(b,k06day),null);
  }
});
test('K06 course mismatch, duplicate course and conflicting aliases fail closed',()=>{
  let b=k06boat();b.expected_entry_course=2;assert.equal(nationalMethod(b,k06day),null);
  b=k06boat();k06source(b).kimarite.courses[1].course=1;assert.equal(nationalMethod(b,k06day),null);
  b=k06boat();k06source(b).kimarite_by_course.push(k06source(b).kimarite_by_course[0]);assert.equal(nationalMethod(b,k06day),null);
  b=k06boat();b.method={...k06source(b).kimarite_by_course[0],sample_count:99};assert.equal(nationalMethod(b,k06day),null);
});
test('K06 no starts displays 0走, actual zero displays 0%, inapplicable stays dash',()=>{
  const h=renderReaderMethods({boats:[k06boat(3),k06boat(5,0)]},k06day,null,badge);
  assert.match(h,/0%/);assert.match(h,/0走/);assert.match(h,/aria-label="対象外"/);
  const b=k06boat(5,0);k06source(b).kimarite.courses[4].win_rates_pct.sashi=0;
  assert.equal(nationalMethod(b,k06day),null);
});
test('K06 unpublished cell not replaced by zero, invalid rate rejected',()=>{
  const b=k06boat(2);const s=k06source(b);s.kimarite.courses[1].win_rates_pct.sashi=null;
  s.kimarite.courses[1].status='unpublished';delete s.kimarite_by_course;
  assert.equal(nationalMethod(b,k06day).win_rates_pct.sashi,null);
  assert.match(renderReaderMethods({boats:[b]},k06day,null,badge),/未取得/);
  s.kimarite.courses[1].win_rates_pct.sashi=101;assert.equal(nationalMethod(b,k06day),null);
});
test('K06 all-race stats cannot supply a grade-only table',()=>{
  const b=k06boat();const h=renderReaderMethods({grade:'SG',boats:[b]},k06day,null,badge);
  assert.doesNotMatch(h,/33\.33%/);assert.match(h,/全国SG・G1のみ/);
});
test('K06 explicit missing scoped source stays missing; legacy pre-contract path is unchanged',()=>{
  const b=k06boat();b.method=k06source(b).kimarite_by_course[0];delete k06source(b).kimarite;
  assert.equal(nationalMethod(b,k06day),null);
  assert.equal(nationalMethod(boats[0],day),boats[0].method);
});

test('approved dual scopes: SG/G1 renders national and grade tables independently, including missing grades',()=>{
  const national='<table id="national-course"></table>', grade='<h3>SG/G1コース成績</h3><table id="grade-course"></table>';
  const b=boats.map(x=>({...x,course_stats_by_scope:undefined}));
  const race={grade:'SG',boats:b};
  const all=baseline('all'), sg=baseline('sg_g1');
  const both={...all,groups:{...all.groups,...sg.groups}};
  const html=renderCourseMethodSections(race,day,both,badge,national,grade);
  assert.equal((html.match(/class="ochap-method-section"/g)||[]).length,2);
  const split=html.split('<h3>SG/G1コース成績</h3>');
  assert.equal(split.length,2);
  assert.match(split[0],/id="national-course"/);
  assert.match(split[0],/52%/);
  assert.match(split[0],/全国・全レース区分・直近6か月/);
  assert.match(split[1],/id="grade-course"/);
  assert.match(split[1],/全国SG・G1のみ・直近6か月/);
  assert.doesNotMatch(split[1].split('</tbody>')[0],/52%|53%/);
  assert.match(split[1].split('</tbody>')[0],/未取得/);
  for(const g of ['IPPAN','G2','G3','PG1']){
    const ordinary=renderCourseMethodSections({...race,grade:g},day,both,badge,national,grade);
    assert.equal((ordinary.match(/class="ochap-method-section"/g)||[]).length,1);
    assert.doesNotMatch(ordinary,/id="grade-course"|全国SG・G1のみ/);
  }
});
test('approved dual scopes keep national at 6 months with verified 12-month grade data',()=>{
  const b=boats.map(x=>({...x,course_stats_by_scope:{sg_g1_course:verified(x.boat,12)}}));
  const html=renderCourseMethodSections({grade:'G1',boats:b},day,null,badge,'national','GRADE');
  assert.match(html,/全国・全レース区分・直近6か月/);
  assert.match(html,/全国SG・G1のみ・直近1年/);
  assert.equal((html.match(/class="ochap-method-section"/g)||[]).length,2);
});


test('Dec15 recovery exact archived bytes, saved projection, missing cells and attribution',async()=>{
  const {readFileSync}=await import('node:fs');
  const {authenticate,raceMatches,binding}=await import('../assets/reader-course-recovery-20261215.mjs');
  const root=new URL('../',import.meta.url);
  const index=JSON.parse(readFileSync(new URL('data/issue-index.json',root),'utf8'));
  const issue=index.issues.find(x=>x.date===binding.date);
  const archive=readFileSync(new URL(issue.path,root));
  const encoded=readFileSync(new URL('data/course-recovery/2026-12-15.json.gz.b64.txt',root),'utf8');
  const map=await authenticate(encoded,archive,issue);
  assert.ok(map);assert.equal(map.size,12);
  const r=map.get('v24-r11');
  assert.deepEqual(r.rows[3].slice(0,3),['4344',null,null]);
  assert.equal(r.rows[3][3][0],29);
  const regs=r.rows.map(x=>x[0]);
  assert.equal(raceMatches(r,'v24-r11',r.deadline,regs,'ocha'),true);
  assert.equal(raceMatches(r,'v24-r11',r.deadline,regs,'gemi'),false);
  assert.equal(raceMatches(r,'v24-r11',r.deadline,regs.slice().reverse(),'ocha'),false);
  assert.equal(raceMatches(r,'v24-r11','2026-12-15T20:05:00+09:00',regs,'ocha'),false);
  assert.equal(await authenticate(encoded+'A',archive,issue),null);
  assert.equal(await authenticate(encoded,Buffer.concat([archive,Buffer.from(' ')]),issue),null);
  assert.equal(await authenticate(encoded,archive,{...issue,reporters:{ocha:{input_sha256:'0'.repeat(64)}}}),null);
});


test('provider grade contract: new issue uses PG1, 12 months, matching roster and no old baseline',()=>{
  const date='2026-12-16';
  const b={boat:1,registration_number:5278,expected_entry_course:1,course_stats_by_scope:{sg_g1_course:{
    status:'verified',scope:'national',race_class:'grade_sg_pg1_g1',grades:['SG','PG1','G1'],period_months:12,
    verification_basis:'provider_display_definition_and_saved_source',provider:'kyoteibiyori',provider_label:'SG/G1',
    registration_number:'5278',courses_by_number:{1:{course:1,starts:22,first_rate_pct:36}},
    kimarite_by_course:[{course:1,sample_count:22,win_rates_pct:{nige:36},loss_rates_pct:{sasare:14}}]
  }}};
  const r={grade:'PG1',boats:[b]};
  assert.equal(courseScope(r,date),'sg_g1');assert.equal(courseScope(r,day),'all');
  assert.equal(displayMonths(r,date),12);
  assert.equal(gradeCourse(b,12,'expected_course_stats',date).starts,22);
  assert.equal(gradeCourse(b,6,'expected_course_stats',date),null);
  assert.equal(gradeCourse({...b,registration_number:9999},12,'expected_course_stats',date),null);
  assert.equal(gradeCourse({...b,expected_entry_course:2},12,'expected_course_stats',date),null);
  const legacy={...b,course_stats_by_scope:{sg_g1_course:verified(1,12)}};
  assert.equal(gradeCourse(legacy,12,'expected_course_stats',date),null);
  const html=renderCourseMethodSections(r,date,null,badge,'NATIONAL','GRADE');
  assert.match(html,/全国・全レース区分・直近6か月/);
  assert.match(html,/全国SG・PG1・G1（日和区分）・直近1年/);
  assert.match(html,/36%/);assert.match(html,/14%/);
  assert.doesNotMatch(html,/全国SG・G1のみ/);
  assert.equal((html.match(/class="ochap-method-section"/g)||[]).length,2);
  assert.equal(displayMonths({grade:'SG',boats:[]},date),12);
});

// Exercise the actual renderer functions without executing the publishing CLI.
async function slitFunctions(issueDate){
  const {readFileSync}=await import('node:fs');
  const {runInNewContext}=await import('node:vm');
  const source=readFileSync(new URL('../scripts/render_ochap_frozen.mjs',import.meta.url),'utf8');
  const helpers=['e','num','stfmt','palette','textcol','svgtext'].map(name=>{
    const line=source.split('\n').find(s=>s.startsWith('const '+name+'='));
    assert.ok(line,'renderer helper '+name);
    return line;
  }).join('\n');
  const start=source.indexOf('function richSlit(r,d){');
  const end=source.indexOf('function rawCourse(d,b){',start);
  assert.ok(start>=0 && end>start);
  return runInNewContext(helpers+'\n'+source.slice(start,end)+'\n({richSlit,slitZeroGeometry})',{issueDate});
}
test('slit: zero-to-bow coordinate, signed ST and common spacing including outliers',async()=>{
  const {slitZeroGeometry}=await slitFunctions('2027-01-02');
  for(const values of [[0,.10,.18,null],[0,.66,-.42,null]]){
    const g=slitZeroGeometry(values);
    assert.equal(g.bow(0),g.zero);
    assert.ok(g.scale>0);
    assert.ok(g.bow(-.01)>g.zero && g.bow(.01)<g.zero);
    assert.ok(Math.abs(g.bow(.10)-g.bow(.11)-g.scale/100)<1e-9);
    for(const v of values.filter(v=>v!==null)){
      assert.ok(g.bow(v)>=190-1e-9 && g.bow(v)<=480+1e-9);
    }
  }
});
test('slit: Jan 2+ SVG follows coordinates and never plots unobserved historical zero',async()=>{
  const {richSlit,slitZeroGeometry}=await slitFunctions('2027-01-02');
  const r={venue_name:'試験場',race_number:1};
  const boats=[.08,.12,0,null,.2,.16].map((v,i)=>({boat:i+1,name:'試験 '+(i+1),
    course:{averageST:v,starts:i===5?0:15},program:{average_start_timing:.15}})).reverse();
  const d={boats};const before=JSON.stringify(d);const svg=richSlit(r,d);
  const g=slitZeroGeometry([.08,.12,.2]);
  assert.match(svg,new RegExp('data-zero-x="'+g.zero+'"'));
  const observed=[...svg.matchAll(/data-st="([^"]+)" data-bow-x="([^"]+)"/g)];
  assert.deepEqual(observed.map(m=>Number(m[1])),[.08,.12,.2]);
  for(const m of observed) assert.ok(Math.abs(Number(m[2])-g.bow(Number(m[1])))<1e-9);
  assert.equal((svg.match(/位置未取得/g)||[]).length,3);
  assert.match(svg,/L0 -3/); // outer bow tip at the signed ST anchor
  assert.match(svg,/L-1\.4 -2\.6/); // outline inset so stroke cannot overrun it
  assert.match(svg,/過去平均・展示値ではない/);
  assert.equal(JSON.stringify(d),before);
  const legacy=(await slitFunctions('2027-01-01')).richSlit(r,d);
  assert.match(legacy,/viewBox="0 0 640 320"/);
  assert.doesNotMatch(legacy,/data-zero-x=|data-bow-x=/);
});

test('slit: Jan 3+ uses exactly 1.5x spacing without changing zero, historical display or clipping',async()=>{
  const old=await slitFunctions('2027-01-02');
  const next=await slitFunctions('2027-01-03');
  const r={venue_name:'試験場',race_number:1};
  const values=[.12,.16,.14,.20,.17,.19];
  const d={boats:values.map((v,i)=>({boat:i+1,name:'試験 '+(i+1),
    course:{averageST:v,starts:15},program:{average_start_timing:.15}}))};
  const before=JSON.stringify(d);
  const a=old.slitZeroGeometry(values),b=next.slitZeroGeometry(values);
  assert.equal(a.scale,650);
  assert.equal(b.scale,975);
  assert.equal(b.scale/a.scale,1.5);
  assert.equal(a.zero,405);
  assert.equal(b.zero,a.zero);
  assert.equal(b.bow(0),405);
  assert.ok(Math.abs(b.bow(.12)-b.bow(.13)-9.75)<1e-9);
  const oldSvg=old.richSlit(r,d),newSvg=next.richSlit(r,d);
  assert.match(oldSvg,/0\.01秒＝6\.5px/);
  assert.match(newSvg,/0\.01秒＝9\.8px/);
  const positions=svg=>[...svg.matchAll(/data-st="([^"]+)" data-bow-x="([^"]+)"/g)].map(m=>[Number(m[1]),Number(m[2])]);
  const x=positions(oldSvg),y=positions(newSvg);
  assert.deepEqual(x.map(v=>v[0]),values);
  assert.deepEqual(y.map(v=>v[0]),values);
  for(let i=0;i<x.length;i++)assert.ok(Math.abs((405-y[i][1])-(405-x[i][1])*1.5)<1e-9);
  for(const v of [.35,-.31]){
    const g=next.slitZeroGeometry([0,v,.12,null]);
    assert.ok(g.scale>0&&g.scale<=975);
    assert.ok(g.bow(v)>=190-1e-9&&g.bow(v)<=480+1e-9);
    assert.equal(g.bow(0),405);
  }
  assert.equal(JSON.stringify(d),before);
});
