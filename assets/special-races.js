/* Select from the published M0 consensus; settle through the existing result scorer. */
(() => {
  'use strict';

  const labels = {
    special_teppan:'🎯 スーパー鉄板レース',
    special_myoumi:'🔥 妙味特選',
    main_x_reverse:'お茶P本線 × Gemi兄逆張り',
    reverse_x_main:'Gemi兄本線 × お茶P逆張り'
  };
  const types = ['special_teppan','special_myoumi'];
  const directions = ['main_x_reverse','reverse_x_main'];
  const validBoat = boat => /^[1-6]$/.test(String(boat));
  const validTicket = ticket => typeof ticket==='string' && /^[1-6](?:-[1-6]){2}$/.test(ticket) &&
    new Set(ticket.split('-')).size===3;
  const intersection = (a,b) => [...new Set(a)].filter(ticket=>b.includes(ticket));
  const tickets = (race,author,category) => {
    const entries=race.reporters?.[author]?.categories?.[category];
    return Array.isArray(entries)&&entries.every(validTicket)?entries:[];
  };
  const closedAt = new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const jstDayFormat = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'});
  const jstDay = date => {
    const parts=Object.fromEntries(jstDayFormat.formatToParts(date).map(part=>[part.type,part.value]));
    return parts.year+'-'+parts.month+'-'+parts.day;
  };
  const cache = new Map();

  // Public newspaper evidence is distinct from formal BC eligibility.
  function readerTimingVerified(data,r,forecast){
    const proof=r.ocha_publication_evidence,t=forecast?.gemiTiming;
    const deadline=Date.parse(r.deadline),frozen=Date.parse(t?.freeze_at);
    const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&
      JSON.stringify([...new Set(a)].sort())===JSON.stringify([...new Set(b)].sort());
    const time=v=>typeof v==='string'&&/(Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
    return data.builder==='ochap.press.consensus.missing.v1'&&data.reference_only===true&&data.formal_pair_verified===false&&
      r.comparison_error!==true&&!r.ocha_exclusion_reason&&
      /^[a-f0-9]{40}$/.test(proof?.commit||'')&&time(proof?.published_at)&&Date.parse(proof.published_at)<deadline&&
      t?.frozen_before_race_closing===true&&time(t.freeze_at)&&time(t.closing_at)&&frozen<deadline&&Date.parse(t.closing_at)===deadline&&
      new Date(frozen+9*3600000).toISOString().slice(0,10)===data.date&&
      /^[a-f0-9]{64}$/.test(t.observed_public_sha256||'')&&t.observed_public_sha256===data.public_source_hashes?.gemi_public_json_sha256&&
      ['ocha','gemi'].every(a=>['main','reverse','navi'].every(k=>same(r.reporters?.[a]?.categories?.[k],forecast?.[a]?.[k])));
  }
  function select(data,issue,forecasts={}){
    if(data?.schema_version!=='ochap.public.consensus.v1'||data.edition!=='M0'||data.date!==issue?.date||
      !Array.isArray(data.races))return new Map();
    data=window.OchaPConsensus.normalizePublishedData(data);
    const reference=window.OchaPConsensus.isUnverifiedComparison(data);
    const eligible=window.OchaPConsensus.eligibleRaces(data,issue);
    const late=new Set(issue?.post_deadline_reference_races||[]);
    const comparable=r=>reference||r.input_versions_differ===true
      ?!late.has(r.race_id)&&Number.isFinite(Date.parse(r.deadline))
      :eligible(r);
    const picks=new Map();
    for(const race of data.races){
      const {venue_code,race_no,race_id,deadline}=race;
      if(!Number.isInteger(venue_code)||venue_code<1||venue_code>24||!Number.isInteger(race_no)||race_no<1||
        race_no>12||typeof race.venue!=='string'||race_id!=='v'+venue_code+'-r'+race_no||!comparable(race)||
        !Number.isFinite(Date.parse(deadline))||new Date(Date.parse(deadline)+9*3600000).toISOString().slice(0,10)!==data.date)continue;
      const ocha=tickets(race,'ocha','main'),gemi=tickets(race,'gemi','main');
      const main=intersection(ocha,gemi);
      const forecast=forecasts?.[race_id];
      const ochaMark=race.ocha_marks?.[0]??forecast?.ocha?.published_main_mark;
      const gemiMark=race.gemi_marks?.[0]??forecast?.gemi?.published_main_mark;
      const different=validBoat(ochaMark)&&validBoat(gemiMark)&&String(ochaMark)!==String(gemiMark);
      const crossForward=different?intersection(ocha,tickets(race,'gemi','reverse')):[];
      const crossReverse=different?intersection(gemi,tickets(race,'ocha','reverse')):[];
      const teppan=ocha.length===4&&gemi.length===4&&main.length===4?main:[];
      const myoumi=[...new Set([...crossForward,...crossReverse])];
      if(!teppan.length&&!myoumi.length)continue;
      picks.set(race_id,{
        race_id,venue_code,race_no,venue:race.venue,reference_only:reference||race.input_versions_differ===true,reference_timing_unverified:!eligible(race),reader_timing_verified:readerTimingVerified(data,race,forecast),deadline,closing_time:closedAt.format(new Date(deadline)),
        ochaMark:validBoat(ochaMark)?String(ochaMark):null,gemiMark:validBoat(gemiMark)?String(gemiMark):null,
        ochaMethod:race.ocha_method||forecast?.ocha?.predicted_method,
        gemiMethod:race.gemi_method||forecast?.gemi?.predicted_method,
        special_teppan:teppan,special_myoumi:myoumi,main_x_reverse:crossForward,reverse_x_main:crossReverse
      });
    }
    return picks;
  }

  function fromPublishedForecasts(date,issue,forecasts){
    const timestamps=[issue.reporters?.ocha?.frozen_at_jst,issue.publication_timing_checked_at,
      issue.reporters?.gemi?.recorded_freeze_at_jst,
      issue.gemi_first_publication_confirmed_at_jst||issue.gemi_publication_timing_checked_at];
    const cutoff=Math.max(...timestamps.map(value=>
      typeof value==='string'&&/(Z|[+-]\d{2}:\d{2})$/.test(value)?Date.parse(value):NaN));
    if(!Number.isFinite(cutoff)||new Date(cutoff+9*3600000).toISOString().slice(0,10)!==date)return null;
    const races=[];
    for(const [id,record] of Object.entries(forecasts||{})){
      const parts=id.match(/^v(\d+)-r(\d+)$/),deadline=record.meta?.closing_at;
      if(!parts||!record.ocha||!record.gemi||!Number.isFinite(Date.parse(deadline))||Date.parse(deadline)<=cutoff||
        Date.parse(record.gemiTiming?.closing_at)!==Date.parse(deadline)||
        !(Date.parse(record.gemiTiming?.freeze_at)<Date.parse(deadline)))continue;
      races.push({
        race_id:id,venue_code:Number(parts[1]),race_no:Number(parts[2]),venue:record.meta.venue,
        deadline,pair_timing_eligible:true,reporters:{ocha:{categories:record.ocha},gemi:{categories:record.gemi}}
      });
    }
    return races.length?{schema_version:'ochap.public.consensus.v1',edition:'M0',date,races}:null;
  }


  // Reference result header: no writes to frozen forecasts or formal BC.
  let headerState=null, headerTimer=null;
  const resultYen=n=>Number.isInteger(n)&&n>=100?n.toLocaleString('ja-JP')+'円':'—円';
  function popularity(row,kind,order){
    const entry=row.api_result?.payouts?.[kind]?.find?.(x=>x.combination===order);
    const values=[row[kind+'_popularity'],row[kind+'_popularity_rank'],entry?.popularity,entry?.popularity_rank,entry?.label];
    for(const v of values){
      const match=String(v??'').trim().match(/^([1-9][0-9]{0,2})(?:番人気)?$/);
      if(match&&Number(match[1])<=(kind==='trifecta'?120:30))return match[1]+'番人気';
    }
    return '人気—';
  }
  function hitLabels(pick,order){
    if(!pick||!validTicket(order))return [];
    const definitions=[['special_myoumi','特選的中'],['special_iron','鉄板的中'],['special_teppan','スーパー鉄板的中']];
    return definitions.filter(([key])=>Array.isArray(pick[key])&&pick[key].includes(order)).map(([,label])=>label);
  }
  function reporterStatus(f,order){
    if(!f)return '予想未取得';
    const tickets=['main','reverse','navi'].flatMap(k=>Array.isArray(f[k])?f[k].filter(validTicket):[]);
    return !tickets.length?'予想未取得':tickets.includes(order)?'的中':'不的中';
  }
  function coloredOrder(boats){
    const out=element('span',undefined,'ochap-ticket-color');
    boats.forEach((n,i)=>{
      if(i)out.append(document.createTextNode('-'));
      const b=element('span',String(n),'ochap-ticket-boat oc-b'+n);
      Object.assign(b.style,{minWidth:'18px',height:'20px',fontSize:'12px',padding:'0 2px'});
      out.append(b);
    });
    return out;
  }
  function readCancellations(feed,date){
    const out=new Set(),seen=new Set();
    if(feed?.date!==date||feed.schema_version!=='1.0'||!Array.isArray(feed.cancellations))return out;
    const source='https://www.boatrace.jp/owpc/pc/race/index?hd='+date.replaceAll('-','');
    for(const c of feed.cancellations){
      if(!Number.isInteger(c?.venue_code)||c.venue_code<1||c.venue_code>24||!Number.isInteger(c.race_no)||c.race_no<1||c.race_no>12)continue;
      const key=c.venue_code+':'+c.race_no;
      if(seen.has(key)){out.delete(key);continue;}seen.add(key);
      const m=typeof c.announcement==='string'&&c.announcement.match(/^([1-9]|1[0-2])R(以降)?中止$/);
      if(c.status==='OFFICIAL_CANCELLED'&&c.source_url===source&&Number.isFinite(Date.parse(c.observed_at_jst))&&
         (c.announcement==='全レース中止'||m&&(m[2]?c.race_no>=Number(m[1]):c.race_no===Number(m[1]))))out.add(key);
    }
    return out;
  }
  function decorateResult(host,id,deadline,venue){
    const state=headerState;
    if(!host||!state)return;
    const old=host.querySelector(':scope > .ochap-header-result');
    const match=id?.match(/^v(\d+)-r(\d+)$/),key=match&&match[1]+':'+match[2],row=key&&state.bulletin?.results.get(key);
    if(key&&!row&&state.cancellations?.has(key)){
      if(old?.dataset.signature==='official-cancelled')return;
      const wrap=element('div',undefined,'ochap-header-result');
      wrap.dataset.signature='official-cancelled';
      const label=element('strong','開催中止');
      label.style.color='#a64b13';wrap.append(label);
      if(old)old.replaceWith(wrap);else host.append(wrap);
      return;
    }
    if(!row||!validTicket(row.order?.join('-'))||row.venue!==venue||
       !(Date.parse(deadline)<state.bulletin.checkedAt)){
      old?.remove();return;
    }
    const order=row.order.join('-'),two=row.order.slice(0,2).join('-'),pick=state.picks?.get(id),f=state.forecasts?.[id];
    const hits=hitLabels(pick,order),threePop=popularity(row,'trifecta',order),twoPop=popularity(row,'exacta',two);
    const reporters=f?['お茶P '+reporterStatus(f.ocha,order),'Gemi兄 '+reporterStatus(f.gemi,order)].join(' ／ '):'';
    const method=window.OchaPConsensus.methodLabel(row);
    const signature=JSON.stringify([row.official_confirmed,order,method,row.trifecta_payout_yen,row.exacta_payout_yen,threePop,twoPop,hits,reporters]);
    if(old?.dataset.signature===signature)return;
    const wrap=element('div',undefined,'ochap-header-result');
    wrap.dataset.signature=signature;
    Object.assign(wrap.style,{fontSize:'12px',lineHeight:'1.5',fontWeight:'500',marginTop:'4px',display:'flex',flexDirection:'column',gap:'2px',maxWidth:'100%'});
    const line=(label,boats,amount,pop)=>{
      const node=element('div');
      Object.assign(node.style,{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'4px'});
      node.append(element('strong',label),coloredOrder(boats),element('span',resultYen(amount)+'（'+pop+'）'));
      return node;
    };
    wrap.append(line((row.official_confirmed===true?'確定':'速報')+' 3連単',row.order,row.trifecta_payout_yen,threePop),
      line('2連単',row.order.slice(0,2),row.exacta_payout_yen,twoPop));
    wrap.append(element('span','決まり手：'+method));
    if(hits.length){
      const h=element('strong',hits.join(' ／ '));
      h.style.color='#168044';wrap.append(h);
    }
    if(reporters)wrap.append(element('span',reporters));
    if(old)old.replaceWith(wrap);else host.append(wrap);
  }
  // Legacy archived headers carry a human-readable JST closing time, not data-deadline.
  // Never overwrite an existing attribute, and never infer a missing/ambiguous time.
  function readHeaderDeadline(article,date){
    if(article.hasAttribute('data-deadline'))return article.dataset.deadline;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>=jstDay(new Date()))return undefined;
    const head=article.querySelector(':scope > .race-head');
    const matches=[...(head?.textContent||'').matchAll(/(?:^|[\s｜|])締切(?:予定)?\s+([01]\d|2[0-3]):([0-5]\d)(?![\d:])/g)];
    if(matches.length!==1)return undefined;
    return date+'T'+matches[0][1]+':'+matches[0][2]+':00+09:00';
  }
  function refreshResultHeaders(){
    if(!headerState||headerState.date!==window.__OCHAP_SELECTED_DATE__)return;
    for(const article of document.querySelectorAll('article[id]')){
      const heading=article.querySelector(':scope > .race-head h2');
      const title=heading?.textContent.match(/^(.+?)\s+(\d+)R/);
      if(title)decorateResult(article.querySelector(':scope > .race-head'),article.id,readHeaderDeadline(article,headerState.date),title[1].replace(/^注目\s*/,''));
    }
    for(const card of document.querySelectorAll('.special-card[data-race-id]')){
      const pick=headerState.picks?.get(card.dataset.raceId);
      if(pick)decorateResult(card.querySelector('.special-card-head'),pick.race_id,pick.deadline,pick.venue);
    }
  }
  function startResultHeaders(date,forecasts){
    if(typeof document==='undefined'||date!==window.__OCHAP_SELECTED_DATE__)return;
    if(headerState?.date===date){if(forecasts)headerState.forecasts=forecasts;return;}
    const state=headerState={date,forecasts,picks:null,bulletin:null,loading:false};
    const update=async()=>{
      if(state.loading||document.visibilityState==='hidden')return;
      state.loading=true;
      try{
        const [feed,latestForecasts]=await Promise.all([
          window.OchaPReaderTransport?window.OchaPReaderTransport.readResult(date):fetch('./data/public-results/'+date+'.json',{cache:'no-store'}).then(r=>r.ok?r.json():null),
          window.OchaPReaderTransport?window.OchaPHitReporters?.load(date).catch(()=>null):null
        ]);
        if(latestForecasts)state.forecasts=latestForecasts;
        if(!feed)return;
        const bulletin=window.OchaPConsensus.readBulletin(feed,date);
        if(headerState!==state||!bulletin||bulletin.checkedAt<(state.bulletin?.checkedAt??-Infinity))return;
        state.bulletin=bulletin;state.cancellations=readCancellations(feed,date);refreshResultHeaders();
      }catch(_){/* Retain the previous validated result on transient failure. */}
      finally{state.loading=false;}
    };
    update();
    if(headerTimer!==null)clearInterval(headerTimer);
    if(jstDay(new Date())===date)headerTimer=setInterval(()=>{
      if(jstDay(new Date())!==date||headerState!==state){clearInterval(headerTimer);headerTimer=null;return;}
      update();
    },90000);
  }

  // Incomplete comparisons must never masquerade as a confirmed zero.
  function incompleteComparison(source,issue,published){
    const expected=issue?.official_target_races||issue?.races||source.coverage?.expected_races;
    const coverage=source.coverage;
    return (Number.isInteger(expected)&&source.races.length!==expected)||
      (coverage&&(coverage.expected_races!==source.races.length||
        coverage.paired_races!==coverage.expected_races||
        coverage.missing_races>0||coverage.waiting_races>0||coverage.error_races>0))||
      (published&&source.races.some(r=>['waiting','uncompiled','error'].includes(window.OchaPConsensus.comparisonStatus(r,3))));
  }
  function load(date,issue,forecasts){
    startResultHeaders(date,forecasts);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||issue?.date!==date||!window.OchaPConsensus?.eligibleRaces)
      return Promise.resolve(null);
    if(!cache.has(date)){
      const request=fetch('./data/consensus/'+date+'.json',{cache:'no-store'}).then(response=>{
        if(!response.ok)throw Error('一致予想を取得できません');
        return response.json();
      }).catch(()=>{
        cache.delete(date);
        return null;
      });
      cache.set(date,request);
    }
    return cache.get(date).then(data=>{
      const source=data?.schema_version==='ochap.public.consensus.v1'&&data.date===date&&data.edition==='M0'&&Array.isArray(data.races)
        ?data:fromPublishedForecasts(date,issue,forecasts);
      const picks=source?select(source,issue,forecasts):null;
      if(picks)picks.incomplete=!!incompleteComparison(source,issue,source===data);
      if(headerState?.date===date){headerState.picks=picks;refreshResultHeaders();}
      return picks;
    });
  }

  function score(rows,picks,group){
    const eligible=rows.filter(row=>{
      const p=picks.get(key(row));
      return p?.[group].length&&(!p.reference_timing_unverified||p.reader_timing_verified===true);
    });
    const forecasts=Object.fromEntries(eligible.map(row=>[key(row),{special:{main:picks.get(key(row))[group]}}]));
    const result=window.OchaPHitReporters.score(eligible,forecasts,'special','main','three');
    return {...result,target:eligible.length,
      confirmed:eligible.filter(row=>row.official_confirmed===true&&row.order).length};
  }

  const key=row=>'v'+row.venue_code+'-r'+row.race_no;
  const activeTypes=pick=>types.filter(type=>pick?.[type].length);
  const element=(tag,text,cls)=>{
    const node=document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  };
  const badge=(type,text=labels[type])=>element('span',text,'special-badge '+type);

  function tagForecastCards(picks){
    for(const [id,pick] of picks){
      const article=document.getElementById(id);
      const header=article?.querySelector('.race-head h2, header h2, h2');
      if(!header||header.querySelector('.special-badges'))continue;
      const badges=element('span',undefined,'special-badges');
      badges.append(...activeTypes(pick).map(type=>badge(type)));
      header.append(badges);
    }
  }

  function mount(root,picks,onJump){
    root.replaceChildren(element('h2','特選レース'));
    if(!picks?.size){
      root.append(element('p',picks?.incomplete?'一致予想が未集計または一部不足しています。特選レースは確認中です。':picks?'この号に該当する特選レースはありません。':'この号の一致予想を取得できませんでした。'));
      return;
    }
    if(picks.incomplete)root.append(element('p','一致予想の一部が未集計です。表示は確認済み分のみです。','public-note'));
    const sorted=[...picks.values()].sort((a,b)=>Date.parse(a.deadline)-Date.parse(b.deadline)||
      a.venue_code-b.venue_code||a.race_no-b.race_no);
    const isToday=jstDay(new Date())===jstDay(new Date(sorted[0].deadline));
    const filters=element('div',undefined,'public-controls');
    const list=element('div',undefined,'special-cards');
    const timeCount=isToday?element('p',undefined,'public-note special-time-count'):null;
    function filter(label,options){
      const control=element('label',label+' '),select=element('select');
      select.setAttribute('aria-label',label);
      for(const [value,text] of options){
        const option=element('option',text);
        option.value=value;
        select.append(option);
      }
      control.append(select);
      filters.append(control);
      select.addEventListener('change',render);
      return select;
    }
    const venues=[...new Map(sorted.map(pick=>[String(pick.venue_code),pick.venue]))];
    const venue=filter('開催場',[['','全場'],...venues]);
    const category=filter('特選区分',[['','全区分'],...types.map(type=>[type,labels[type]])]);
    // Add a cutoff toggle only for the current JST edition. Older editions retain their original view.
    const closedToggle=isToday?element('input'):null;
    if(closedToggle){
      closedToggle.type='checkbox';
      const closedLabel=element('label',undefined,'special-closed-label');
      const caption=element('span','締切済みも表示','special-closed-caption');
      closedLabel.append(closedToggle,caption);
      filters.append(closedLabel);
      closedToggle.addEventListener('change',render);
    }
    function render(){
      const expanded=new Set([...list.querySelectorAll('.special-card')].filter(card=>
        card.querySelector('details')?.open).map(card=>card.dataset.raceId));
      const matching=sorted.filter(pick=>(!venue.value||venue.value===String(pick.venue_code))&&
        (!category.value||pick[category.value].length));
      const now=Date.now();
      const upcoming=isToday?matching.filter(pick=>Date.parse(pick.deadline)>now):matching;
      const closed=isToday?matching.filter(pick=>Date.parse(pick.deadline)<=now):[];
      const shown=isToday?(closedToggle.checked?[...upcoming,...closed]:upcoming):matching;
      if(timeCount)timeCount.textContent='未締切 '+upcoming.length+'R／締切済 '+closed.length+'R';
      list.replaceChildren();
      for(const pick of shown){
        const card=element('article',undefined,'public-card special-card');
        card.dataset.raceId=pick.race_id;
        const heading=element('h3',pick.venue+' '+pick.race_no+'R');
        const badges=element('div',undefined,'special-badges');
        badges.append(...activeTypes(pick).map(type=>badge(type)));
        const head=element('div',undefined,'special-card-head');
        head.append(heading,element('span',(isToday&&Date.parse(pick.deadline)<=now?'締切済 ':'締切 ')+pick.closing_time,'public-note'),badges);
        card.append(head);
        const summaryTickets=[...new Set([...pick.special_teppan,...pick.special_myoumi])];
        const tickets=element('div',undefined,'special-tickets');
        tickets.append(...summaryTickets.map(ticket=>element('span',ticket)));
        card.append(tickets);
        const detail=element('details');
        detail.open=expanded.has(pick.race_id);
        detail.append(element('summary','両記者の予想・内訳'));
        detail.append(element('p','お茶P ◎'+(pick.ochaMark??'—')+'・'+(pick.ochaMethod||'—')+
          ' ／ Gemi兄 ◎'+(pick.gemiMark??'—')+'・'+(pick.gemiMethod||'—')));
        for(const group of ['special_teppan',...directions]){
          if(!pick[group].length)continue;
          const label=group==='special_teppan'?'一致本線4点':labels[group];
          const line=element('div',undefined,'special-picks');
          const chips=element('div',undefined,'special-tickets');
          chips.append(...pick[group].map(ticket=>element('span',ticket)));
          line.append(element('strong',label),chips);
          detail.append(line);
        }
        card.append(detail);
        const link=element('a','レース詳報');
        const url=new URL(location.href);
        url.searchParams.delete('view');
        url.hash=pick.race_id;
        link.href=url.href;
        link.addEventListener('click',event=>{
          if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
          if(onJump(pick.race_id))event.preventDefault();
        });
        card.append(link);
        list.append(card);
        decorateResult(head,pick.race_id,pick.deadline,pick.venue);
      }
      if(!shown.length)list.append(element('p',isToday&&matching.length&&!closedToggle.checked
        ?'未締切の特選レースはありません。「締切済みも表示」で確認できます。'
        :'この条件に該当するレースはありません。'));
    }
    if(timeCount)root.append(filters,timeCount,list);
    else root.append(filters,list);
    render();
    if(isToday){
      let lastClosed=sorted.filter(pick=>Date.parse(pick.deadline)<=Date.now()).length;
      const refresh=()=>{
        if(document.visibilityState==='hidden'||root.hidden)return;
        const current=sorted.filter(pick=>Date.parse(pick.deadline)<=Date.now()).length;
        if(current!==lastClosed){lastClosed=current;render();}
      };
      setInterval(refresh,30000);
      document.addEventListener('visibilitychange',refresh);
      new MutationObserver(refresh).observe(root,{attributes:true,attributeFilter:['hidden']});
    }
  }

  window.OchaPSpecial=Object.freeze({load,select,score,activeTypes,tagForecastCards,mount,labels,popularity,hitLabels,reporterStatus,readCancellations});
})();
