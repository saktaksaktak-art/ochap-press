/* Public press navigation v1. Public editorial stats only; never fetch internal BC. */
(() => {
  'use strict';
  const issueDate = window.__OCHAP_SELECTED_DATE__;
  const datebar = document.getElementById('ochap-issue-datebar');
  const body = document.body;
  if (!issueDate || !datebar || document.getElementById('ochap-public-roles')) return;

  const nav = document.createElement('nav');
  nav.id = 'ochap-public-roles';
  nav.setAttribute('aria-label', 'お茶P新聞の表示切り替え');
  const choices = [
    ['forecast', '予想'],
    ...(window.OchaPFavoriteVenues ? [['favorites','お気に入り場']] : []),
    ['special', '特選レース'],
    ['consensus', '買い目一致'],
    ['results', '結果速報'],
    ['versus', '記者比較']
  ];
  const controls = {};
  for (const [key, text] of choices) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.view = key;
    btn.textContent = text;
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => {
      switchView(key);
      if(location.hash && ['http:','https:'].includes(location.protocol)){
        const url=new URL(location.href);
        url.hash='';
        history.replaceState(null,'',url.pathname+url.search);
      }
      window.scrollTo(0,0);
    });
    controls[key] = btn;
    nav.append(btn);
  }
  datebar.insertAdjacentElement('afterend', nav);
  const panels = document.createElement('div');
  panels.id = 'ochap-public-panels';
  panels.hidden = true;
  nav.insertAdjacentElement('afterend', panels);

  const originals = Array.from(body.children).filter(node =>
    node !== datebar && node !== nav && node !== panels &&
    !['SCRIPT', 'STYLE', 'LINK'].includes(node.tagName));

  const results = document.createElement('section');
  results.id = 'ochap-results-view';
  results.hidden = true;
  const versus = document.createElement('section');
  versus.id = 'ochap-versus-view';
  versus.hidden = true;
  const consensus = document.createElement('section');
  consensus.id = 'ochap-consensus-view';
  consensus.hidden = true;
  const special = document.createElement('section');
  special.id = 'ochap-special-view';
  special.hidden = true;
  const favorites=document.createElement('section');
  favorites.id='ochap-favorites-view';
  favorites.hidden=true;
  panels.append(results, versus, consensus, special, favorites);

  const h2 = (label) => {const x = document.createElement('h2');x.textContent = label;return x;};
  const p = (label, className = '') => {const x = document.createElement('p');x.textContent = label;if(className)x.className=className;return x;};
  const card = () => {const x = document.createElement('div');x.className='public-card';return x;};

  const legacy = document.querySelector('.export-switch a[href*="/results"]');
  const originalResultsUrl = legacy ? legacy.href : null;
  // Results are independently dated from the latest published forecast edition.
  // This permits today's official bulletin even if today's newspaper has not
  // yet been published. Archived non-default dates retain their own results.
  function resultsDate() {
    const parts = new Intl.DateTimeFormat('en-US', {timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const get = (type) => parts.find(p => p.type === type)?.value;
    const today = get('year')+'-'+get('month')+'-'+get('day');
    const requested = new URL(location.href).searchParams.get('date');
    const isValid = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x || '');
    const currentDefault = window.__OCHAP_ISSUE_INDEX__?.default_date;
    // An explicit historical date is always honored, even after midnight.
    // With no date specified, the freshest day's results can show before its paper edition exists.
    if (isValid(requested) && requested <= today) return requested;
    return (issueDate === currentDefault && today >= issueDate) ? today : issueDate;
  }
  let performance = null;

  async function fetchJson(url) {
    const r = await fetch(url, {cache: 'no-store'});
    if (!r.ok) return null;
    return r.json();
  }
  const issueFor = date => window.__OCHAP_ISSUE_INDEX__?.issues?.find(issue=>issue.date===date);
  const loadSpecial = (date,forecasts) => window.OchaPSpecial?.load(date,issueFor(date),forecasts);
  const loadForecasts = date => window.OchaPHitReporters?.load(date).catch(()=>null) || Promise.resolve(null);
  let newspaperSpecial;
  function loadNewspaperSpecial(){
    return newspaperSpecial ||= loadForecasts(issueDate).then(forecasts=>loadSpecial(issueDate,forecasts)).then(picks=>{
      if(picks)window.OchaPSpecial.tagForecastCards(picks);
      else newspaperSpecial=null;
      return picks;
    }).catch(()=>{newspaperSpecial=null;return null;});
  }
  loadNewspaperSpecial();
  let specialRendered = false;
  function showSpecial() {
    if(specialRendered)return;
    special.replaceChildren(h2('特選レース'),p('一致予想を確認しています。','public-note'));
    loadNewspaperSpecial().then(picks=>{
      if(special.hidden)return;
      window.OchaPSpecial?.mount(special,picks,jumpToForecast);
      specialRendered=!!picks;
    });
  }
  function jumpToForecast(id) {
    const target=document.getElementById(id);
    if(!target)return false;
    switchView('forecast');
    const url=new URL(location.href);
    url.hash=id;
    history.replaceState(null,'',url.pathname+url.search+url.hash);
    const venue=document.getElementById('venue'),race=document.getElementById('race'),query=document.getElementById('query');
    if(query)query.value='';
    if(venue&&target.dataset.venue)venue.value=target.dataset.venue;
    if(race&&target.dataset.race)race.value=target.dataset.race;
    (race||venue)?.dispatchEvent(new Event('input',{bubbles:true}));
    document.getElementById('cardsBtn')?.click();
    rememberRace(target);
    requestAnimationFrame(()=>target.scrollIntoView({block:'start'}));
    return true;
  }
  function externalResultsLink() {
    if (!originalResultsUrl) return null;
    try {
      const u = new URL(originalResultsUrl);
      u.searchParams.set('date', issueDate);
      if (!['https:'].includes(u.protocol)) return null;
      const a = document.createElement('a');
      a.className = 'public-action';
      a.href = u.toString();
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = '従来の結果速報ページを開く';
      return a;
    } catch (_) {return null;}
  }
  function makeTable(headers, rows) {
    const wrap = document.createElement('div'); wrap.className = 'public-table-wrap';
    const table = document.createElement('table');
    const thead = document.createElement('thead');const tr = document.createElement('tr');
    for (const h of headers) {const th=document.createElement('th');th.textContent=h;tr.append(th);}
    thead.append(tr);table.append(thead);
    const tbody = document.createElement('tbody');
    for (const r of rows) {
      const tr = document.createElement('tr');
      for (const value of r) {const td=document.createElement('td');if(value instanceof Node)td.append(value);else td.textContent=String(value ?? '—');tr.append(td);}
      tbody.append(tr);
    }
    table.append(tbody);wrap.append(table);return wrap;
  }
  let resultsFetchSerial = 0;
  function validBulletinRow(x) {
    if (!x || !Array.isArray(x.order) || x.order.length !== 3 ||
        new Set(x.order).size !== 3 ||
        !x.order.every(n => Number.isInteger(n) && n >= 1 && n <= 6) ||
        !Number.isInteger(x.trifecta_payout_yen) || x.trifecta_payout_yen < 100) return false;
    const isOfficialLegacy = x.official_confirmed === true;
    const isApi = x.official_confirmed === false && x.result_status === 'API_REPORTED';
    if (!isOfficialLegacy && !isApi) return false;
    const address = isOfficialLegacy ? x.official_result_source_ref : x.result_source_ref;
    try {
      const url = new URL(address);
      if (url.protocol !== 'https:') return false;
      return isOfficialLegacy
        ? url.hostname === 'www.boatrace.jp' && url.pathname === '/owpc/pc/race/raceresult'
        : url.hostname === 'boatraceopenapi.github.io' && /^\/api\/v1\/\d{4}\/\d{8}\.json$/.test(url.pathname);
    } catch (_) { return false; }
  }
  // Keep filters stable across the 90-second live refresh; reset on a date change.
  let resultsSelections = { date:null, session:'all', venue:'all', band:'all', type:'all' };
  function verifiedSession(x) {
    // Do not guess morning/day/night from venue alone; racing sessions can change.
    if (x.session_verified !== true) return 'unknown';
    const key = String(x.session || '').trim().toLowerCase();
    return ({morning:'morning',day:'day',night:'night',
      'モーニング':'morning','デイ':'day','ナイター':'night'})[key] || 'unknown';
  }
  async function showResults() {
    const date = resultsDate();
    const serial = ++resultsFetchSerial;
    if (resultsSelections.date !== date) {
      resultsSelections = {date,session:'all',venue:'all',band:'all',type:'all'};
    }
    if(results.dataset.liveResultsDate!==date)results.replaceChildren(h2('結果速報'),p('結果を読み込み中…','public-status'));
    results.setAttribute('aria-busy','true');
    const [data, forecasts] = await Promise.all([
      fetchJson('./data/public-results/' + date + '.json').catch(() => null),
      loadForecasts(date)
    ]);
    if (serial !== resultsFetchSerial || results.hidden) return;
    const entries = data && data.schema_version === '1.0' && data.date === date && Array.isArray(data.races)
      ? data.races.filter(validBulletinRow) : [];
    results.setAttribute('aria-busy','false');
    const hasPublishedTickets=forecasts&&Object.values(forecasts).some(x=>x.ocha);
    if(window.OchaPLiveResults?.mount&&hasPublishedTickets){
      const specials=date===issueDate?await loadNewspaperSpecial():null;
      if(serial!==resultsFetchSerial||results.hidden)return;
      window.OchaPLiveResults.mount(results,{date,rows:entries,forecasts,
        issue:issueFor(date),specials,
        updatedAt:data?.checked_at_jst,onRefresh:showResults});
      return;
    }
    const issue = window.__OCHAP_ISSUE_INDEX__?.issues?.find(x=>x.date===date);
    const forecastLoadFailed = !!issue?.forecast_sha256 && !hasPublishedTickets;
    const panel = card();
    if (entries.length) {
      const yen = amount => Number(amount).toLocaleString('ja-JP') + '円';
      const venues = [...new Set(entries.map(x => x.venue).filter(Boolean))];
      const total = entries.length;
      const firstBoatWins = entries.filter(x => x.order[0] === 1).length;
      const highest = entries.reduce((a,b) => !a || b.trifecta_payout_yen > a.trifecta_payout_yen ? b : a,null);
      const avg = Math.round(entries.reduce((sum,x) => sum + x.trifecta_payout_yen,0) / total);
      const manba = entries.filter(x => x.trifecta_payout_yen >= 10000).length;
      const over2000 = entries.filter(x => x.trifecta_payout_yen >= 2000).length;
      const methods = {};
      for (const r of entries) {
        const m = String(r.method || '').trim() || '不明';
        methods[m] = (methods[m] || 0) + 1;
      }
      const updated = new Date(data.checked_at_jst || '');
      const updatedLabel = Number.isNaN(updated.getTime()) ? '' : '｜更新 ' +
        new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(updated);
      panel.append(h2('全国結果速報｜当日ダイジェスト'));
      panel.append(p('取得 ' + total + 'R／' + venues.length + '場 ' + updatedLabel, 'public-note'));
      panel.append(p(entries.some(x => x.official_confirmed !== true)
        ? 'API速報の参考集計です。公式結果との照合・正式バックチェックではありません。'
        : '公式照合済みの結果を含みます。予想成績は下の別集計をご覧ください。','public-note'));
      const cards = document.createElement('div');
      cards.className = 'public-grid';
      const info = [
        ['①号艇1着率',(100*firstBoatWins/total).toFixed(1)+'%',firstBoatWins+'/'+total+'R（進入1コース勝率とは異なります）'],
        ['3連単平均払戻',yen(avg),'最高 '+yen(highest.trifecta_payout_yen)+'（'+highest.venue+' '+highest.race_no+'R）'],
        ['万舟',manba+'本','3連単10,000円以上'],
        ['2,000円以上',over2000+'R','取得 '+total+'R中']
      ];
      for (const [heading,value,detail] of info) {
        const c = card();
        c.append(p(heading,'public-note'));
        const num=document.createElement('span');num.className='public-number';num.textContent=value;
        c.append(num,p(detail,'public-note'));cards.append(c);
      }
      panel.append(cards);
      panel.append(p('決まり手：'+Object.entries(methods).sort((a,b)=>b[1]-a[1])
        .map(([name,n])=>name+' '+n+'R').join(' ／ '),'public-note'));
      const sessionLabel = {morning:'モーニング',day:'デイ',night:'ナイター',unknown:'未判定'};
      const unknownCount=entries.filter(x=>verifiedSession(x)==='unknown').length;
      if (unknownCount) panel.append(p('時間帯の原本未確認：'+unknownCount+'R。開催場名だけで時間帯を推測せず「未判定」としています。','public-note'));
      const venueOptions = {all:'全開催場', ...Object.fromEntries(venues.map(v=>[v,v]))};
      const controls = document.createElement('div');
      controls.className='public-controls';
      const note = p('','public-note');
      const host = document.createElement('div');
      const highHits = document.createElement('div');
      const venueCodes = ['桐生','戸田','江戸川','平和島','多摩川','浜名湖','蒲郡','常滑','津','三国','びわこ','住之江','尼崎','鳴門','丸亀','児島','宮島','徳山','下関','若松','芦屋','福岡','唐津','大村'];
      const attribution = x => {
        const code = Number(x.venue_code) || venueCodes.indexOf(x.venue)+1;
        return window.OchaPHitReporters?.match(x, forecasts?.['v'+code+'-r'+x.race_no]) || [];
      };
      function reporterCell(x, hitsOnly = false) {
        const cell = document.createElement('div');cell.className='public-hit-reporters';
        for (const item of attribution(x)) {
          if (hitsOnly && !item.groups.length) continue;
          const line = document.createElement('div');line.className='public-hit-reporter public-hit-'+item.reporter;
          const label = document.createElement('strong');label.textContent=item.label;
          const detail = document.createElement('small');
          detail.textContent=item.groups.length ? item.groups.join('・')+' 的中' : item.known ? '的中なし' : '未確認';
          if(item.groups.length)line.classList.add('is-hit');
          line.append(label,detail);cell.append(line);
        }
        if(!cell.childElementCount)cell.textContent='予想未確認';
        return cell;
      }
      function resultTable(rows, hitsOnly = false) {
        const table=makeTable(['場・R','出目・払戻','的中記者'],rows.map(x=>{
          const outcome=document.createElement('div');
          const order=document.createElement('strong');order.textContent=x.order.join('-');
          const payout=document.createElement('small');payout.textContent=yen(x.trifecta_payout_yen);
          const method=document.createElement('small');method.textContent=x.method||'—';
          outcome.append(order,payout,method);
          const race=document.createElement('div');race.textContent=x.venue+' '+x.race_no+'R';
          const session=document.createElement('small');session.textContent=sessionLabel[verifiedSession(x)]||'未判定';
          race.append(session);
          return [race,outcome,reporterCell(x,hitsOnly)];
        }));
        table.classList.add('public-hit-table');return table;
      }
      function renderFiltered() {
        const f = resultsSelections;
        const shown = entries.filter(x=>{
          if(f.session!=='all'&&verifiedSession(x)!==f.session) return false;
          if(f.venue!=='all'&&x.venue!==f.venue) return false;
          const rn = Number(x.race_no);
          if(f.band==='early' && !(rn>=1&&rn<=4)) return false;
          if(f.band==='mid' && !(rn>=5&&rn<=8)) return false;
          if(f.band==='late' && !(rn>=9&&rn<=12)) return false;
          if(f.type==='first' && x.order[0]!==1) return false;
          if(f.type==='other' && x.order[0]===1) return false;
          if(f.type==='over2000' && x.trifecta_payout_yen<2000) return false;
          if(f.type==='manba' && x.trifecta_payout_yen<10000) return false;
          return true;
        });
        note.textContent = '表示 '+shown.length+'／'+total+'R';
        const paying=shown.filter(x=>x.trifecta_payout_yen>=2000 && attribution(x).some(a=>a.groups.length))
          .sort((a,b)=>b.trifecta_payout_yen-a.trifecta_payout_yen);
        const title=document.createElement('h3');title.textContent='2,000円以上の的中速報';
        highHits.replaceChildren(title,paying.length ? resultTable(paying,true) : p('該当する的中はまだありません。','public-note'));
        if (!shown.length) {
          host.replaceChildren(p('この条件の速報結果はありません。','public-status'));
          return;
        }
        const heading=document.createElement('h3');heading.textContent='全国レース結果・的中記者';
        host.replaceChildren(heading,resultTable(shown));
      }
      controls.append(
        makeSelect({all:'全時間帯',morning:'モーニング',day:'デイ',night:'ナイター',unknown:'時間帯未判定'},resultsSelections.session,v=>{resultsSelections.session=v;renderFiltered()},'時間帯'),
        makeSelect(venueOptions,venues.includes(resultsSelections.venue)?resultsSelections.venue:'all',v=>{resultsSelections.venue=v;renderFiltered()},'開催場'),
        makeSelect({all:'全レース帯',early:'1〜4R',mid:'5〜8R',late:'9〜12R'},resultsSelections.band,v=>{resultsSelections.band=v;renderFiltered()},'レース帯'),
        makeSelect({all:'全決着・配当',first:'①号艇1着',other:'非①号艇1着',over2000:'2,000円以上',manba:'万舟'},resultsSelections.type,v=>{resultsSelections.type=v;renderFiltered()},'決着・配当')
      );
      panel.append(controls,note,highHits,host);
      renderFiltered();
    } else {
      panel.append(p(date==='2026-10-30'
        ? 'この日の全レース結果・的中一覧は上のダイジェストをご覧ください。'
        : 'まだ結果は届いていません。レース終了後に順次更新します。','public-status'));
    }
    const scorecard=document.createElement('div');
    scorecard.className='ochap-scorecard-mount';
    results.replaceChildren(h2('結果速報'),p('対象日：'+date.replaceAll('-','/'),'public-note'),scorecard,panel);
    if (forecastLoadFailed) {
      scorecard.append(p('予想データを読み込めませんでした。ページを再読み込みしてください。','public-status'));
    } else if(window.OchaPScorecard?.mount)window.OchaPScorecard.mount(scorecard,date);
  }
  // Check on returning to the tab and while the bulletin is open.
  setInterval(() => {
    if (!results.hidden && document.visibilityState === 'visible') showResults();
  }, 90000);

  const periods = {yesterday:1,week:7,month:30,year:365};
  const periodNames = {yesterday:'前日',week:'週間（過去7日）',month:'月間（過去30日）',year:'年間（過去365日）'};
  const conditions = {
    all:'全レース',escape:'①号艇1着',upset:'非①号艇1着',
    'course:1':'1コースからの1着','course:2':'2コースからの1着',
    'course:3':'3コースからの1着','course:4':'4コースからの1着',
    'course:5':'5コースからの1着','course:6':'6コースからの1着',
    sashi:'差し決着',makuri:'まくり決着',makurizashi:'まくり差し決着',nuki:'抜き決着',megumare:'恵まれ決着',sg:'SG',g1:'G1',g2:'G2',g3:'G3',general:'一般戦',morning:'モーニング',day:'デイ',night:'ナイター',agree:'両者◎一致',disagree:'両者◎対立',bothEscape:'両者とも①頭',bothUpset:'両者とも非①頭',...Object.fromEntries([1,2,3,4,5,6].map(n=>['boat:'+n,n+'号艇1着']))
  };
  const metrics = {
    head:'◎1着的中',headPlace2:'◎2着以内',headPlace3:'◎3着以内',
    winTop2:'勝艇を◎○で捕捉',winTop3:'勝艇を◎○▲で捕捉',
    second:'○2着的中',third:'▲3着的中',
    two:'◎→○ 2連単一致',exact3:'◎○▲ 3連単一致',
    trio3:'◎○▲ 3連複一致',main:'本線3連単的中',
    reverse:'逆張り的中',navi:'舟券ナビ的中',any:'3区分いずれか的中',
    method:'◎＋決まり手一致',methodOnly:'決まり手一致',
    escapeCall:'①頭／非①頭の判定一致',A:'A評価（展開完全一致）'
  };
  const metricGroups = {
    '着順・印':['head','headPlace2','headPlace3','winTop2','winTop3','second','third','two','exact3','trio3'],
    '舟券':['main','reverse','navi','any'],
    '展開・決まり手':['method','methodOnly','escapeCall','A']
  };
  const allVenues=['桐生','戸田','江戸川','平和島','多摩川','浜名湖','蒲郡','常滑','津','三国','びわこ','住之江','尼崎','鳴門','丸亀','児島','宮島','徳山','下関','若松','芦屋','福岡','唐津','大村'];
  let chosenPeriod='week',chosenCondition='all',chosenMetric='head';
  function jstYesterday() {
    const parts = new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const v = Object.fromEntries(parts.map(x=>[x.type,x.value]));
    const jst = `${v.year}-${v.month}-${v.day}`;
    const day = new Date(`${jst}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate()-1);
    return day;
  }
  function rangeStart(earliest, n) {const d=new Date(earliest);d.setUTCDate(d.getUTCDate()-n+1);return d;}
  function dateISO(d){return d.toISOString().slice(0,10);}
  function eligible(r) {
    if(!r || r.mode!=='M0' || r.official_confirmed!==true || r.paired_verified!==true || !r.official_result_source_ref ||
      !r.shared_input_sha256 || !Array.isArray(r.actual_order) || r.actual_order.length!==3 ||
      !r.reporters || !r.reporters.ocha || !r.reporters.gemi || !r.closing_at) return false;
    const cutoff=Date.parse(r.closing_at);if(!Number.isFinite(cutoff))return false;
    for(const k of ['ocha','gemi']){
      const f=r.reporters[k];
      if(f.input_sha256!==r.shared_input_sha256 || !f.forecast_source_ref || !f.freeze_at ||
        !Number.isFinite(Date.parse(f.freeze_at)) || Date.parse(f.freeze_at)>=cutoff ||
        f.retrospective===true || f.published_before_cutoff!==true) return false;
    }
    return true;
  }
  // Actual course (1C..6C) is not interchangeable with the winning boat number.
  // actual_entry_order is the official list of boat numbers by course, 1C first.
  // Exclude any missing/partial/unverified entry from course-specific statistics.
  function actualWinningCourse(r) {
    if (r.official_entry_verified !== true || !r.official_entry_source_ref) return null;
    const order = r.actual_entry_order;
    if (!Array.isArray(order) || order.length !== 6 ||
        new Set(order.map(String)).size !== 6 ||
        !order.every(boat => /^[1-6]$/.test(String(boat)))) return null;
    const winner = String(r.actual_order?.[0] ?? '');
    const idx = order.map(String).indexOf(winner);
    return idx < 0 ? null : idx + 1;
  }
  function conditionMatches(r,condition) {
    if(condition==='all')return true;
    if(condition.startsWith('course:'))return actualWinningCourse(r)===Number(condition.slice(7));
    if(condition.startsWith('venue:'))return r.venue===condition.slice('venue:'.length);
    if(condition.startsWith('boat:'))return String(r.actual_order[0])===condition.slice(5);
    if(condition==='agree')return getPick(r.reporters.ocha,'main')!==null && getPick(r.reporters.ocha,'main')===getPick(r.reporters.gemi,'main');
    if(condition==='disagree')return getPick(r.reporters.ocha,'main')!==null && getPick(r.reporters.gemi,'main')!==null && getPick(r.reporters.ocha,'main')!==getPick(r.reporters.gemi,'main');
    if(condition==='bothEscape')return ['ocha','gemi'].every(k=>getPick(r.reporters[k],'main')==='1');
    if(condition==='bothUpset')return ['ocha','gemi'].every(k=>getPick(r.reporters[k],'main')!==null && getPick(r.reporters[k],'main')!=='1');
    if(condition==='escape')return String(r.actual_order[0])==='1';
    if(condition==='upset')return String(r.actual_order[0])!=='1';
    if(['sashi','makuri','makurizashi','nuki','megumare'].includes(condition))return ({sashi:'差し',makuri:'まくり',makurizashi:'まくり差し',nuki:'抜き',megumare:'恵まれ'})[condition]===r.actual_method;
    if(['sg','g1','g2','g3','general'].includes(condition)){const g=String(r.grade||'').trim().toLowerCase();return condition==='general'?['一般','一般戦','general','ippan'].includes(g):g===condition;}
    return r.session===condition;
  }
  function getPick(f,which){
    const v = which==='main'?(f.main_pick ?? f.marks?.main):which==='second'?(f.second_pick ?? f.marks?.second):(f.third_pick ?? f.marks?.third);
    return /^[1-6]$/.test(String(v??''))?String(v):null;
  }
  function getBets(f,which) {
    const value=f[which+'_bets'] ?? f.bets?.[which];
    return Array.isArray(value)?value:null;
  }
  function canScore(r,metric){
    return ['ocha','gemi'].every(key=>{
      const f=r.reporters[key],a=getPick(f,'main'),b=getPick(f,'second'),c=getPick(f,'third');
      if(['head','headPlace2','headPlace3','escapeCall'].includes(metric))return !!a;
      if(['winTop2','second','two'].includes(metric))return !!a&&!!b;
      if(['winTop3','third','exact3','trio3'].includes(metric))return !!a&&!!b&&!!c;
      if(['main','reverse','navi'].includes(metric))return getBets(f,metric)!==null && (metric==='main'||getBets(f,metric).length>0);
      if(metric==='any')return ['main','reverse','navi'].every(k=>getBets(f,k)!==null);
      if(metric==='methodOnly')return Boolean(f.predicted_method && r.actual_method);
      if(metric==='method')return Boolean(a&&f.predicted_method&&r.actual_method);
      if(metric==='A')return f.scenario_review_verified===true && Boolean(f.scenario_evidence_ref) && ['A','B','C','D'].includes(f.scenario_grade);
      return false;
    });
  }
  function hit(r,key,metric){
    const f=r.reporters[key],o=r.actual_order.map(String),a=getPick(f,'main'),b=getPick(f,'second'),c=getPick(f,'third');
    if(metric==='head')return a===o[0];
    if(metric==='headPlace2')return o.slice(0,2).includes(a);
    if(metric==='headPlace3')return o.includes(a);
    if(metric==='winTop2')return [a,b].includes(o[0]);
    if(metric==='winTop3')return [a,b,c].includes(o[0]);
    if(metric==='second')return b===o[1];
    if(metric==='third')return c===o[2];
    if(metric==='two')return a===o[0]&&b===o[1];
    if(metric==='exact3')return a===o[0]&&b===o[1]&&c===o[2];
    if(metric==='trio3')return new Set([a,b,c]).size===3 && [a,b,c].every(x=>o.includes(x));
    if(['main','reverse','navi'].includes(metric))return getBets(f,metric)?.includes(o.join('-'))??false;
    if(metric==='any')return ['main','reverse','navi'].some(k=>getBets(f,k)?.includes(o.join('-')));
    if(metric==='methodOnly')return f.predicted_method===r.actual_method;
    if(metric==='method')return a===o[0]&&f.predicted_method===r.actual_method;
    if(metric==='escapeCall')return (a==='1')===(o[0]==='1');
    if(metric==='A')return f.scenario_grade==='A'&&f.scenario_review_verified===true;
    return false;
  }
  function exactP(a,b) { // paired two-sided McNemar, exact binomial for moderate n
    const n=a+b,m=Math.min(a,b);if(n===0)return 1;
    if(n>1000){const z=(Math.abs(a-b)-1)/Math.sqrt(n);return 2*(1/(1+Math.exp(1.702*Math.max(0,z))))}
    let term=Math.pow(.5,n),sum=term;
    for(let i=1;i<=m;i++){term*=((n-i+1)/i);sum+=term;}
    return Math.min(1,2*sum);
  }
  function statusFor(records,metric){
    const n=records.length;if(!n)return {label:'比較対象なし',lead:null};
    let a=0,b=0,onlyA=0,onlyB=0;
    for(const r of records){const x=hit(r,'ocha',metric),y=hit(r,'gemi',metric);if(x)a++;if(y)b++;if(x&&!y)onlyA++;if(y&&!x)onlyB++;}
    const d=(a-b)/n*100;
    const strong=n>=100 && Math.abs(d)>=5 && exactP(onlyA,onlyB)<.05;
    const lead=strong?(d>0?'ocha':'gemi'):null;
    return {n,a,b,d,lead,label:lead ? `${lead==='ocha'?'お茶P':'Gemi兄'}が優勢` : n<30?'標本不足': '明確な優劣は未確定'};
  }
  function conditionOptions(){
    const opts={...conditions};
    const places=[...new Set([...allVenues,...(performance?.records||[]).map(r=>r.venue).filter(Boolean)])].sort((a,b)=>String(a).localeCompare(String(b),'ja'));
    for(const name of places)opts['venue:'+name]='会場：'+name;
    return opts;
  }
  function makeSelect(options,value,callback,label){
    const s=document.createElement('select');s.setAttribute('aria-label',label);
    for(const [key,text] of Object.entries(options)){const o=document.createElement('option');o.value=key;o.textContent=text;s.append(o);}
    s.value=value;s.addEventListener('change',()=>callback(s.value));return s;
  }
  function renderComparison(){
    versus.replaceChildren(h2('お茶P記者 vs Gemi兄記者'),p('同一M0入力・同一レース・締切前凍結の両記者予想だけを比較。事後検証は対象外。','public-note'));
    if(comparison?.host)versus.prepend(comparison.host);
    const control=document.createElement('div');control.className='public-controls';
    control.append(
      makeSelect(periodNames,chosenPeriod,v=>{chosenPeriod=v;renderComparison()},'集計期間'),
      makeSelect(conditionOptions(),chosenCondition,v=>{chosenCondition=v;renderComparison()},'得意条件'),
      makeSelect(metrics,chosenMetric,v=>{chosenMetric=v;renderComparison()},'評価指標')
    );versus.append(control);
    const yesterday=jstYesterday(),start=dateISO(rangeStart(yesterday,periods[chosenPeriod])),end=dateISO(yesterday);
    const baseEntries=(performance?.records||[]).filter(r=>
      eligible(r) && r.date>=start && r.date<=end && conditionMatches(r,chosenCondition));
    const entries=baseEntries.filter(r=>canScore(r,chosenMetric));
    const score=statusFor(entries,chosenMetric);
    const panel=card();
    panel.append(p(`${start} ～ ${end} ｜ 比較可能なレース：${entries.length}R`, 'public-note'));
    if(!entries.length){panel.append(p('この期間・条件では、検証済みの両記者比較データがありません。','public-status'));}
    else{
      const grid=document.createElement('div');grid.className='public-grid';
      for(const [key,name,count] of [['ocha','お茶P記者',score.a],['gemi','Gemi兄記者',score.b]]){
        const c=card();c.append(p(name));const num=document.createElement('span');num.className='public-number';num.textContent=`${(100*count/score.n).toFixed(1)}%`;c.append(num,p(`${count}/${score.n}R`,'public-note'));grid.append(c);
      }
      panel.append(grid);
      panel.append(p(`${score.label}。条件別の「強い」判定は、共通対象100R以上・差5ポイント以上・対応のある比較検定で有意な場合のみ表示します。`,'public-note'));
    }
    versus.append(panel);


    const rate=(v,n)=>n?`${(100*v/n).toFixed(1)}%（${v}/${n}R）`:'—';
    const stats=(races,metric)=>{
      const sample=races.filter(r=>canScore(r,metric));
      return {n:sample.length,a:sample.filter(r=>hit(r,'ocha',metric)).length,b:sample.filter(r=>hit(r,'gemi',metric)).length};
    };
    const statLine=(name,races,metric)=>{
      const st=stats(races,metric),delta=st.n?(100*(st.a-st.b)/st.n):null;
      return [name,st.n+'R',rate(st.a,st.n),rate(st.b,st.n),
        delta===null?'—':(delta>0?'+':'')+delta.toFixed(1)+'pt'];
    };
    const tableHead=['比較項目','共通対象','おちゃっぴー','Gemi兄','差'];
    const board=card();board.append(h2('全18項目・比較スコアボード'));
    board.append(p('各指標の集計対象は両記者の予想・公式結果を照合できる共通レースのみ。「—」は未集計で、0%ではありません。','public-note'));
    for(const [group,names] of Object.entries(metricGroups)){
      const h=document.createElement('h3');h.textContent=group;board.append(h);
      board.append(makeTable(tableHead,names.map(metric=>statLine(metrics[metric],baseEntries,metric))));
    }
    versus.append(board);
    if(baseEntries.length){
      const breakdown=card();breakdown.append(h2('記者対決：どちらが当てた？'));
      const both=entries.filter(r=>hit(r,'ocha',chosenMetric)&&hit(r,'gemi',chosenMetric)).length;
      const onlyO=entries.filter(r=>hit(r,'ocha',chosenMetric)&&!hit(r,'gemi',chosenMetric)).length;
      const onlyG=entries.filter(r=>!hit(r,'ocha',chosenMetric)&&hit(r,'gemi',chosenMetric)).length;
      breakdown.append(makeTable(['両者的中','お茶Pのみ','Gemi兄のみ','両者不的中'],
        [[both+'R',onlyO+'R',onlyG+'R',(entries.length-both-onlyO-onlyG)+'R']]));
      const conflicts=baseEntries.filter(r=>getPick(r.reporters.ocha,'main') && getPick(r.reporters.gemi,'main') && getPick(r.reporters.ocha,'main')!==getPick(r.reporters.gemi,'main'));
      breakdown.append(h2('◎本命が割れたレース'),makeTable(tableHead,[statLine('本命対立',conflicts,chosenMetric)]));
      versus.append(breakdown);
      const daterows=[...new Set(baseEntries.map(r=>r.date))].sort().reverse().slice(0,31);
      const dateCard=card();dateCard.append(h2('日別推移'),makeTable(tableHead,daterows.map(day=>statLine(day,baseEntries.filter(r=>r.date===day),chosenMetric))));
      versus.append(dateCard);
    }
    const conditionCard=card();conditionCard.append(h2('どの条件に強い？'));
    conditionCard.append(p('選択した評価指標で、期間・条件を統一して比較。条件が重なるレースは各区分に計上されます。','public-note'));
    const allPeriod=(performance?.records||[]).filter(r=>eligible(r)&&r.date>=start&&r.date<=end);
    const filterGroups={
      '決着傾向':['escape','upset','sashi','makuri','makurizashi','nuki','megumare'],
      '両記者の本命判断':['agree','disagree','bothEscape','bothUpset'],
      '勝艇の号艇':['boat:1','boat:2','boat:3','boat:4','boat:5','boat:6'],
      '実進入コース':['course:1','course:2','course:3','course:4','course:5','course:6'],
      '競走グレード':['sg','g1','g2','g3','general'],
      '時間帯':['morning','day','night']
    };
    for(const [group,keys] of Object.entries(filterGroups)){
      const detail=document.createElement('details');detail.className='public-drilldown';detail.open=group==='決着傾向';
      const summary=document.createElement('summary');summary.textContent=group;detail.append(summary);
      detail.append(makeTable(tableHead,keys.map(key=>statLine(conditions[key],allPeriod.filter(r=>conditionMatches(r,key)),chosenMetric))));
      conditionCard.append(detail);
    }
    const venueDetail=document.createElement('details');venueDetail.className='public-drilldown';
    const venueSummary=document.createElement('summary');venueSummary.textContent='全国24場別の比較を開く';
    venueDetail.append(venueSummary,makeTable(tableHead,allVenues.map(v=>statLine(v,allPeriod.filter(r=>r.venue===v),chosenMetric))));
    conditionCard.append(venueDetail);versus.append(conditionCard);

    // Same verified, paired M0 denominator for both reporters in each winning course.
    // Do not use the selected metric's optional data filter for these head-hit rates.
    const courseCard=card();
    courseCard.append(h2('1〜6コース別・◎1着的中率'));
    const courseRows=[];
    const courseIndexes=chosenCondition.startsWith('course:')
      ? [Number(chosenCondition.slice(7))] : [1,2,3,4,5,6];
    let officialCourseCount=0;
    for (const k of courseIndexes) {
      const races=baseEntries.filter(r=>actualWinningCourse(r)===k);
      const n=races.length;
      officialCourseCount+=n;
      const hitCounts=['ocha','gemi'].map(author=>
        races.filter(r=>String(r.reporters[author].main_pick)===String(r.actual_order[0])).length);
      const cell=(hits)=> n ? `${(100*hits/n).toFixed(1)}%（${hits}/${n}R）` : '—（0R）';
      courseRows.push([`${k}コース`,`${n}R`,cell(hitCounts[0]),cell(hitCounts[1])]);
    }
    courseCard.append(p('実際にそのコースから勝ったレースを分母に、予想◎が勝艇と一致した割合。艇番ではなく公式確認済みの実進入で判定します。','public-note'));
    courseCard.append(makeTable(['1着の実コース','対象数','お茶P記者 ◎的中','Gemi兄記者 ◎的中'],courseRows));
    if (!officialCourseCount) courseCard.append(p(
      '対象期間に公式実進入まで照合できた共通レースはありません。実進入が未取得のレースは0％扱いにせず、集計から除外します。','public-status'));
    else courseCard.append(p(
      `実進入確認済み：${officialCourseCount}R。0Rのコースは未集計であり、的中率0%を意味しません。`,'public-note'));
    versus.append(courseCard);

    const judged=entries.filter(r=>['ocha','gemi'].every(k=>r.reporters[k].scenario_review_verified===true && r.reporters[k].scenario_evidence_ref && ['A','B','C','D'].includes(r.reporters[k].scenario_grade)));
    const story=card();story.append(h2('展開評価 A〜D の内訳'));
    if(!judged.length)story.append(p('両記者の展開を検証できたレースは、まだありません。','public-status'));
    else {
      const rows=['A','B','C','D'].map(g=>[g, ...['ocha','gemi'].map(k=>{
        const n=judged.filter(r=>r.reporters[k].scenario_grade===g).length;
        return `${n}/${judged.length}R（${(100*n/judged.length).toFixed(1)}%）`;
      })]);
      story.append(p(`展開評価の共通分母：${judged.length}R`, 'public-note'));
      story.append(makeTable(['評価','お茶P記者','Gemi兄記者'],rows));
    }
    versus.append(story);
    const definitions=card();
    definitions.append(h2('昨晩の新しい観点：展開の再現性'));
    definitions.append(makeTable(['評価','基準'],[
      ['A 完全一致','的中＋展開・決まり手が一致（根拠を検証）'],
      ['B 結果オーライ','的中したが展開の想定が違う'],
      ['C 展開惜敗','展開は近いが着順・買い目は不的中'],
      ['D 予想不成立','想定した攻め筋・展開が成立しない'],
      ['未判定','映像・展開資料等が不足している']
    ]));
    definitions.append(p('着順だけからA〜Dを決めません。記者の得意不得意は公開可能な検証済み集計だけで示します。','public-note'));
    versus.append(definitions);
  }
  let comparison;
  async function refreshComparison(state){
    if(state.archived||state.loading)return;
    state.loading=true;
    const date=state.date;
    try {
      const [data,forecasts]=await Promise.all([
        fetchJson('./data/public-results/'+date+'.json'),
        window.OchaPHitReporters?.load(date)
      ]);
      if(comparison!==state||versus.hidden)return;
      const bulletin=window.OchaPConsensus?.readBulletin?.(data,date);
      if(!bulletin){
        if(!state.signature)state.host.replaceChildren(p('この日の照合済み速報はまだありません。','public-status'));
        return;
      }
      const issue=window.__OCHAP_ISSUE_INDEX__?.issues?.find(x=>x.date===date);
      const rows=window.OchaPScorecard.liveRecords(bulletin,forecasts,issue,date);
      if(bulletin.checkedAt<(state.checkedAt??-Infinity)||(state.count&&!rows.length))return;
      const signature=JSON.stringify([bulletin.checkedAt,rows]);
      if(signature===state.signature)return;
      window.OchaPScorecard.renderLive(state.host,date,rows,bulletin.checkedAt);
      Object.assign(state,{signature,checkedAt:bulletin.checkedAt,count:rows.length});
    } catch (_) {
      if(comparison===state&&!state.signature&&!versus.hidden)state.host.replaceChildren(p('速報を取得できませんでした。次の更新で再試行します。','public-status'));
    } finally {
      state.loading=false;
    }
  }
  async function showComparison(){
    // Compare the selected edition, even if the independent results tab has rolled over.
    if(comparison){await refreshComparison(comparison);return;}
    const host=document.createElement('div');
    host.className='ochap-scorecard-mount';
    const state={date:issueDate,host,loading:true};
    comparison=state;
    versus.replaceChildren(h2('記者別成績・比較'),host);
    const [data,archived]=await Promise.all([
      fetchJson('./data/public-performance.json').catch(()=>null),
      window.OchaPScorecard?.mount(host,issueDate,{deferEmpty:true})
    ]);
    performance=data?.schema_version==='1.0'&&Array.isArray(data.records)?data:{records:[]};
    state.archived=archived;state.loading=false;
    if(performance.records.length)renderComparison();
    if(!archived&&!versus.hidden)await refreshComparison(state);
  }
  setInterval(()=>{
    if(comparison?.date===resultsDate()&&!versus.hidden&&document.visibilityState==='visible')refreshComparison(comparison);
  },90000);
  function switchView(which){
    for(const [key,button] of Object.entries(controls))button.setAttribute('aria-pressed',String(key===which));
    for(const node of originals)node.classList.toggle('ochap-public-original-hidden',which!=='forecast');
    panels.hidden=which==='forecast';results.hidden=which!=='results';versus.hidden=which!=='versus';consensus.hidden=which!=='consensus';special.hidden=which!=='special';
    if(which==='consensus')window.OchaPConsensus?.mount(consensus,issueDate);
    if(which==='special')showSpecial();
    favorites.hidden=which!=='favorites';
    if(which==='favorites')window.OchaPFavoriteVenues?.mount(favorites,{date:issueDate,jumpToForecast});
    if(which==='results')showResults();if(which==='versus')showComparison();
    const current=new URL(location.href);if(which==='forecast')current.searchParams.delete('view');else current.searchParams.set('view',which);
    if(location.protocol==='http:' || location.protocol==='https:') history.replaceState(null,'',current.pathname+current.search+current.hash);
    updateClosingSoon();
    showResume();
  }

  // Today's frozen race headings already contain official closing timestamps.
  // Reader-only list: no extra requests, new schedules or forecast writes.
  const closingSoonWindow=15*60*1000;
  const closingSoonLimit=5;
  const closingToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'})
    .formatToParts(new Date()).reduce((out,part)=>(out[part.type]=part.value,out),{});
  let closingSoon=null,closingPicks=null,closingSignature='';
  function upcomingRaces(now=Date.now()){
    const rows=[],seen=new Set();
    for(const article of document.querySelectorAll('article[id^="v"][data-deadline]')){
      const id=article.id,raw=article.dataset.deadline;
      if(!/^v(?:[1-9]|1[0-9]|2[0-4])-r(?:[1-9]|1[0-2])$/.test(id)||seen.has(id)||
        !/(?:Z|[+-]\d{2}:\d{2})$/.test(raw||''))continue;
      const deadline=Date.parse(raw);
      if(!Number.isFinite(deadline)||deadline<=now||deadline-now>closingSoonWindow||
        new Date(deadline+9*3600000).toISOString().slice(0,10)!==issueDate)continue;
      const title=article.querySelector(':scope > .race-head h2')?.textContent.match(/^(.+?)\s+(\d{1,2})R\b/);
      if(!title||Number(title[2])!==Number(id.split('-r')[1]))continue;
      seen.add(id);
      const pick=closingPicks?.get(id);
      const tags=[];
      if(pick?.special_teppan?.length)tags.push('スーパー鉄板');
      if(pick?.special_iron?.length)tags.push('鉄板');
      if(pick?.special_myoumi?.length)tags.push('特選');
      rows.push({id,title:title[1]+' '+title[2]+'R',deadline,minutes:Math.ceil((deadline-now)/60000),tags});
    }
    return rows.sort((a,b)=>a.deadline-b.deadline||a.id.localeCompare(b.id,undefined,{numeric:true}));
  }
  function updateClosingSoon(){
    if(!closingSoon)return;
    const d=closingToday(),today=d.year+'-'+d.month+'-'+d.day;
    const forecastActive=controls.forecast.getAttribute('aria-pressed')==='true';
    closingSoon.hidden=today!==issueDate||!forecastActive;
    if(closingSoon.hidden)return;
    const rows=upcomingRaces();
    // Do not leave an empty box when no race closes within 15 minutes.
    closingSoon.hidden=rows.length===0;
    if(closingSoon.hidden)return;
    const signature=JSON.stringify(rows.map(r=>[r.id,r.minutes,r.tags]));
    if(signature===closingSignature)return;
    closingSignature=signature;
    const wasOpen=closingSoon.querySelector('details')?.open===true;
    const heading=document.createElement('h2');
    heading.textContent='まもなく締切';
    heading.style.cssText='font:700 14px/1.4 system-ui,sans-serif;margin:0 0 3px;color:#193e69';
    const caption=document.createElement('span');
    caption.textContent='　15分以内・'+rows.length+'R';
    caption.style.cssText='font:500 11px/1.4 system-ui,sans-serif;color:#526477';
    heading.append(caption);
    const list=document.createElement('div');
    list.style.cssText='display:grid;gap:2px;min-width:0';
    for(const row of rows.slice(0,closingSoonLimit)){
      const btn=document.createElement('button');
      btn.type='button';btn.dataset.raceId=row.id;
      btn.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;min-width:0;width:100%;text-align:left;font:600 13px/1.4 system-ui,sans-serif;padding:5px 3px;border:0;border-top:1px solid #dce4ee;background:transparent;color:#193e69;cursor:pointer';
      const left=document.createElement('span');
      left.textContent='あと'+row.minutes+'分';
      left.style.cssText='flex:0 0 70px;font-weight:700;color:'+(row.minutes<=3?'#a52323':'#526477');
      const name=document.createElement('strong');name.textContent=row.title;
      const time=document.createElement('span');
      time.textContent=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(row.deadline);
      time.style.cssText='color:#526477;font-size:11px;font-weight:500';
      btn.append(left,name,time);
      if(row.tags.length){
        const tag=document.createElement('span');tag.textContent=row.tags.join('・');
        tag.style.cssText='font-size:11px;color:#17613e;overflow-wrap:anywhere';
        btn.append(tag);
      }
      const arrow=document.createElement('span');arrow.textContent='›';arrow.style.marginLeft='auto';btn.append(arrow);
      btn.addEventListener('click',()=>{
        if(row.deadline<=Date.now()){updateClosingSoon();return;}
        const filter=document.querySelector('#ochap-settle-controls select[aria-label="結果で絞り込み"]');
        if(filter&&filter.value!=='all'&&filter.value!=='open'){
          filter.value='all';filter.dispatchEvent(new Event('change',{bubbles:true}));
        }
        jumpToForecast(row.id);
      });
      list.append(btn);
    }
    if(rows.length>closingSoonLimit){
      const more=document.createElement('details');more.open=wasOpen;
      const summary=document.createElement('summary');
      summary.textContent='ほか '+(rows.length-closingSoonLimit)+'R';
      more.append(summary);
      // All rows remain accessible using the same selection and navigation.
      const extra=document.createElement('div');
      for(const row of rows.slice(closingSoonLimit)){
        const b=document.createElement('button');
        b.type='button';b.dataset.raceId=row.id;
        b.textContent='あと'+row.minutes+'分　'+row.title+(row.tags.length?'　'+row.tags.join('・'):'');
        b.style.cssText='display:block;width:100%;text-align:left;padding:5px;border:0;background:transparent;color:#193e69;font-size:12px';
        b.addEventListener('click',()=>{
          if(row.deadline<=Date.now()){updateClosingSoon();return;}
          const filter=document.querySelector('#ochap-settle-controls select[aria-label="結果で絞り込み"]');
          if(filter&&filter.value!=='all'&&filter.value!=='open'){
            filter.value='all';filter.dispatchEvent(new Event('change',{bubbles:true}));
          }
          jumpToForecast(row.id);
        });
        extra.append(b);
      }
      more.append(extra);list.append(more);
    }
    closingSoon.replaceChildren(heading,list);
  }
  function mountClosingSoon(){
    const d=closingToday();
    if(d.year+'-'+d.month+'-'+d.day!==issueDate)return;
    closingSoon=document.createElement('section');
    closingSoon.id='ochap-closing-soon';
    closingSoon.setAttribute('aria-label','まもなく締切');
    closingSoon.style.cssText='margin:7px auto;padding:7px 10px;box-sizing:border-box;max-width:680px;width:calc(100% - 18px);border:1px solid #bdcce0;border-radius:7px;background:#f4f7fb;color:#193e69';
    closingSoon.hidden=true;
    nav.insertAdjacentElement('afterend',closingSoon);
    setInterval(()=>{if(!document.hidden)updateClosingSoon();},15000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateClosingSoon();});
    loadNewspaperSpecial().then(picks=>{closingPicks=picks;updateClosingSoon();});
  }


  // Copy public editorial text without changing the active reporter, folds, or frozen HTML.
  let richCopyPromise;
  const copyText=node=>String(node?.textContent||'').replace(/\s+/g,' ').trim();
  const editorialText=root=>{
    const blocks=new Set(['P','DIV','SECTION','DETAILS','SUMMARY','H2','H3','H4','H5','LI','UL','OL','TR','TABLE','TBODY','THEAD']);
    function visit(node){
      if(node.nodeType===3)return node.textContent.replace(/\s+/g,' ');
      if(node.nodeType!==1||node.matches('script,style,svg,figure,img,button,input,select,textarea,.compact-docket,.ochap-settle-bulletin,.ochap-header-result,.ochap-gemi-status,[data-rich-key$=":sources"]'))return '';
      if(node.tagName==='BR')return '\n';
      if(node.tagName==='TD'||node.tagName==='TH')return copyText(node)+'\t';
      if(node.classList.contains('ticket')||node.classList.contains('combo')){
        const clone=node.cloneNode(true);
        const rank=copyText(clone.querySelector('small:not(.ticket-reason),.ticket-rank'));
        const reason=copyText(clone.querySelector('.ticket-reason'));
        clone.querySelectorAll('small,.ticket-rank,.ticket-reason').forEach(n=>n.remove());
        const ticket=node.dataset.ticket||copyText(clone);
        return '\n'+[rank,ticket,reason].filter(Boolean).join(' ')+'\n';
      }
      const body=[...node.childNodes].map(visit).join('');
      return blocks.has(node.tagName)?'\n'+body+'\n':body;
    }
    return visit(root).split('\n').map(line=>line.replace(/[ \t]+$/,'').replace(/^ +/,'')).filter(Boolean).join('\n');
  };
  async function richCopyData(){
    const source=document.getElementById('ochap-rich-payload');
    if(!source)return null;
    if(!richCopyPromise)richCopyPromise=(async()=>{
      const bytes=Uint8Array.from(atob(source.textContent.trim()),c=>c.charCodeAt(0));
      const data=JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
      if(data.schema!=='ochap.editorial-fragments.v2'||data.date!==issueDate||!data.fragments)throw Error('詳報データ不一致');
      return data.fragments;
    })().catch(err=>{richCopyPromise=null;throw err;});
    return richCopyPromise;
  }
  async function ochaCopy(article){
    const source=article.querySelector(':scope > .copy');
    if(!source||!source.querySelector('.tickets .ticket'))return null;
    const clone=source.cloneNode(true);
    // Shared entry/course tables are not predictions. Include all editorial branches,
    // support reasons and ST text, even when the reader's fold has never been opened.
    for(const d of clone.querySelectorAll('details')){
      const key=d.dataset.richKey||'',title=copyText(d.querySelector(':scope > summary'));
      if(key.endsWith(':sources')||/^(?:01|02)\s|^出走表・コース成績/.test(title))d.remove();
    }
    const lazy=[...clone.querySelectorAll('details[data-rich-key]')];
    if(lazy.length){
      const fragments=await richCopyData();
      for(const d of lazy){
        const key=d.dataset.richKey,host=d.querySelector('.rich-fragment');
        if(!host)throw Error('詳報の表示領域なし');
        if(fragments&&typeof fragments[key]==='string'){
          // Detached template: extract text only, do not insert original fragments into the live DOM.
          const template=document.createElement('template');template.innerHTML=fragments[key];
          host.replaceChildren(template.content.cloneNode(true));
        }else if(d.dataset.richLoaded!=='true')throw Error('詳報未取得');
      }
    }
    const text=editorialText(clone);
    return text||null;
  }
  function gemiCopy(article){
    const pane=article.querySelector(':scope > .ochap-gemi-pane');
    if(!pane||pane.querySelector('.ochap-gemi-status')||!pane.querySelector('.picks .combo'))return null;
    return editorialText(pane);
  }
  function copyTitle(article){
    const raw=copyText(article.querySelector(':scope > .race-head h2'));
    const race=raw.match(/^(.+?\s+\d{1,2}R)(?:\s*締切\s*(\d{1,2}:\d{2}))?/);
    return '【お茶P新聞｜'+issueDate+'｜'+(race?.[1]||article.id)+(race?.[2]?' 締切 '+race[2]:'')+'】';
  }
  function fallbackCopy(text,status){
    const area=document.createElement('textarea');
    area.value=text;area.readOnly=true;
    area.setAttribute('aria-label','予想全文（手動コピー）');
    area.style.cssText='display:block;width:100%;min-height:100px;box-sizing:border-box;font-size:13px;margin-top:4px';
    status.after(area);area.focus();area.select();area.setSelectionRange(0,text.length);
    let copied=false;
    try{copied=document.execCommand('copy');}catch(_){}
    if(copied){area.remove();status.textContent='コピーしました';}
    else status.textContent='自動コピーできません。選択した全文を手動でコピーしてください。';
  }
  function mountForecastCopy(){
    for(const article of document.querySelectorAll('article[id^="v"]')){
      if(!/^v\d+-r\d+$/.test(article.id))continue;
      const head=article.querySelector(':scope > .race-head');
      if(!head||head.querySelector('.ochap-copy-menu'))continue;
      const menu=document.createElement('details');menu.className='ochap-copy-menu';
      menu.style.cssText='padding:2px 0;margin-top:4px;border:0';
      const summary=document.createElement('summary');summary.textContent='▤ 予想全文コピー';
      summary.style.cssText='font:600 12px/1.5 system-ui,sans-serif;color:#193e69;cursor:pointer;width:max-content;max-width:100%';
      const choices=document.createElement('div');
      choices.style.cssText='display:flex;flex-wrap:wrap;gap:4px;margin:4px 0';
      const status=document.createElement('p');status.setAttribute('role','status');
      status.style.cssText='font:500 11px/1.4 system-ui,sans-serif;margin:2px 0;color:#526477';
      const buttons={};
      let preparedOcha=null,serial=0;
      for(const [key,label] of [['ocha','お茶P'],['gemi','Gemi兄'],['both','両記者']]){
        const button=document.createElement('button');
        button.type='button';button.textContent=label+'をコピー';
        button.disabled=true;
        button.style.cssText='font:600 12px/1.4 system-ui,sans-serif;padding:6px 8px;min-height:32px';
        button.addEventListener('click',()=>{
          const o=preparedOcha,g=gemiCopy(article);
          if((key!=='gemi'&&!o)||(key!=='ocha'&&!g)){status.textContent='選択した記者の原稿を取得できません。';return;}
          const text=[copyTitle(article),
            ...(key!=='gemi'?['【お茶P記者】\n'+o]:[]),
            ...(key!=='ocha'?['【Gemi兄記者】\n'+g]:[])].join('\n\n');
          menu.querySelector('textarea')?.remove();
          if(navigator.clipboard?.writeText){
            navigator.clipboard.writeText(text).then(()=>{status.textContent='コピーしました';})
              .catch(()=>fallbackCopy(text,status));
          }else fallbackCopy(text,status);
        });
        choices.append(button);buttons[key]=button;
      }
      function availability(){
        const g=!!gemiCopy(article);
        buttons.ocha.disabled=!preparedOcha;
        buttons.gemi.disabled=!g;
        buttons.both.disabled=!preparedOcha||!g;
      }
      menu.addEventListener('toggle',async()=>{
        const request=++serial;
        if(!menu.open){menu.querySelector('textarea')?.remove();return;}
        preparedOcha=null;availability();status.textContent='掲載原稿を準備中…';
        try{const text=await ochaCopy(article);if(request!==serial)return;preparedOcha=text;}
        catch(_){if(request!==serial)return;status.textContent='お茶P詳報を取得できません。再度開いてください。';availability();return;}
        availability();
        status.textContent=preparedOcha?'印・買い目・展開解説・ST考察をコピー':'お茶P原稿未掲載';
      });
      const pane=article.querySelector(':scope > .ochap-gemi-pane');
      if(pane)new MutationObserver(()=>{if(menu.open)availability();}).observe(pane,{childList:true,subtree:true});
      menu.append(summary,choices,status);head.append(menu);
    }
  }

  mountForecastCopy();

  // A single device-local bookmark. Do not save an automatically restored scroll
  // position or silently navigate on load. Only explicit reading/navigation updates it.
  const resumeKey='ochap.reader.last-race.v1';
  const raceIdPattern=/^v(?:[1-9]|1[0-9]|2[0-4])-r(?:[1-9]|1[0-2])$/;
  let resumeHost=null,resumeLink=null,resumeValue=null,resumeArmed=false,resumeFrame=0;
  function validResume(record){
    return record&&/^\d{4}-\d{2}-\d{2}$/.test(record.date||'')&&
      !!issueFor(record.date)&&raceIdPattern.test(record.id||'')&&
      typeof record.title==='string'&&record.title.length<=40&&/^.{1,30}\s+\d{1,2}R$/.test(record.title);
  }
  function showResume(){
    if(!resumeHost)return;
    const allowed=validResume(resumeValue)&&controls.forecast.getAttribute('aria-pressed')==='true';
    resumeHost.hidden=!allowed;
    if(!allowed)return;
    const label='前回の続き：'+(resumeValue.date===issueDate?'':resumeValue.date.slice(5).replace('-','/')+' ')+resumeValue.title;
    if(resumeLink.textContent!==label)resumeLink.textContent=label;
  }
  function rememberRace(article){
    if(!article||!raceIdPattern.test(article.id)||!article.closest('#cards')||
      controls.forecast.getAttribute('aria-pressed')!=='true')return;
    const title=article.querySelector(':scope > .race-head h2')?.textContent.match(/^(.+?)\s+(\d{1,2})R\b/);
    if(!title||Number(title[2])!==Number(article.id.split('-r')[1]))return;
    const record={date:issueDate,id:article.id,title:title[1]+' '+title[2]+'R'};
    if(!validResume(record)||(resumeValue?.date===record.date&&resumeValue.id===record.id))return;
    try{localStorage.setItem(resumeKey,JSON.stringify(record));resumeValue=record;showResume();}catch(_){}
  }
  function rememberVisibleRace(){
    if(!resumeArmed||document.hidden||controls.forecast.getAttribute('aria-pressed')!=='true')return;
    const cards=document.getElementById('cards');
    if(!cards||cards.hidden||!cards.getClientRects().length)return;
    const top=Math.max(0,nav.getBoundingClientRect().bottom),bottom=window.innerHeight;
    if(bottom<=top+30)return;
    const candidates=[...cards.querySelectorAll(':scope > article[id]')].flatMap(article=>{
      if(article.hidden||article.classList.contains('ochap-settle-filtered')||!article.getClientRects().length)return [];
      const r=article.getBoundingClientRect();
      const visible=Math.min(bottom,r.bottom)-Math.max(top,r.top);
      return visible>=Math.min(80,(bottom-top)/3)?[{article,visible,top:r.top}]:[];
    }).sort((a,b)=>b.visible-a.visible||a.top-b.top);
    if(candidates[0])rememberRace(candidates[0].article);
  }
  function mountResume(){
    try{resumeValue=JSON.parse(localStorage.getItem(resumeKey)||'null');}catch(_){}
    resumeHost=document.createElement('div');resumeHost.id='ochap-resume-race';
    resumeHost.style.cssText='display:flex;align-items:center;gap:5px;margin:5px auto;padding:0 9px;box-sizing:border-box;max-width:680px;width:100%';
    resumeHost.hidden=true;
    resumeLink=document.createElement('button');resumeLink.type='button';
    resumeLink.style.cssText='flex:1;min-width:0;text-align:left;color:#193e69;background:#f4f7fb;border:1px solid #bdcce0;border-radius:6px;padding:7px 9px;font:600 12px/1.4 system-ui,sans-serif;overflow-wrap:anywhere';
    const clear=document.createElement('button');clear.type='button';clear.textContent='×';
    clear.setAttribute('aria-label','前回閲覧レースの記録を消す');
    clear.style.cssText='flex:none;padding:5px 9px;font:600 14px system-ui,sans-serif';
    clear.addEventListener('click',()=>{
      try{localStorage.removeItem(resumeKey);}catch(_){}
      resumeValue=null;resumeArmed=false;showResume();
    });
    resumeLink.addEventListener('click',()=>{
      if(!validResume(resumeValue))return;
      const {date,id}=resumeValue;
      if(date!==issueDate){
        // The restored race must not be hidden by a previously selected result filter.
        try{
          const key='ochap.reader.settlement.v1',settings=JSON.parse(localStorage.getItem(key)||'null');
          if(settings&&typeof settings==='object'&&settings.filter!=='all')localStorage.setItem(key,JSON.stringify({...settings,filter:'all'}));
        }catch(_){}
        const url=new URL(location.href);
        url.searchParams.set('date',date);url.searchParams.delete('view');url.hash=id;
        location.href=url.href;return;
      }
      const target=document.getElementById(id);
      if(!target){resumeHost.hidden=true;return;}
      const filter=document.querySelector('#ochap-settle-controls select[aria-label="結果で絞り込み"]');
      if(filter&&filter.value!=='all'){filter.value='all';filter.dispatchEvent(new Event('change',{bubbles:true}));}
      jumpToForecast(id);
    });
    resumeHost.append(resumeLink,clear);
    nav.insertAdjacentElement('afterend',resumeHost);
    // A user gesture enables scroll tracking. The initial visit itself is not a read.
    for(const event of ['wheel','touchmove','pointerdown','keydown']){
      document.addEventListener(event,e=>{
        if(!e.isTrusted||e.target?.closest?.('#ochap-resume-race,#ochap-public-roles,#ochap-issue-datebar'))return;
        if(event==='keydown'&&!['ArrowDown','ArrowUp','PageDown','PageUp','Home','End',' '].includes(e.key))return;
        resumeArmed=true;
      },{passive:true});
    }
    window.addEventListener('scroll',()=>{
      if(!resumeArmed||resumeFrame)return;
      resumeFrame=requestAnimationFrame(()=>{resumeFrame=0;rememberVisibleRace();});
    },{passive:true});
    document.addEventListener('click',e=>{
      const link=e.target.closest?.('a[data-jump-race],a[data-jump-venue],a.racejump');
      if(link){
        const v=document.getElementById('venue')?.value;
        const id=link.dataset.jumpRace?'v'+v+'-r'+link.dataset.jumpRace:link.hash.slice(1);
        rememberRace(document.getElementById(id));
      }else{
        const article=e.target.closest?.('#cards > article[id]');
        if(article)rememberRace(article);
      }
    });
    window.addEventListener('pagehide',()=>rememberVisibleRace());
    showResume();
  }

  mountResume();
  mountClosingSoon();
  const requested=new URL(location.href).searchParams.get('view');
  switchView(controls[requested]?.dataset?.view===requested?requested:'forecast');
})();



