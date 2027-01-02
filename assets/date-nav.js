(() => {
  'use strict';
  const manifest = window.__OCHAP_ISSUE_INDEX__;
  const selected = window.__OCHAP_SELECTED_DATE__;
  if (!manifest || !Array.isArray(manifest.issues)) return;
  const toolbar = document.createElement('div');
  toolbar.id = 'ochap-issue-datebar';
  const label = document.createElement('label');
  label.htmlFor = 'ochap-issue-date';
  label.textContent = '新聞の発行日';
  const chooser = document.createElement('select');
  chooser.id = 'ochap-issue-date';
  chooser.setAttribute('aria-label','新聞の発行日を選ぶ');
  for (const issue of manifest.issues) {
    const option = document.createElement('option');
    option.value = issue.date;
    option.textContent = issue.date.replaceAll('-','/');
    chooser.add(option);
  }
  chooser.value = selected;
  chooser.addEventListener('change', () => {
    const url = new URL(window.location.href);
    url.searchParams.set('date',chooser.value);
    url.hash = '';
    window.location.assign(url.href);
  });
  const refresh = document.createElement('button');
  refresh.type = 'button';
  refresh.className = 'ochap-issue-refresh';
  refresh.textContent = '更新';
  refresh.setAttribute('aria-label', '表示中の新聞を更新');
  refresh.addEventListener('click', () => {
    const url = new URL(window.location.href);
    url.searchParams.set('date', selected);
    if (url.href === window.location.href) {
      window.location.reload();
      return;
    }
    window.location.replace(url.href);
  });
  const viewModeScript = document.createElement('script');
  viewModeScript.src = './assets/view-mode.js?v=20261121';
  viewModeScript.async = true;
  document.head.append(viewModeScript);
  window.addEventListener('load', () => {
    const settlement=document.createElement('script');
    settlement.src='./assets/forecast-settlement.js?v=20261206-official-list';
    document.body.append(settlement);
  }, {once:true});
  const heatmap = document.createElement('a');
  heatmap.href = './bc-heatmap.html';
  heatmap.textContent = '成績ヒートマップ';
  heatmap.className = 'ochap-issue-refresh';
  const heatmapGemi = document.createElement('a');
  heatmapGemi.href = './bc-heatmap-gemi.html';
  heatmapGemi.textContent = 'Gemi兄ヒートマップ';
  heatmapGemi.className = 'ochap-issue-refresh';
  toolbar.append(label,chooser,refresh,heatmap,heatmapGemi);

  // Keep the existing latest-edition fallback, but never present it as the
  // requested unpublished date. No change to archive selection or result dates.
  const requested = new URL(window.location.href).searchParams.get('date');
  if (requested !== null && requested !== selected &&
      !manifest.issues.some(issue => issue.date === requested)) {
    const isoDate = value => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
      const parsed = new Date(value + 'T00:00:00Z');
      return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === value;
    };
    const displayDate = value => value.replaceAll('-','/');
    const notice = document.createElement('p');
    notice.id = 'ochap-missing-edition-notice';
    notice.setAttribute('role','status');
    notice.textContent = (isoDate(requested)
      ? displayDate(requested) + '号は未掲載です。'
      : '指定された発行日の新聞は見つかりません。') +
      '新聞は最新号' + (isoDate(selected) ? '（' + displayDate(selected) + '）' : '') + 'を表示しています。';
    notice.style.cssText = 'flex:0 0 100%;min-width:0;box-sizing:border-box;margin:0;padding:3px 6px;border-radius:4px;background:#f4f7fb;color:#193e69;font:500 12px/1.5 system-ui,sans-serif;text-align:center;overflow-wrap:anywhere';
    toolbar.style.flexWrap = 'wrap';
    toolbar.append(notice);
  }

  (document.querySelector('header#top') || document.querySelector('header') || document.querySelector('main') || document.body.firstElementChild || document.body).before(toolbar);
})();
