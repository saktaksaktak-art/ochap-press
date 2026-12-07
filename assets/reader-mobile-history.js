/* No.12-B: recover invalid history-restored selectors only. */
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
  let snapshot = null;
  function capture() {
    if (!valid(venue,venue.value) || !valid(race,race.value)) return;
    snapshot={date,venue:venue.value,race:race.value};
    try {
      const prior=history.state;
      if(prior!==null && (typeof prior!=='object'||Array.isArray(prior))) return;
      history.replaceState({...prior,[key]:snapshot},'');
    } catch (_) {}
  }
  function recover() {
    if (valid(venue,venue.value) && valid(race,race.value)) return;
    const saved = snapshot?.date===date ? snapshot : history.state?.[key];
    const target = document.getElementById(location.hash.slice(1));
    const linked = target?.matches('article[id][data-venue][data-race]') ? target.dataset : null;
    let changed=false;
    for (const [el,name] of [[venue,'venue'],[race,'race']]) {
      if (valid(el,el.value)) continue;
      const value=valid(el,linked?.[name])?linked[name]:
        saved?.date===date&&valid(el,saved[name])?saved[name]:
        valid(el,'all')?'all':null;
      if(value!==null){el.value=value;changed=true;}
    }
    if(changed) race.dispatchEvent(new Event('input',{bubbles:true}));
  }
  window.addEventListener('pagehide',capture);
  window.addEventListener('pageshow',e=>{
    if(e.persisted||performance.getEntriesByType('navigation')[0]?.type==='back_forward')
      requestAnimationFrame(recover);
  });
  window.addEventListener('popstate',()=>requestAnimationFrame(recover));
})();
