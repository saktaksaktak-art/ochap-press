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
        race_id,venue_code,race_no,venue:race.venue,reference_only:reference||race.input_versions_differ===true,reference_timing_unverified:!eligible(race),deadline,closing_time:closedAt.format(new Date(deadline)),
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

  function load(date,issue,forecasts){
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
      return source?select(source,issue,forecasts):null;
    });
  }

  function score(rows,picks,group){
    const eligible=rows.filter(row=>!picks.get(key(row))?.reference_timing_unverified&&picks.get(key(row))?.[group].length);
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
      if(pick.reference_only)badges.append(element('span','参考比較','public-note'));
      header.append(badges);
    }
  }

  function mount(root,picks,onJump){
    root.replaceChildren(element('h2','特選レース'));
    if(!picks?.size){
      root.append(element('p',picks?'この号に該当する特選レースはありません。':'この号の一致予想を取得できませんでした。'));
      return;
    }
    if([...picks.values()].some(p=>p.reference_only))root.append(element('p','参考比較：入力版不一致または正式認証未成立の一致予想も表示します。正式BC対象外。締切前確認済みのものだけ参考成績を集計します。','public-note'));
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
        if(pick.reference_only)card.append(element('p','参考比較・正式BC対象外'+(pick.reference_timing_unverified?'（締切前認証未確認）':''),'public-note'));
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

  window.OchaPSpecial=Object.freeze({load,select,score,activeTypes,tagForecastCards,mount,labels});
})();
