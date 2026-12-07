/* Restore the selection belonging to this browser history entry. */
(() => {
  'use strict';
  const date = window.__OCHAP_SELECTED_DATE__;
  const venue = document.getElementById('venue'), race = document.getElementById('race');
  const datebar = document.getElementById('ochap-issue-datebar');
  const nav = document.getElementById('ochap-public-roles');
  if (datebar && nav && 'ResizeObserver' in window) {
    const measure = () => {
      document.body.style.setProperty('--ochap-date-height', Math.ceil(datebar.getBoundingClientRect().height)+'px');
      document.body.style.setProperty('--ochap-sticky-height', Math.ceil(datebar.getBoundingClientRect().height+nav.getBoundingClientRect().height)+'px');
    };
    const observer = new ResizeObserver(measure);
    observer.observe(datebar); observer.observe(nav); measure();
  }
  if (!date || !venue || !race) return;
  const key = 'ochapReaderHistoryV1';
  const valid = (el,value) => typeof value==='string' && value!=='' && [...el.options].some(o=>o.value===value && !o.disabled);
  const targetFor=(v,r)=>[...document.querySelectorAll('article[id][data-venue][data-race]')]
    .find(a=>a.dataset.venue===v&&a.dataset.race===r);
  const forecast=()=>!nav||nav.querySelector('[aria-pressed=true]')?.dataset.view==='forecast';
  const reporterOf=a=>a?.dataset.ochapReporterActive==='gemi'?'gemi':'ocha';
  const linkedTarget=()=> {
    const target=document.getElementById(location.hash.slice(1));
    return target?.matches('article[id][data-venue][data-race]')
      &&valid(venue,target.dataset.venue)&&valid(race,target.dataset.race)?target:null;
  };
  function capture() {
    if (!valid(venue,venue.value) || !valid(race,race.value)) return;
    const a=targetFor(venue.value,race.value);
    const snapshot={date,venue:venue.value,race:race.value,hash:location.hash,
      reporter:a?reporterOf(a):null};
    try {
      const prior=history.state;
      if(prior!==null && (typeof prior!=='object'||Array.isArray(prior))) return;
      if(JSON.stringify(prior?.[key])!==JSON.stringify(snapshot))
        history.replaceState({...prior,[key]:snapshot},'');
    } catch (_) {}
  }
  function recover(saved) {
    if(!forecast())return;
    const linked=linkedTarget();
    const owns=saved?.date===date&&saved.hash===location.hash&&valid(venue,saved.venue)&&valid(race,saved.race);
    // A direct race link is authoritative, even when a different entry was saved.
    const useSaved=owns&&(!linked||saved.venue===linked.dataset.venue&&saved.race===linked.dataset.race);
    const invalid=!valid(venue,venue.value)||!valid(race,race.value);
    if(!linked&&!useSaved&&!invalid)return;
    let changed=false;
    for (const [el,name] of [[venue,'venue'],[race,'race']]) {
      const value=linked?linked.dataset[name]:useSaved?saved[name]:valid(el,el.value)?el.value:
        saved?.date===date&&valid(el,saved[name])?saved[name]:
        valid(el,'all')?'all':null;
      if(value!==null&&el.value!==value){el.value=value;changed=true;}
    }
    if(changed) {
      const q=document.getElementById('query');if(q)q.value='';
      race.dispatchEvent(new Event('input',{bubbles:true}));
    }
    if(useSaved) {
      const a=targetFor(venue.value,race.value);
      if(a&&['ocha','gemi'].includes(saved.reporter)&&reporterOf(a)!==saved.reporter) {
        const button=[...a.querySelectorAll(':scope > .ochap-report-tabs button')].find(b=>
          saved.reporter==='gemi'?b.textContent.includes('Gemi兄'):b.textContent.includes('お茶P'));
        if(button&&button.getAttribute('aria-pressed')!=='true')button.click();
      }
      return a;
    }
  }
  const boot=window.__OCHAP_READER_HISTORY_ENTRY__;
  // The boot snapshot is consumed only once, never on a later same-document traversal.
  if(boot?.date===date||linkedTarget())requestAnimationFrame(()=>{
    if(!forecast())return;
    const restored=recover(boot);
    if(!location.hash&&performance.getEntriesByType('navigation')[0]?.type==='reload'
        &&restored?.getClientRects().length){
      const bounds=restored.getBoundingClientRect(), height=window.innerHeight;
      const heading=restored.querySelector(':scope > .race-head h2');
      // A border at the bottom of the screen does not expose the race heading.
      if(bounds.bottom<=0||bounds.top>=height
          ||(bounds.top>=0&&heading&&heading.getBoundingClientRect().bottom>height))
        restored.scrollIntoView({block:'start',behavior:'instant'});
    }
    capture();
  });
  const raceLink=e=>e.target.closest?.('a.racejump[href^="#"]');
  // The archived link handler changes filters before the browser creates the next entry.
  document.addEventListener('click',e=>{
    if(e.isTrusted&&raceLink(e))capture();
  },true);
  for(const el of [venue,race])el.addEventListener('input',e=>{if(e.isTrusted)capture();});
  document.addEventListener('click',e=>{
    if(!e.isTrusted||!e.target.closest?.('button,a,summary'))return;
    const link=raceLink(e);
    if(link&&!e.defaultPrevented){
      // Clicking the active hash does not create an entry or fire hashchange.
      if(link.hash===location.hash)recover(history.state?.[key]);
      return;
    }
    capture();
  });
  window.addEventListener('hashchange',()=>{
    if(!forecast()||!linkedTarget())return;
    recover(history.state?.[key]);
    capture();
  });
  window.addEventListener('pagehide',capture);
  window.addEventListener('pageshow',e=>{
    if(e.persisted)requestAnimationFrame(()=>recover(history.state?.[key]));
    else if(!boot&&performance.getEntriesByType('navigation')[0]?.type==='back_forward')
      requestAnimationFrame(()=>recover(history.state?.[key]));
  });
  window.addEventListener('popstate',e=>requestAnimationFrame(()=>recover(e.state?.[key])));
})();
