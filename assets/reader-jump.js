/* Navigate only to content already present in the selected newspaper view. */
(() => {
  'use strict';
  const datebar=document.getElementById('ochap-issue-datebar');
  const tabs=document.getElementById('ochap-public-roles');
  if(!datebar||!tabs)return;
  const body=document.body;
  body.classList.add('ochap-navy-reader');
  const make=(tag,text)=>{
    const el=document.createElement(tag);
    if(text)el.textContent=text;
    return el;
  };
  const button=(text,action)=>{
    const el=make('button',text);
    el.type='button';
    el.addEventListener('click',action);
    return el;
  };
  const visible=el=>!!el&&el.getClientRects().length>0;
  const first=(root,selector)=>[...root.querySelectorAll(selector)].find(visible);
  const items=[
    ['予想','forecast'],['お気に入り場','favorites'],['特選レース','special'],['買い目一致','consensus'],
    ['結果速報','results'],['記者比較','versus']
  ];
  const open=button('ページ内移動 ▾',show);
  open.id='ochap-jump-open';
  open.setAttribute('aria-haspopup','dialog');
  open.setAttribute('aria-controls','ochap-jump-dialog');
  const dialog=make('dialog');
  dialog.id='ochap-jump-dialog';
  dialog.setAttribute('aria-labelledby','ochap-jump-title');
  datebar.append(open);
  if(typeof dialog.showModal!=='function'){open.remove();return;}
  body.append(dialog);
  dialog.addEventListener('click',ev=>{
    if(ev.target!==dialog)return;
    const b=dialog.getBoundingClientRect();
    if(ev.clientX<b.left||ev.clientX>b.right||ev.clientY<b.top||ev.clientY>b.bottom)dialog.close();
  });
  const offsets=()=>{
    const dateHeight=datebar.getBoundingClientRect().height;
    body.style.setProperty('--ochap-date-height',Math.ceil(dateHeight)+'px');
    body.style.setProperty('--ochap-sticky-height',Math.ceil(dateHeight+tabs.getBoundingClientRect().height)+'px');
  };
  offsets();
  if(window.ResizeObserver){
    const observer=new ResizeObserver(offsets);
    observer.observe(datebar);
    observer.observe(tabs);
  }else window.addEventListener('resize',offsets,{passive:true});

  function to(target){
    if(!target)return;
    for(let parent=target.parentElement;parent;parent=parent.parentElement){
      if(parent.tagName==='DETAILS')parent.open=true;
    }
    if(!visible(target))return;
    if(target.tagName==='SUMMARY'&&target.parentElement.tagName==='DETAILS')target.parentElement.open=true;
    target.dataset.ochapJumpTarget='';
    if(!target.matches('button,select,summary,a[href],[tabindex]'))target.tabIndex=-1;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'start'});
  }
  function categoryButtons(title,entries){
    if(!entries.length)return;
    const row=make('div');
    row.className='ochap-jump-buttons';
    for(const [label,action] of entries)row.append(button(label,()=>{
      dialog.close();
      requestAnimationFrame(action);
    }));
    dialog.append(make('h3',title),row);
  }
  function viewAnchors(view){
    const root=document.getElementById('ochap-'+view+'-view');
    if(view==='forecast'){
      const filter=first(document,'.toolbar,#venue,.venue-links,.venue-nav');
      const digest=first(document,'#digestBtn');
      const cards=first(document,'#cardsBtn');
      return [
        ...(filter?[['開催場・レース選択',()=>to(filter)]]:[]),
        ...(digest?[['全体ダイジェスト',()=>{digest.click();requestAnimationFrame(()=>to(document.getElementById('digest')));}]]:[]),
        ...(cards?[['レース詳報',()=>{cards.click();requestAnimationFrame(()=>to(first(document,'main article[id]')));}]]:[])
      ];
    }
    if(!root)return [];
    const anchors={
      favorites:[['開催場を選ぶ','.favorite-venue-picker'],['お気に入りのレース一覧','.favorite-race-list:has(article)']],
      special:[['開催場・特選区分','.public-controls'],['特選レース一覧','.special-cards']],
      consensus:[['一致成績','.public-grid'],['開催場・結果の絞り込み','.public-controls:has(select)'],['一致レース一覧','.consensus-races']],
      results:[['記者・区分別の成績','#lr-performance'],['高配当の的中','#lr-high'],
        ['速報の集計・平買い収支','details[data-drawer="bulletin-summary"] > summary'],
        ['レース結果一覧','#lr-list'],['特選レースの成績','#lr-special'],
        ['集計の見方','.lr-howto>summary']],
      versus:[['記者別成績','.ochap-score-grid'],['予想区分別 成績比較','.ochap-score-categories'],
        ['高配当的中','.ochap-score-high'],['全レース的中一覧','.ochap-score-by-race'],
        ['比較スコアボード','.public-card:has(>h2)']]
    };
    return (anchors[view]||[]).flatMap(([label,selector])=>{
      const target=root.querySelector(selector);
      return target?[[label,()=>to(root.querySelector(selector))]]:[];
    });
  }
  function raceAnchors(){
    const candidates=[...document.querySelectorAll('main article[id]')].filter(visible);
    if(!candidates.length)return null;
    const bar=tabs.getBoundingClientRect().bottom+9;
    const article=candidates.filter(el=>el.getBoundingClientRect().bottom>bar)
      .reduce((best,el)=>!best||el.getBoundingClientRect().top<best.getBoundingClientRect().top?el:best,null);
    if(!article)return null;
    const headings=[...article.querySelectorAll('h3,summary')].filter(visible);
    const labels=[
      ['本線',/^本線/],['舟券ナビ',/^舟券ナビ/],['逆張り',/^逆張り/],
      ['出走表・コース成績',/^(?:01\s*)?出走表/],['コースデータ',/^(?:02\s*)?.*コース(?:別|データ)/],
      ['展開解説',/^(?:04\s*)?(?:展開予想|展開解説|解説詳報)/],
      ['ST・スリット',/^(?:03\s*)?.*(?:ST詳細|スリット隊形|ST・スリット)/]
    ];
    const entries=labels.flatMap(([label,pattern])=>{
      const h=headings.find(el=>pattern.test(el.textContent.trim()));
      return h?[[label,()=>to(h)]]:[];
    });
    if(!entries.length)return null;
    const title=(article.querySelector('h2')?.textContent||'レース詳報').match(/^.*?\d+R/)?.[0]||'レース詳報';
    return {title,entries};
  }
  function show(){
    const view=tabs.querySelector('[aria-pressed=true]')?.dataset.view||'forecast';
    const header=make('header');
    const title=make('h2','ページ内移動');
    title.id='ochap-jump-title';
    header.append(title,button('閉じる',()=>dialog.close()));
    dialog.replaceChildren(header);
    categoryButtons('このタブ', [['ページの先頭',()=>window.scrollTo(0,0)],...viewAnchors(view)]);
    const race=view==='forecast'?raceAnchors():null;
    if(race)categoryButtons(race.title+' の詳報',race.entries);
    categoryButtons('別のタブ',items.filter(([,key])=>key!==view&&tabs.querySelector('button[data-view="'+key+'"]')).map(([label,key])=>[
      label,()=>tabs.querySelector('button[data-view="'+key+'"]')?.click()
    ]));
    dialog.showModal();
  }
})();


/* No.05-B: remember only a displayed race; never override explicit navigation. */
(() => {
  'use strict';
  const KEY='ochap.reader.last-race.v1';
  const date=window.__OCHAP_SELECTED_DATE__;
  const venue=document.getElementById('venue'), race=document.getElementById('race');
  const cards=document.getElementById('cards'), tabs=document.getElementById('ochap-public-roles');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!venue||!race||!cards||!tabs)return;
  const articles=[...cards.querySelectorAll('article[id][data-venue][data-race]')];
  const byId=new Map(articles.map(a=>[a.id,a]));
  const option=(select,value)=>[...select.options].some(o=>o.value===value);
  const valid=a=>!!a&&/^\d{1,2}$/.test(a.dataset.venue)&&/^(?:[1-9]|1[0-2])$/.test(a.dataset.race)
    &&option(venue,a.dataset.venue)&&option(race,a.dataset.race);
  const forecast=()=>tabs.querySelector('[aria-pressed=true]')?.dataset.view==='forecast';
  const shown=a=>valid(a)&&!a.hidden&&a.getClientRects().length>0;
  const canceled=a=>/^(?:cancelled|canceled|cancel)$/i.test(a.dataset.status||a.dataset.resultStatus||'')
    ||/中止/.test(a.querySelector(':scope > .race-head h2')?.textContent||'');
  const safeRead=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'null')}catch(_){return null}};
  let last= safeRead(), restoring=false, explicit=false;
  const initial=new URL(location.href);
  const historyReturn=performance.getEntriesByType('navigation')[0]?.type==='back_forward';
  const signature=s=>JSON.stringify(s);
  const store=a=>{
    if(restoring||!forecast()||!valid(a)||canceled(a))return;
    const s={date,venue:a.dataset.venue,race:Number(a.dataset.race),
      reporter:a.dataset.ochapReporterActive==='gemi'?'gemi':'ocha'};
    if(signature(s)===signature(last))return;
    try{localStorage.setItem(KEY,signature(s));last=s}catch(_){}
  };
  const exact=()=>articles.find(a=>a.dataset.venue===venue.value&&a.dataset.race===race.value&&shown(a));
  const inViewport=()=>{
    const top=Math.max(0,tabs.getBoundingClientRect().bottom);
    return articles.find(a=>{
      if(!shown(a))return false;
      const b=a.getBoundingClientRect();
      return b.bottom>top+1&&b.top<innerHeight;
    });
  };
  const current=()=>exact()||inViewport();
  const saveCurrent=()=>{const a=current();if(a)store(a)};
  // Explicit selection supersedes a previously supplied race hash.
  const clearHash=()=>{
    if(!location.hash||!/^https?:$/.test(location.protocol))return;
    try{const u=new URL(location.href);u.hash='';history.replaceState(history.state,'',u.pathname+u.search)}catch(_){}
  };
  for(const el of [venue,race]){
    el.addEventListener('input',e=>{
      if(restoring)return;
      const a=exact(), linked=byId.get(location.hash.slice(1));
      if(e.isTrusted||linked&&(venue.value!==linked.dataset.venue||
          race.value!=='all'&&race.value!==linked.dataset.race)){
        explicit=true;clearHash();
      }
      if(a)store(a);
    });
  }
  document.addEventListener('click',e=>{
    if(restoring||!e.isTrusted)return;
    const el=e.target.closest?.('button,a,summary');
    if(!el)return;
    explicit=true;
    if(el.id==='reset'||el.matches('[data-jump-venue],[data-jump-race]'))clearHash();
    if(el.id==='reset'){
      try{if(last?.date===date)localStorage.removeItem(KEY)}catch(_){}
      last=null;return;
    }
    // Existing handlers run first; use the actual resulting race, never a guessed ID.
    requestAnimationFrame(()=>{
      if(!forecast())return;
      const a=el.closest('article[id][data-venue][data-race]');
      if(shown(a)){store(a);return}
      const hash=byId.get(location.hash.slice(1));
      if(shown(hash)&&el.matches('a[href*="#"]')){store(hash);return}
      saveCurrent();
    });
  },{passive:true});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveCurrent()});
  window.addEventListener('pagehide',saveCurrent);
  // A user-entered hash on an already open document is explicit navigation.
  window.addEventListener('hashchange',()=>{
    explicit=true;
    const target=byId.get(location.hash.slice(1));
    if(!valid(target)||!forecast())return;
    restoring=true;
    try{
      venue.value=target.dataset.venue;race.value=target.dataset.race;
      const q=document.getElementById('query');if(q)q.value='';
      race.dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('cardsBtn')?.click();
      if(shown(target))target.scrollIntoView({block:'start',behavior:'instant'});
    }finally{restoring=false}
    store(target);
  });
  // URL date selects the edition; never apply a saved state from a different issue.
  // A supplied hash, non-forecast view or history navigation is authoritative.
  const entry=window.__OCHAP_READER_HISTORY_ENTRY__;
  const entryOwnsSelection=entry?.date===date&&entry.hash===initial.hash&&option(venue,entry.venue)&&option(race,entry.race);
  if(historyReturn||entryOwnsSelection||initial.hash||initial.searchParams.get('view')&&initial.searchParams.get('view')!=='forecast'
      ||!last||last.date!==date||!['ocha','gemi'].includes(last.reporter)
      ||typeof last.venue!=='string'||!Number.isInteger(last.race))return;
  const target=articles.find(a=>a.dataset.venue===last.venue&&Number(a.dataset.race)===last.race);
  if(!valid(target)||canceled(target))return;
  const saved=last;
  // Wait only one frame for all injected scripts to finish; no polling or new requests.
  requestAnimationFrame(()=>{
    if(explicit||!forecast()||location.hash||!valid(target)||canceled(target))return;
    restoring=true;
    try{
      venue.value=target.dataset.venue;race.value=target.dataset.race;
      const query=document.getElementById('query');if(query)query.value='';
      race.dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('cardsBtn')?.click();
      const reporter=[...target.querySelectorAll(':scope > .ochap-report-tabs button')].find(b=>
        saved.reporter==='gemi'?b.textContent.includes('Gemi兄'):b.textContent.includes('お茶P'));
      if(reporter&&reporter.getAttribute('aria-pressed')!=='true')reporter.click();
      if(shown(target))target.scrollIntoView({block:'start',behavior:'instant'});
    }finally{restoring=false}
  });
})();
