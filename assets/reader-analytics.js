/* OchaP Reader analytics v1: isolated, opt-in, no advertising or search data. */
(() => {
  'use strict';
  const ID = 'G-FK385SDFYL';
  const CONSENT = 'ochap.reader.analytics.consent.v1';
  const LAST_VIEW = 'ochap.reader.analytics.last-view.v1';
  const MODE = 'ochap.reader.view-mode.v1';
  const BASE = 'https://saktaksaktak-art.github.io/ochap-press/';
  const date = window.__OCHAP_SELECTED_DATE__;
  if (!/^G-[A-Z0-9]+$/.test(ID) || !/^\d{4}-\d{2}-\d{2}$/.test(date || '') ||
      ![BASE, BASE+'index.html'].includes(location.origin+location.pathname) ||
      window.__OCHAP_ANALYTICS_V1__) return;
  const read = (storage, key) => { try { return storage().getItem(key); } catch (_) { return null; } };
  const save = (storage, key, value) => { try { storage().setItem(key, value); return storage().getItem(key) === value; } catch (_) { return false; } };
  const local = () => window.localStorage;
  const session = () => window.sessionStorage;
  const framed = window !== window.top;
  // The outer reader may redirect into a preview frame; only the actual reader counts.
  if (!framed && ['mobile','tablet','desktop'].includes(read(local, MODE))) return;
  if (framed) {
    try { if (window.parent.location.origin + window.parent.location.pathname !== BASE+'view-mode.html') return; }
    catch (_) { return; }
  }
  window.__OCHAP_ANALYTICS_V1__ = true;
  const disabled = 'ga-disable-'+ID;
  const page = {page_location:BASE+'index.html?date='+date, page_title:'お茶P新聞 '+date, page_referrer:''};
  window[disabled] = true;
  let started = false, tagLoaded = false;
  function start() {
    if (read(local, CONSENT) !== 'allow') return;
    if (started) { if (tagLoaded) window[disabled]=false; return; }
    // Any user opt-out action or external analytics tag must win over this initializer.
    if (document.querySelector('script[src*="googletagmanager.com/gtag/js"],script[src*="googletagmanager.com/gtm.js"]') || window.gtag) return;
    started = true;
    const mode = framed ? 'frame' : 'direct';
    let previous = null;
    try { previous = JSON.parse(read(session, LAST_VIEW)); } catch (_) {}
    const sameSiteReferrer = document.referrer.startsWith(BASE);
    const layoutTransition = previous && previous.date === date && previous.mode !== mode && sameSiteReferrer;
    save(session, LAST_VIEW, JSON.stringify({date, mode}));
    if (layoutTransition) return;
    window[disabled] = false;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function(){ window.dataLayer.push(arguments); };
    window.gtag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
    window.gtag('js',new Date());
    window.gtag('set', page);
    // Use the standard GA4 page view only; never also send a manual page_view.
    window.gtag('config',ID,{...page,send_page_view:true,allow_google_signals:false,allow_ad_personalization_signals:false});
    const tag = document.createElement('script');
    tag.async = true;
    tag.referrerPolicy = 'no-referrer';
    tag.src = 'https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(ID);
    document.head.append(tag);
    tagLoaded=true;
  }
  function init() {
    const section = document.createElement('details');
    section.id = 'ochap-analytics-settings';
    section.style.cssText='font:12px/1.5 system-ui,sans-serif;margin:4px 0 8px;padding:4px 8px;color:inherit;overflow-wrap:anywhere';
    const summary=document.createElement('summary');
    summary.textContent='アクセス解析の設定（任意）';
    const info=document.createElement('p');
    info.textContent='閲覧状況の改善のため、許可した場合に限りGoogle Analyticsを使用します。Cookie等の識別子、閲覧した発行日などの情報がGoogleに送信されます。検索文字・氏名等の個人を直接特定する情報は送信対象にしません。広告目的には利用しません。';
    info.style.margin='5px 0';
    const google=document.createElement('a');
    google.href='https://policies.google.com/technologies/partner-sites?hl=ja';
    google.target='_blank'; google.rel='noopener noreferrer';
    google.textContent='Googleによるデータ利用';
    const status=document.createElement('span');
    status.setAttribute('role','status');
    const allow=document.createElement('button');
    allow.type='button'; allow.textContent='解析を許可する';
    const deny=document.createElement('button');
    deny.type='button'; deny.textContent='許可しない';
    allow.style.margin='4px'; deny.style.margin='4px';
    const refreshStatus=()=>{
      const c=read(local, CONSENT);
      status.textContent=c==='allow'?'現在：許可':c==='deny'?'現在：計測対象外':'現在：未許可・計測対象外';
      allow.disabled=c==='allow'; deny.disabled=c==='deny';
    };
    allow.addEventListener('click',()=>{
      if (!save(local, CONSENT, 'allow')) {status.textContent='設定を保存できないため、計測しません。';return;}
      refreshStatus(); section.open=false; start();
    });
    deny.addEventListener('click',()=>{
      window[disabled]=true;
      if (!save(local, CONSENT, 'deny')) {status.textContent='設定を保存できません。このページでは計測を停止しました。';return;}
      refreshStatus(); section.open=false;
    });
    window.addEventListener('storage',e=>{
      if (e.key===CONSENT || e.key===null) {
        refreshStatus();
        if (read(local, CONSENT)!=='allow') window[disabled]=true;
      }
    });
    const controls=document.createElement('div'); controls.append(allow,deny,status);
    section.append(summary,info,google,controls);
    const bar=document.getElementById('ochap-issue-datebar');
    if (bar) bar.after(section); else document.body.prepend(section);
    refreshStatus();
    section.open=read(local, CONSENT)===null;
    start();
  }
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',init,{once:true}); else init();
})();
