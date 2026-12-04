/* OchaP Press: Gemini reporter tab (v1.2.5)
 * - Compatible with date-restore-20261101 (window.__OCHAP_SELECTED_DATE__) & reader-three-views-20261101
 * - Neutralizes shared Section 02 heading while in Gemi兄 tab (Gate 5)
 * - Enforces shared_input.sha256 match, retrospective vs pre-deadline M0 labeling, and missed_cutoff handling (Gates 1, 3, 4)
 * - Renders boat colors (.boat.b1..b6), Gemi兄 independent Slit SVG, and Gemi兄 independent 1M Turn SVGs
 * - Original OchaP markup remains untouched.
 */
(() => {
  'use strict';
  const POLICY='ochap.strict-pair.v1';
  const validSha=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
  const normRace=id=>String(id||'').replace(/^v0*(\d+)-r0*(\d+)$/i,(_,v,n)=>'v'+Number(v)+'-r'+Number(n));
  const scoped=(meta,issue,projection)=>[meta,issue,projection].some(x=>x?.comparison_policy===POLICY);
  // Legacy display gate only. These aliases cannot certify an effective input match.
  function legacyDisplayBlocked(meta,rec){
    if(!meta||!rec)return false;
    const allowed=[meta.sha256,meta.file_sha256,meta.canonical_sha256,meta.gate0_full_sha256,
      meta.gate0_canonical_sha256,meta.normalized_mode_c_json_sha256,meta.normalized_mode_c_gz_sha256]
      .filter(x=>typeof x==='string'&&x.length>=32);
    const claims=[rec.input_sha256,rec.gate0_shared_input_sha256,rec.normalized_mode_c_json_sha256]
      .filter(x=>typeof x==='string'&&x.length>=32);
    return !!allowed.length&&!!claims.length&&!claims.some(x=>allowed.includes(x));
  }
  function inputStatus(meta,rec,raceId,issue,projection,payloadSha,compare){
    const strict=scoped(meta,issue,projection);
    const answer=(status,reason,blocked=false)=>({status,reason,strict,blocked});
    if(!rec)return answer('unverified','original_unavailable');
    if(!strict){
      const blocked=legacyDisplayBlocked(meta?.shared_input,rec);
      if(blocked)return answer('mismatch','legacy_display_binding_mismatch',true);
      if(issue?.input_versions_differ===true||meta?.input_versions_differ===true)
        return answer('mismatch','legacy_input_difference');
      return answer('unverified','legacy_effective_proof_unavailable');
    }
    // Public projection is a trusted publication output, not a proof supplied by
    // a reporter. It must bind to the selected issue AND the displayed bytes.
    const expected=issue?.gemi_public_payload_sha256;
    if(validSha(expected)&&validSha(payloadSha)&&expected!==payloadSha)
      return answer('mismatch','public_payload_byte_mismatch',true);
    const id=normRace(raceId);
    if(issue?.date!==meta?.date||projection?.date!==meta?.date||
       !Array.isArray(projection?.races))return answer('unverified','projection_unavailable');
    const rows=projection.races.filter(x=>x?.race_id===id);
    if(rows.length!==1)return answer('unverified','projection_race_missing_or_duplicate');
    const row=rows[0],v=row.strict_pair_evidence;
    const status=typeof compare==='function'?compare(projection,row,issue):'unverified';
    if(status==='mismatch'||issue.input_versions_differ===true||meta.input_versions_differ===true)
      return answer('mismatch','comparison_input_or_binding_mismatch');
    if(status!=='match'||!validSha(expected)||payloadSha!==expected)
      return answer('unverified','independent_proof_or_payload_pin_missing');
    if(rec.status!=='published'||!rec.freeze_at||!rec.source_ref||rec.retrospective===true||meta.retrospective===true)
      return answer('unverified','not_eligible_published_m0');
    if(!/(Z|[+-]\d{2}:\d{2})$/.test(rec.freeze_at)||!Number.isFinite(Date.parse(rec.freeze_at))||
       !Number.isFinite(Date.parse(row.deadline))||Date.parse(rec.freeze_at)>=Date.parse(row.deadline)||
       Date.parse(rec.closing_at)!==Date.parse(row.deadline))return answer('unverified','race_time_unconfirmed');
    const claims=[
      [rec.effective_input_sha256,v.effective_input_sha256],
      [meta.shared_input?.effective_input_sha256,v.effective_input_sha256],
      [rec.input_read_receipt_sha256??meta.input_read_receipt_sha256,v.read_receipt_sha256.gemi],
      [rec.input_handoff_sha256??meta.input_handoff_sha256,v.handoff_sha256],
      [meta.instructions?.sha256,v.instruction_sha256]
    ];
    if(claims.some(([a,b])=>validSha(a)&&validSha(b)&&a!==b))return answer('mismatch','effective_read_binding_mismatch');
    if(claims.some(([a,b])=>!validSha(a)||!validSha(b)))return answer('unverified','effective_read_binding_missing');
    if(meta.instructions?.version!==v.instruction_version)return answer('mismatch','instruction_version_mismatch');
    if(rec.input_read_receipt_sha256&&meta.input_read_receipt_sha256&&rec.input_read_receipt_sha256!==meta.input_read_receipt_sha256)
      return answer('mismatch','conflicting_read_claims');
    if(rec.input_handoff_sha256&&meta.input_handoff_sha256&&rec.input_handoff_sha256!==meta.input_handoff_sha256)
      return answer('mismatch','conflicting_handoff_claims');
    for(const cat of ['main','reverse','navi']){
      const a=rec.bets?.[cat],b=row.reporters?.gemi?.categories?.[cat];
      if(!Array.isArray(a)||!Array.isArray(b))return answer('unverified','published_category_missing');
      if(new Set(a).size!==a.length||new Set(b).size!==b.length||
         JSON.stringify([...a].sort())!==JSON.stringify([...b].sort()))
        return answer('mismatch','public_ticket_binding_mismatch');
    }
    return answer('match','provider_bound_projection_confirmed');
  }
  function statusLabel(s){
    if(s.status==='match')return '実効入力SHA一致・独立保存証跡確認済み';
    if(s.reason==='public_payload_byte_mismatch')return '公開原稿SHA不一致（原稿の完全性を確認できないため表示停止）';
    if(s.status==='mismatch')return '入力・結合不一致（参考比較のみ）';
    return '実効入力SHA・独立保存証跡未確認（参考比較のみ）';
  }
  // Read-only status helpers for browser checks; no private evidence or state writes.
  window.OchaPGemiInputStatus={inputStatus,statusLabel};
  const headerText = [
    document.querySelector('header#top > p')?.textContent || '',
    document.querySelector('header#top')?.textContent || '',
    document.title || ''
  ].join(' ');
  const slashMatch = headerText.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  const jpMatch = headerText.match(/(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/);
  const isoMatch = headerText.match(/(\d{4})-(\d{2})-(\d{2})/);
  const parsedHeaderDate = slashMatch
    ? `${slashMatch[1]}-${slashMatch[2].padStart(2,'0')}-${slashMatch[3].padStart(2,'0')}`
    : (jpMatch
      ? `${jpMatch[1]}-${jpMatch[2].padStart(2,'0')}-${jpMatch[3].padStart(2,'0')}`
      : (isoMatch ? `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}` : null));
  const urlDateParam = (() => {
    try {
      const d = new URLSearchParams(window.location.search).get('date');
      return (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) ? d : null;
    } catch (_) { return null; }
  })();
  const issueDate = (typeof window.__OCHAP_SELECTED_DATE__ === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(window.__OCHAP_SELECTED_DATE__))
    ? window.__OCHAP_SELECTED_DATE__
    : (urlDateParam || parsedHeaderDate);
  const articleNodes = Array.from(document.querySelectorAll('main article[id]'));
  const alreadyHasTabs = articleNodes.some(a => a.dataset.ochapGemiSetup === '1' || a.querySelector(':scope > .ochap-report-tabs'));
  if (!articleNodes.length || (window.__OCHAP_GEMI_REPORTER_INITIALIZED__ && alreadyHasTabs)) return;
  // One initialization per document even if old archives and the entry page
  // both include the reporter script.
  window.__OCHAP_GEMI_REPORTER_INITIALIZED__ = true;
  window.__OCHAP_GEMI_REPORTER_VERSION__ = '1.2.12-r05-tristate';

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

  const BOAT_PALETTE = {
    1: { fill: '#fffdf2', text: '#173d30', stroke: '#405b4c' },
    2: { fill: '#26302c', text: '#ffffff', stroke: '#405b4c' },
    3: { fill: '#d24048', text: '#ffffff', stroke: '#405b4c' },
    4: { fill: '#286db2', text: '#ffffff', stroke: '#405b4c' },
    5: { fill: '#e5bd29', text: '#233b2f', stroke: '#405b4c' },
    6: { fill: '#25855b', text: '#ffffff', stroke: '#405b4c' },
  };

  function boatBadge(num) {
    const n = String(num ?? '').trim();
    if (/^[1-6]$/.test(n)) {
      return `<span class="boat b${n}">${n}</span>`;
    }
    return esc(n || '—');
  }

  function renderCombo(comboStr) {
    const raw = String(comboStr ?? '').trim();
    const parts = raw.split('-');
    if (parts.length === 3) {
      const p0 = /^[1-6]$/.test(parts[0]) ? boatBadge(parts[0]) : esc(parts[0]);
      const p1 = /^[1-6]$/.test(parts[1]) ? boatBadge(parts[1]) : esc(parts[1]);
      const p2 = /^[1-6]$/.test(parts[2]) ? boatBadge(parts[2]) : esc(parts[2]);
      return `<div class="combo">${p0}<span class="ticket-dash">-</span>${p1}<span class="ticket-dash">-</span>${p2}</div>`;
    }
    return `<div class="combo">${esc(raw)}</div>`;
  }

  function renderComboList(items, emptyLabel = '未登録') {
    if (!Array.isArray(items) || !items.length) {
      return `<span class="note">${esc(emptyLabel)}</span>`;
    }
    return items.map(renderCombo).join('');
  }

  function renderRankChain(arr) {
    if (!Array.isArray(arr) || !arr.length) return '—';
    return arr.map(b => boatBadge(b)).join(' › ');
  }

  function formatAxisInline(axisStr) {
    if (!axisStr) return '<span class="note">見送り</span>';
    const p = String(axisStr).split('-');
    if (p.length === 3) {
      return `${boatBadge(p[0])}<span class="ticket-dash">-</span>${boatBadge(p[1])}<span class="ticket-dash">-</span>${esc(p[2])}`;
    }
    return esc(axisStr);
  }

  // Build Gemi兄's independent Slit SVG (viewBox 0 0 720 410)
  function buildGemiSlitSvg(raceTitle, slitCourses) {
    if (!Array.isArray(slitCourses) || slitCourses.length !== 6) return '';
    const rowsSvg = slitCourses.map((row, idx) => {
      const yRect = 44 + idx * 55;
      const yCenter = yRect + 23;
      const yText = yRect + 29;
      const bNo = Number(row.boat) || (idx + 1);
      const pal = BOAT_PALETTE[bNo] || BOAT_PALETTE[1];
      const offset = Math.max(-46, Math.min(46, Number(row.offset_px) || 0));
      const xBoat = (425 + offset).toFixed(1);
      const stTxt = row.c_st && row.c_st !== '未取得' ? `C平均 ${row.c_st}` : `全国 ${row.off_st || '—'}`;
      return `
        <rect x="252" y="${yRect}" width="330" height="46" rx="4" fill="#e0eadd"/>
        <line x1="363" y1="${yRect}" x2="363" y2="${yRect+46}" stroke="#c6d6bf" stroke-dasharray="3 3"/>
        <line x1="394" y1="${yRect}" x2="394" y2="${yRect+46}" stroke="#c6d6bf" stroke-dasharray="3 3"/>
        <line x1="425" y1="${yRect}" x2="425" y2="${yRect+46}" stroke="#88a896" stroke-width="1.4" stroke-dasharray="4 2"/>
        <line x1="456" y1="${yRect}" x2="456" y2="${yRect+46}" stroke="#c6d6bf" stroke-dasharray="3 3"/>
        <line x1="487" y1="${yRect}" x2="487" y2="${yRect+46}" stroke="#c6d6bf" stroke-dasharray="3 3"/>
        <text x="20" y="${yText}" font-size="16" font-weight="800" fill="#174a37">${esc(row.course)}C</text>
        <text x="62" y="${yText}" font-size="17" font-weight="700" fill="#264635">${esc(row.name)}</text>
        <text x="188" y="${yText}" font-size="12" fill="#526e61">${esc(stTxt)}</text>
        <g transform="translate(${xBoat} ${yCenter})">
          <path d="M-23 -14H9Q21 -14 31 0Q21 14 9 14H-23Z" fill="${pal.fill}" stroke="${pal.stroke}" stroke-width="1.6"/>
          <text x="1" y="7" text-anchor="middle" font-size="20" font-weight="800" fill="${pal.text}">${bNo}</text>
        </g>
        <text x="596" y="${yText - 1}" font-size="15" font-weight="700" fill="#3c6147">${esc(row.label || '未取得')}</text>`;
    }).join('');

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 410" class="slit-svg" role="img" aria-label="${esc(raceTitle)} Gemi兄予想スリット隊形">
      <style>text{font-family:system-ui,-apple-system,sans-serif}</style>
      <rect width="720" height="410" rx="12" fill="#f4f5e9"/>
      <text x="18" y="30" font-size="13" font-weight="700" fill="#5b7360">進入</text>
      <text x="62" y="30" font-size="13" font-weight="700" fill="#5b7360">艇・選手（Gemi兄独自評価）</text>
      <text x="188" y="30" font-size="13" font-weight="700" fill="#5b7360">基準ST</text>
      <text x="262" y="30" font-size="13" font-weight="700" fill="#5b7360">後手</text>
      <text x="408" y="30" font-size="12" font-weight="700" fill="#3c6147">標準スリット</text>
      <text x="525" y="30" font-size="13" font-weight="700" fill="#5b7360">先行 →</text>
      <text x="596" y="30" font-size="13" font-weight="700" fill="#5b7360">相対的な読み</text>
      ${rowsSvg}
    </svg>`;
  }

  // Extract per-boat course win-method stats (sashi, makuri, makurisashi) from Section 02 table if present
  function parseCourseWinMethods(article) {
    const wm = {};
    if (!article) return wm;
    const tables = article.querySelectorAll('table');
    if (tables.length < 2) return wm;
    const pNum = (s) => {
      const m = String(s || '').match(/([0-9]+(?:\.[0-9]+)?)/);
      return m ? parseFloat(m[1]) : 0.0;
    };
    tables[1].querySelectorAll('tbody tr, tr').forEach(tr => {
      const tds = tr.querySelectorAll('td');
      if (tds.length >= 6) {
        const bMatch = String(tds[0].textContent || '').match(/([1-6])\s*\//);
        if (bMatch) {
          const bNo = parseInt(bMatch[1], 10);
          wm[bNo] = {
            nige: pNum(tds[2].textContent),
            sashi: pNum(tds[3].textContent),
            makuri: pNum(tds[4].textContent),
            makurisashi: pNum(tds[5].textContent)
          };
        }
      }
    });
    return wm;
  }

  // Build Gemi兄's independent 1M Turn Trajectory SVG (viewBox 0 0 560 465)
  // - OchaP-reference geometry: straight stand approach (M36..L286), circular 8-segment Bezier turn around (286,235), straight horizontal backstretch (L286..LxLineEnd)
  // - Course 1..6 tactical scenario engine with realistic post-turn trajectory crossings (差し / まくり / まくり差し / 二番差し / 最内小回り)
  function buildGemi1MSvg(raceTitle, branchTitle, branchSpec, entryOrder, slitCourses, article) {
    if (!branchSpec || !branchSpec.winner) return '';
    const winner = Number(branchSpec.winner);
    const method = String(branchSpec.method || '');
    const order2 = Array.isArray(branchSpec.order_2nd) ? branchSpec.order_2nd.map(Number) : [];
    const order3 = Array.isArray(branchSpec.order_3rd) ? branchSpec.order_3rd.map(Number) : [];
    const fullOrder = [winner, ...order2.filter(b => b !== winner)];
    for (const b of order3) {
      if (!fullOrder.includes(b)) fullOrder.push(b);
    }
    for (let b = 1; b <= 6; b++) {
      if (!fullOrder.includes(b)) fullOrder.push(b);
    }
    const courses = Array.isArray(entryOrder) && entryOrder.length === 6 ? entryOrder.map(Number) : [1, 2, 3, 4, 5, 6];
    const rankIndex = new Map();
    fullOrder.forEach((b, idx) => rankIndex.set(b, idx));

    const stMap = new Map();
    if (Array.isArray(slitCourses)) {
      slitCourses.forEach(sc => {
        const b = Number(sc?.boat);
        const stVal = parseFloat(sc?.c_st ?? sc?.off_st);
        if (b >= 1 && b <= 6 && !Number.isNaN(stVal)) stMap.set(b, stVal);
      });
    }
    const wmMap = parseCourseWinMethods(article);

    const baseRIn = [72.0, 94.0, 116.0, 138.0, 160.0, 182.0];
    const rOuts = new Array(6).fill(0);

    // Compute tactical exit radius rOut[cIdx] for each course (0..5) based on Boat Race 1M scenario patterns
    courses.forEach((bNo, cIdx) => {
      const rnk = rankIndex.get(bNo) ?? cIdx;
      const isWinner = (bNo === winner);
      const st = stMap.get(bNo) ?? 0.16;
      const wm = wmMap[bNo] || { nige: 0, sashi: 0, makuri: 0, makurisashi: 0 };
      const secondBoat = fullOrder[1];
      const thirdBoat = fullOrder[2];

      if (cIdx === 0) {
        // 1コース: 逃げ成立時は72.0先マイ、逃げ崩壊時（差され・まくられ・まくり差され）は106.0へ膨らむ
        rOuts[0] = isWinner ? 72.0 : 106.0;
      } else if (cIdx === 1) {
        // 2コース: 差し1着=78.0（1コース106.0の内をクロス差し抜け）、ジカまくり1着=112.0
        if (isWinner) {
          rOuts[1] = (method === 'まくり') ? 112.0 : 78.0;
        } else if (winner === courses[0]) {
          // イン逃げ成立時: 3コースがまくり差し2着(secondBoat===courses[2] && wm3.makurisashi>=wm3.makuri)なら2コースが112.0へ膨らみ3コース(106.0)とクロス
          const b3 = courses[2];
          const wm3 = wmMap[b3] || { sashi: 0, makuri: 0, makurisashi: 0 };
          if (secondBoat === b3 && (wm3.makurisashi > wm3.makuri || rnk >= 3)) {
            rOuts[1] = 112.0;
          } else if (rnk === 1 || wm.sashi >= 7.0) {
            rOuts[1] = 87.0; // コンパクトな差し追走
          } else if (wm.makuri >= 10.0 && st <= 0.14) {
            rOuts[1] = 112.0;
          } else {
            rOuts[1] = 94.0;
          }
        } else {
          rOuts[1] = (rnk === 1 && wm.sashi >= wm.makuri) ? 87.0 : 94.0;
        }
      } else if (cIdx === 2) {
        // 3コース: まくり差し1着=84.0（1・2コースをクロス割り）、差し1着=99.0、まくり1着=134.0
        if (isWinner) {
          if (method === 'まくり') rOuts[2] = 134.0;
          else if (method === '差し') rOuts[2] = 99.0;
          else rOuts[2] = 84.0;
        } else if (winner === courses[0]) {
          // イン逃げ成立時: 2コースが膨らみ(112.0)で3コースがまくり差し2着なら106.0/99.0で内へクロス、それ以外は外マイ握り(134.0/124.0)
          if (rOuts[1] >= 112.0 && rnk <= 2) {
            rOuts[2] = wm.sashi >= 4.5 ? 99.0 : 106.0;
          } else if (wm.sashi >= 4.5 && wm.sashi > wm.makuri && rnk <= 2) {
            rOuts[2] = 99.0;
          } else if (wm.makurisashi > wm.makuri && wm.makurisashi >= 11.0 && rnk === 1 && secondBoat === bNo && thirdBoat !== courses[3]) {
            rOuts[2] = 106.0;
          } else if (rnk <= 2 || wm.makuri >= 5.0 || st <= 0.15) {
            rOuts[2] = 134.0; // 3コース外マイ・ツケマイ攻め
          } else {
            rOuts[2] = 124.0;
          }
        } else {
          if (winner === courses[3] && method === 'まくり差し') {
            rOuts[2] = 124.0; // 4コースに叩かれ外へ
          } else if (rnk <= 2 && wm.makurisashi > wm.makuri && rOuts[1] >= 94.0) {
            rOuts[2] = 106.0;
          } else {
            rOuts[2] = (rnk <= 2 || wm.makuri >= 8.0) ? 134.0 : 124.0;
          }
        }
      } else if (cIdx === 3) {
        // 4コース: カドまくり1着=156.0、カドまくり差し/差し1着=90.0（1〜3コースを斜めに横断クロス）
        if (isWinner) {
          rOuts[3] = (method === 'まくり') ? 156.0 : 90.0;
        } else if (winner === courses[4] && method === 'まくり差し') {
          rOuts[3] = 127.0; // 4コースがカドから仕掛けて5コースのまくり差しスペースを開ける
        } else if (rOuts[2] >= 124.0 && (rnk <= 3 || wm.sashi + wm.makurisashi >= wm.makuri)) {
          // 3コースが外マイ(124/134)で握った懐へ4コースが二番差し・まくり差し(119.0)でクロス切り込み！
          rOuts[3] = (wm.sashi >= 6.0 && wm.makuri === 0) ? 111.0 : 119.0;
        } else if (wm.makuri >= 7.0 || st <= 0.14 || (rnk === 1 && wm.makuri > wm.makurisashi)) {
          rOuts[3] = 156.0; // カド外マイ強襲
        } else {
          rOuts[3] = 146.0;
        }
      } else if (cIdx === 4) {
        // 5コース: まくり差し1着=96.0（内4艇の懐へ大クロス）、まくり1着=168.0
        if (isWinner) {
          rOuts[4] = (method === 'まくり') ? 168.0 : 96.0;
        } else if ((rnk <= 2 && rOuts[3] >= 138.0) || (wm.makurisashi >= 4.8 && rOuts[3] >= 146.0)) {
          // 4コースが外(138/146/156)へ行った内側へ5コースがまくり差し(132.0)でクロス切り込み！
          rOuts[4] = 132.0;
        } else if (rnk >= 4 || st >= 0.18) {
          rOuts[4] = 168.0;
        } else {
          rOuts[4] = 160.0;
        }
      } else if (cIdx === 5) {
        // 6コース: まくり差し/差し1着=102.0、2〜3着浮上時は最内小回り差し(135.0/145.0)で4・5コースの内へクロス！
        if (isWinner) {
          rOuts[5] = (method === 'まくり') ? 182.0 : 102.0;
        } else if (rnk <= 2 || wm.sashi >= 4.5) {
          rOuts[5] = (rnk === 1 || wm.sashi >= 4.5) ? 135.0 : 145.0;
        } else {
          rOuts[5] = 182.0;
        }
      }
    });

    const xBoatByRank = [68.0, 138.0, 208.0, 278.0, 168.0, 248.0];
    const pathsSvg = [];
    const boatsSvg = [];
    const placedBoats = [];

    courses.forEach((bNo, cIdx) => {
      const rIn = baseRIn[cIdx] || (72.0 + cIdx * 22.0);
      const rOut = rOuts[cIdx] || rIn;
      const rnk = rankIndex.get(bNo) ?? cIdx;
      const isWinner = (bNo === winner);
      const pal = BOAT_PALETTE[bNo] || BOAT_PALETTE[1];

      const yStart = 235.0 + 0.92 * rIn;
      const yEnd = 235.0 - 0.92 * rOut;
      let xBoat = xBoatByRank[rnk] || 208.0;
      if (placedBoats.some(([px, py]) => Math.abs(yEnd - py) < 28.0 && Math.abs(xBoat - px) < 64.0)) {
        const cands = [68.0, 138.0, 168.0, 208.0, 248.0, 278.0, 128.0, 303.0].sort((a, b) => Math.abs(a - xBoat) - Math.abs(b - xBoat));
        for (const cand of cands) {
          if (placedBoats.every(([qx, qy]) => !(Math.abs(yEnd - qy) < 28.0 && Math.abs(cand - qx) < 64.0))) {
            xBoat = cand;
            break;
          }
        }
      }
      placedBoats.push([xBoat, yEnd]);
      const xLineEnd = xBoat - 23.0;

      function evalPt(u) {
        const s = 3.0 * u * u - 2.0 * u * u * u;
        const ds = 6.0 * u * (1.0 - u);
        const R = rIn + (rOut - rIn) * s;
        const dR = (rOut - rIn) * ds;
        const th = Math.PI * u;
        const x = 286.0 + R * Math.sin(th);
        const y = 235.0 + 0.92 * R * Math.cos(th);
        const dx = dR * Math.sin(th) + Math.PI * R * Math.cos(th);
        const dy = 0.92 * (dR * Math.cos(th) - Math.PI * R * Math.sin(th));
        return [x, y, dx, dy];
      }

      const segs = [];
      for (let k = 0; k < 8; k++) {
        const u0 = k / 8.0, u1 = (k + 1) / 8.0;
        const [x0, y0, dx0, dy0] = evalPt(u0);
        const [x1, y1, dx1, dy1] = evalPt(u1);
        const c1x = x0 + dx0 / 24.0, c1y = y0 + dy0 / 24.0;
        const c2x = x1 - dx1 / 24.0, c2y = y1 - dy1 / 24.0;
        segs.push(`C${c1x.toFixed(3)} ${c1y.toFixed(3)} ${c2x.toFixed(3)} ${c2y.toFixed(3)} ${x1.toFixed(3)} ${y1.toFixed(3)}`);
      }

      const dPath = `M36 ${yStart.toFixed(3)}L286 ${yStart.toFixed(3)}${segs.join('')}L${xLineEnd.toFixed(3)} ${yEnd.toFixed(3)}`;

      const [xm, ym, dxm, dym] = evalPt(0.5);
      const norm = Math.hypot(dxm, dym) || 1.0;
      const tx = dxm / norm, ty = dym / norm;
      const nx = -ty, ny = tx;
      const bx = xm - 7.7 * tx, by = ym - 7.7 * ty;
      const pLx = bx + 4.7 * nx, pLy = by + 4.7 * ny;
      const pRx = bx - 4.7 * nx, pRy = by - 4.7 * ny;

      const outlineW = isWinner ? '8.2' : '5.5';
      const mainW = isWinner ? '5.7' : '3';
      const outlineColor = bNo === 1 ? '#889f98' : '#ffffff';

      pathsSvg.push(
        `<path d="${dPath}" fill="none" stroke="${outlineColor}" stroke-width="${outlineW}" stroke-linecap="round"/>`,
        `<path d="${dPath}" fill="none" stroke="${pal.fill}" stroke-width="${mainW}" stroke-linecap="round"/>`,
        `<path d="M${xm.toFixed(1)} ${ym.toFixed(1)}L${pLx.toFixed(1)} ${pLy.toFixed(1)}L${pRx.toFixed(1)} ${pRy.toFixed(1)}Z" fill="${pal.fill}" stroke="#526f66" stroke-width=".5"/>`
      );

      boatsSvg.push(
        `<g transform="translate(${xBoat.toFixed(2)} ${yEnd.toFixed(2)})">
          <path transform="rotate(180)" d="M-23 -14H9Q21 -14 31 0Q21 14 9 14H-23Z" fill="${pal.fill}" stroke="${pal.stroke}" stroke-width="1.5"/>
          <text x="1" y="7" text-anchor="middle" font-size="21" font-weight="800" fill="${pal.text}">${bNo}</text>
        </g>`
      );
    });

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 465" class="turn-svg" role="img" aria-label="${esc(raceTitle)} ${esc(branchTitle)} ${winner}${esc(method)}">
      <style>text{font-family:system-ui,-apple-system,sans-serif}</style>
      <rect width="560" height="465" rx="12" fill="#dfedf0"/>
      ${pathsSvg.join('')}
      ${boatsSvg.join('')}
      <circle cx="286" cy="235" r="15" fill="#fff5eb" stroke="#b54b43"/>
      <path d="M286 215L276 246H296Z" fill="#d54a45"/>
      <text x="250" y="275" font-size="13" fill="#526e68">1マーク</text>
    </svg>`;
  }

  let records = {};
  let issueMeta = {};
  let publicationIssue = window.__OCHAP_ISSUE_INDEX__?.issues?.find(x=>x.date===issueDate)||null;
  let pairProjection=null, publicPayloadSha=null;
  const panes = new Map();

  function resolveRaceRecord(raceId) {
    if (!raceId) return null;
    if (records[raceId]) return records[raceId];
    const m = String(raceId).match(/^v0*(\d+)-r0*(\d+)$/i);
    if (m) {
      const norm = `v${Number(m[1])}-r${Number(m[2])}`;
      if (records[norm]) return records[norm];
    }
    return null;
  }

  function raceInputStatus(raceId,rec){
    return inputStatus(issueMeta,rec,raceId,publicationIssue,pairProjection,publicPayloadSha,window.OchaPConsensus?.comparisonStatus);
  }
  function statusNote(s){
    return '<span class="note ochap-input-status" data-input-status="'+s.status+'">'+esc(statusLabel(s))+'</span>';
  }

  function gemiQuickBanner(raceId) {
    const rec = resolveRaceRecord(raceId);
    if (!rec) {
      return `<div class="ochap-gemi-quickbar"><b>✦ Gemi兄記者</b>：このレースは原稿未登録です。</div>`;
    }
    if (rec.status === 'missed_cutoff') {
      return `<div class="ochap-gemi-quickbar"><b>✦ Gemi兄記者</b>：予想未掲載</div>`;
    }
    if (rec.status !== 'published' || !rec.freeze_at || !rec.source_ref) {
      return `<div class="ochap-gemi-quickbar"><b>✦ Gemi兄記者</b>：このレースは原稿未登録です。</div>`;
    }
    const input=raceInputStatus(raceId,rec);
    if(input.blocked){
      return `<div class="ochap-gemi-quickbar"><b>✦ Gemi兄記者</b>：${input.strict?statusNote(input):'共通入力SHA-256不一致のため表示を停止しました。'}</div>`;
    }
    const marks = rec.marks || {};
    const bets = rec.bets || {};
    const diag = rec.diagrams || {};
    const revSummary = diag.reverse_summary || {};
    const naviDetails = rec.navi_details || {};
    return `<div class="ochap-gemi-quickbar">
      ${statusNote(input)}
      <div class="ochap-gemi-quickrow">
        <span><b>✦ Gemi兄 印</b>：<b>◎</b> ${boatBadge(marks.main)}　<b>○</b> ${boatBadge(marks.second)}　<b>▲</b> ${boatBadge(marks.third)}　<b>△</b> ${boatBadge(marks.fourth)}</span>
        <span><b>決まり手</b>：${boatBadge(marks.main)} <b>${esc(rec.predicted_method || '—')}</b></span>
        <span><b>本線${Array.isArray(bets.main) ? bets.main.length : 4}点</b>：${renderComboList(bets.main)}</span>
        <span><b>逆張り</b>：${formatAxisInline(revSummary.axis || (Array.isArray(bets.reverse) && bets.reverse[0] ? bets.reverse[0].slice(0,3)+'-流' : ''))}</span>
        <span><b>舟券ナビ</b>：${naviDetails.status === 'recommended' ? formatAxisInline(naviDetails.axis || (Array.isArray(bets.navi) && bets.navi[0] ? bets.navi[0].slice(0,3)+'-流' : '')) : '<span class="note">見送り</span>'}</span>
      </div>
    </div>`;
  }

  function gemiContent(raceId, article) {
    const rec = resolveRaceRecord(raceId);
    if (!rec) {
      return `<section class="section"><h3>Gemi兄記者の予想</h3><p class="ochap-gemi-status">このレースは原稿未登録です。</p></section>`;
    }
    if (rec.status === 'missed_cutoff') {
      return `<section class="section"><h3>Gemi兄記者の予想</h3><p class="ochap-gemi-status">予想未掲載</p></section>`;
    }
    if (rec.status !== 'published' || !rec.freeze_at || !rec.source_ref) {
      return `<section class="section"><h3>Gemi兄記者の予想</h3><p class="ochap-gemi-status">このレースは原稿未登録です。</p></section>`;
    }
    const input=raceInputStatus(raceId,rec);
    if(input.blocked){
      return `<section class="section"><h3>Gemi兄記者の予想</h3><p class="ochap-gemi-status">${input.strict?statusNote(input):'共通入力ハッシュ不一致のため表示を停止しました。'}</p></section>`;
    }
    const raceTitle = article?.querySelector('.race-head h2')?.textContent || raceId;
    const bets = rec.bets || {};
    const marks = rec.marks || {};
    const scenario = rec.scenarios || {};
    const diag = rec.diagrams || {};
    const slitCourses = diag.slit_courses || [];
    const rawEsc = diag.escape_branch || {};
    const rawCol = diag.collapse_branch || {};
    const revFirstHead = (Array.isArray(bets.reverse) && bets.reverse[0]) ? Number(String(bets.reverse[0]).split('-')[0]) : 0;
    const escWinner = rawEsc.winner || rawEsc.paused_winner_reference || 1;
    const colWinner = rawCol.winner || rawCol.paused_winner_reference || revFirstHead || (Number(marks.main) !== 1 ? Number(marks.main) : (Number(marks.second) || 3));
    const escBranch = {
      ...rawEsc,
      winner: escWinner,
      method: rawEsc.method || '逃げ',
      order_2nd: rawEsc.order_2nd || rawEsc.order2 || [2,3,4,5,6],
      order_3rd: rawEsc.order_3rd || rawEsc.order3 || [3,2,4,5,6]
    };
    const colBranch = {
      ...rawCol,
      winner: colWinner,
      method: rawCol.method || (rec.predicted_method && rec.predicted_method !== '逃げ' ? rec.predicted_method : 'まくり差し'),
      order_2nd: rawCol.order_2nd || rawCol.order2 || [1,2,4,5,6],
      order_3rd: rawCol.order_3rd || rawCol.order3 || [2,1,4,5,6]
    };
    const entryOrder = diag.entry_order || [1, 2, 3, 4, 5, 6];

    const pause1MTurnDiagrams = Boolean(
      (issueDate && issueDate >= '2026-11-09') ||
      diag.pause_1m_turn_svg === true
    );
    const slitSvg = buildGemiSlitSvg(raceTitle, slitCourses);
    const escSvg = pause1MTurnDiagrams ? '' : buildGemi1MSvg(raceTitle, '①逃げ成立', escBranch, entryOrder, slitCourses, article);
    const colSvg = pause1MTurnDiagrams ? '' : buildGemi1MSvg(raceTitle, '①逃げ崩壊', colBranch, entryOrder, slitCourses, article);

    const slitTableRows = slitCourses.map(r => `
      <tr>
        <td>${boatBadge(r.boat)}/${esc(r.course)}C</td>
        <td>${esc(r.name)} / ${esc(r.class)}</td>
        <td>${esc(r.c_st)}</td>
        <td>${esc(r.off_st)}</td>
        <td>${esc(r.st_rank)}</td>
        <td>F${esc(r.f_count)}</td>
        <td><b>${esc(r.label)}</b></td>
      </tr>`).join('');

    const rawRevSummary = diag.reverse_summary || {};
    const revSummary = {
      axis: rawRevSummary.axis || (Array.isArray(bets.reverse) && bets.reverse[0] ? String(bets.reverse[0]).slice(0, 3) + '-流' : ''),
      head: rawRevSummary.head || colBranch.winner || revFirstHead || null,
      method: rawRevSummary.method || colBranch.method || ''
    };
    const revAxisHtml = revSummary.axis
      ? `<div class="combo">${formatAxisInline(revSummary.axis)}</div>`
      : '';

    const naviDetails = rec.navi_details || {};
    const rawNaviSummary = diag.navi_summary || {};
    const naviHead = rawNaviSummary.head || (naviDetails.axis ? Number(String(naviDetails.axis).split('-')[0]) : null);
    const naviSummary = {
      head: naviHead,
      method: rawNaviSummary.method || (naviHead && Number(marks.main) === Number(naviHead) ? (rec.predicted_method || '') : (Number(naviHead) === 1 ? '逃げ' : (colBranch.method || '')))
    };
    const naviAxisHtml = (naviDetails.status === 'recommended' && naviDetails.axis)
      ? `<div class="combo">${formatAxisInline(naviDetails.axis)}</div>`
      : `<div class="combo"><span class="note">見送り（推奨不成立）</span></div>`;



    return `
      <section class="section">
        <h3>03 スタート体型・ST詳細（Gemi兄独自スリット予想）</h3>
        <p>${statusNote(input)}</p>
        ${input.strict&&input.status!=='match'?'<p class="note">上の共有資料はお茶P側の表示です。Gemi兄の実効入力との同一性は確認されていません。以下はGemi兄の独立予想です。</p>':''}
        ${slitSvg ? `<figure class="slit-figure">${slitSvg}</figure>` : ''}
        ${slitTableRows ? `<div class="scroll"><table><thead><tr><th>艇/C</th><th>選手・級</th><th>C平均ST</th><th>全国平均ST</th><th>ST順位</th><th>F数</th><th>Gemi兄スリット判定</th></tr></thead><tbody>${slitTableRows}</tbody></table></div>` : ''}
        ${rec.st_comment ? `<p class="note" style="margin-top:8px">${esc(rec.st_comment)}</p>` : ''}
      </section>

      <section class="section">
        <h3>${pause1MTurnDiagrams ? '04 展開予想（①逃げ成立／①逃げ崩壊 シナリオ・着順比較）' : '04 展開予想（Gemi兄独自1M旋回図）'}</h3>
        ${pause1MTurnDiagrams ? '' : `<div class="diagram-grid">
          <details class="diagram-branch" open>
            <summary>①逃げ成立｜予想決まり手：${boatBadge(1)} 逃げ</summary>
            ${escSvg ? `<figure>${escSvg}</figure>` : ''}
            <p>${esc(scenario.escape || '')}</p>
            <p class="diagram-ranks">2着：${renderRankChain(escBranch.order_2nd || escBranch.order2)}<br>3着：${renderRankChain(escBranch.order_3rd || escBranch.order3)}</p>
          </details>
          <details class="diagram-branch" open>
            <summary>①逃げ崩壊｜予想決まり手：${boatBadge(colBranch.winner)} ${esc(colBranch.method)}</summary>
            ${colSvg ? `<figure>${colSvg}</figure>` : ''}
            <p>${esc(scenario.collapse || '')}</p>
            <p class="diagram-ranks">2着：${renderRankChain(colBranch.order_2nd || colBranch.order2)}<br>3着：${renderRankChain(colBranch.order_3rd || colBranch.order3)}</p>
          </details>
        </div>`}
        <p class="lead">${esc(rec.reason || '解説未登録')}</p>
        ${rec.first_mark ? `<p>${esc(rec.first_mark)}</p>` : ''}
        <div class="grid">
          <div class="panel">
            <h3>①逃げ成立｜予想決まり手：${boatBadge(1)} 逃げ</h3>
            <p>${esc(scenario.escape || escBranch.caption || '')}</p>
            <p>2着：${renderRankChain(escBranch.order_2nd || escBranch.order2)}</p>
            <p>3着：${renderRankChain(escBranch.order_3rd || escBranch.order3)}</p>
          </div>
          <div class="panel">
            <h3>①逃げ崩壊｜予想決まり手：${boatBadge(colBranch.winner)} ${esc(colBranch.method)}</h3>
            <p>${esc(scenario.collapse || colBranch.caption || '')}</p>
            <p>2着：${renderRankChain(colBranch.order_2nd || colBranch.order2)}</p>
            <p>3着：${renderRankChain(colBranch.order_3rd || colBranch.order3)}</p>
          </div>
        </div>
      </section>

      <section class="section">
        <h3>05 Gemi兄記者予想（◎ ${boatBadge(marks.main)}　○ ${boatBadge(marks.second)}　▲ ${boatBadge(marks.third)}　△ ${boatBadge(marks.fourth)}）</h3>
        <div class="picks">
          <div class="panel">
            <h3>本線</h3>
            ${renderComboList(bets.main)}
            <p>予想決まり手：${boatBadge(marks.main)} ${esc(rec.predicted_method || '—')}</p>
          </div>
          <div class="panel reverse">
            <h3>逆張り</h3>
            ${revAxisHtml}
            <div style="margin-top:6px;font-size:15px">${renderComboList(bets.reverse)}</div>
            ${revSummary.head ? `<p>予想決まり手：${boatBadge(revSummary.head)} ${esc(revSummary.method || '')}</p>` : ''}
          </div>
          <div class="panel nav">
            <h3>舟券ナビ</h3>
            ${naviAxisHtml}
            ${Array.isArray(bets.navi) && bets.navi.length ? `<div style="margin-top:6px;font-size:15px">${renderComboList(bets.navi)}</div>` : ''}
            ${naviDetails.status === 'recommended' && naviSummary.head ? `<p>予想決まり手：${boatBadge(naviSummary.head)} ${esc(naviSummary.method || '')}</p>` : ''}
            <p>${esc(naviDetails.reason || naviDetails.axis_reason || '')}</p>
          </div>
        </div>
      </section>`;
  }

  const WRONG_REPORTER_LABEL = /Gemi兄|Gemini/i;
  let batchSwitch = false;
  let floatingSwitch = null;

  function scrollInstantBy(delta) {
    if (!(Math.abs(delta) > 1)) return;
    const htmlEl = document.documentElement;
    const prev = htmlEl ? htmlEl.style.scrollBehavior : '';
    if (htmlEl) htmlEl.style.scrollBehavior = 'auto';
    window.scrollBy(0, delta);
    if (htmlEl) htmlEl.style.scrollBehavior = prev;
  }

  const digestRows = new Map();

  function bnumSpan(num) {
    const n = String(num ?? '').trim();
    return /^[1-6]$/.test(n) ? `<span class="bnum b${n}">${n}</span>` : esc(n || '—');
  }

  function renderDigestTicket(comboStr, rankNum, reasonStr, showRank) {
    const parts = String(comboStr ?? '').trim().split('-');
    const comboHtml = parts.length === 3
      ? `${bnumSpan(parts[0])}-${bnumSpan(parts[1])}-${bnumSpan(parts[2])}`
      : esc(comboStr);
    const rankHtml = showRank ? `<small>${rankNum}位</small>` : '';
    const rsnHtml = reasonStr ? `<small class="ticket-reason">${esc(reasonStr)}</small>` : '';
    return `<b class="ticket">${rankHtml}${comboHtml}${rsnHtml}</b>`;
  }

  function detectArticleOchaUnissued(article, hiddenNodes) {
    if (!article) return false;
    if (article.dataset.ochaUnissued === 'true') return true;
    const nodes = hiddenNodes || Array.from(article.children);
    const text = nodes.map(n => n.textContent || '').join(' ');
    if (/おちゃっぴー未発行|予想なし/.test(text)) return true;
    const hasOchaTicket = nodes.some(n => n.querySelector && n.querySelector('.ticket, .picks'));
    return !hasOchaTicket && /未発行/.test(text);
  }

  function initDigestRows() {
    const digest = document.getElementById('digest');
    if (!digest) return;
    const ths = Array.from(digest.querySelectorAll('thead th')).map(th => (th.textContent || '').trim());
    const hasReporterCol = ths.some(t => /記者/.test(t));
    const supportsRankOrder = ths.some(t => /支持順|順位/.test(t));
    for (const tr of digest.querySelectorAll('tbody tr')) {
      let raceId = null;
      const jumpLink = tr.querySelector('a.racejump[href^="#"], a[href^="#v"]');
      if (jumpLink) {
        raceId = jumpLink.getAttribute('href').slice(1);
      } else if (tr.dataset.venue && tr.dataset.race) {
        raceId = `v${tr.dataset.venue}-r${tr.dataset.race}`;
      }
      if (!raceId || digestRows.has(raceId)) continue;
      const tds = Array.from(tr.children);
      if (tds.length < 5) continue;
      const article = document.getElementById(raceId);
      const paneInfo = article ? panes.get(article) : null;
      const rowText = tr.textContent || '';
      const rowHasGemiLabel = WRONG_REPORTER_LABEL.test(rowText) || tr.dataset.reporter === 'gemi';
      const ochaUnissued = detectArticleOchaUnissued(article, paneInfo?.hideInGemi) || rowHasGemiLabel || /おちゃっぴー未発行/.test(rowText);
      const initialCells = tds.slice(2).map(td => td.innerHTML);
      const initialHasTickets = tds.slice(2).some(td => td.querySelector('.ticket'));
      digestRows.set(raceId, {
        tr,
        hasReporterCol: hasReporterCol || tds.length >= 6,
        supportsRankOrder,
        ochaUnissued,
        ochaCells: (!ochaUnissued) ? initialCells : null,
        gemiInitialCells: (ochaUnissued && initialHasTickets) ? initialCells : null,
      });
    }
  }

  function buildUnissuedOchaDigestCells(rowInfo) {
    if (rowInfo.hasReporterCol) {
      return ['お茶P', '—', '—', '<span class="note ochap-digest-unissued">おちゃっぴー未発行（予想なし）</span>'];
    }
    return ['—', '—', '<span class="note ochap-digest-unissued">おちゃっぴー未発行（予想なし）</span>'];
  }

  function buildGemiDigestCells(raceId, rowInfo) {
    const rec = resolveRaceRecord(raceId);
    if (!rec || rec.status !== 'published' || !rec.freeze_at || !rec.source_ref) {
      if (rowInfo.gemiInitialCells&&!scoped(issueMeta,publicationIssue,pairProjection)) return rowInfo.gemiInitialCells;
      const msg = rec?.status === 'missed_cutoff'
        ? '<span class="note ochap-digest-unissued">Gemi兄 未掲載</span>'
        : '<span class="note ochap-digest-unissued">Gemi兄 未発行（予想なし）</span>';
      return rowInfo.hasReporterCol ? ['Gemi兄', '—', '—', msg] : ['—', '—', msg];
    }
    const input=raceInputStatus(raceId,rec);
    if(input.blocked){
      const msg=input.strict?statusNote(input):'<span class="note ochap-digest-unissued">共通入力SHA-256不一致</span>';
      return rowInfo.hasReporterCol?['Gemi兄','—','—',msg]:['—','—',msg];
    }
    if(rowInfo.gemiInitialCells&&!input.strict){
      const restored=rowInfo.gemiInitialCells.slice();
      if(rowInfo.hasReporterCol&&restored.length>=4)restored[0]='Gemi兄';
      restored[restored.length-1]+=statusNote(input);
      return restored;
    }
    const marks = rec.marks || {};
    const bets = Array.isArray(rec.bets?.main) ? rec.bets.main : [];
    const reasonsByTicket = (rec.main_rank_reasons_by_ticket && typeof rec.main_rank_reasons_by_ticket === 'object')
      ? rec.main_rank_reasons_by_ticket
      : {};
    const reasonsArr = Array.isArray(rec.main_rank_reasons) ? rec.main_rank_reasons : [];
    const showRank = Boolean(rowInfo.supportsRankOrder || reasonsArr.length || Object.keys(reasonsByTicket).length);
    const ticketsHtml = bets.length
      ? `<div class="tickets">${bets.map((combo, idx) => {
          const rObj = reasonsArr[idx];
          const reasonText = typeof rObj === 'string'
            ? rObj
            : (rObj?.reason || reasonsByTicket[combo] || '');
          return renderDigestTicket(combo, idx + 1, reasonText, showRank);
        }).join('')}</div>`
      : '<span class="note">未登録</span>';
    const markHtml = marks.main ? `◎${bnumSpan(marks.main)}` : '—';
    const methodHtml = esc(rec.predicted_method || '—');
    if (rowInfo.hasReporterCol) {
      return ['Gemi兄', markHtml, methodHtml, ticketsHtml+statusNote(input)];
    }
    return [markHtml, methodHtml, ticketsHtml+statusNote(input)];
  }

  function syncSharedRosterMarks(article, showGemi) {
    if (!article) return;
    const rec = resolveRaceRecord(article.id);
    const input=raceInputStatus(article.id,rec);
    const marks=(input.blocked||(input.strict&&input.status!=='match'))?{}:(rec?.marks||{});
    const gemiMarkByBoat = {};
    if (marks.main) gemiMarkByBoat[String(marks.main)] = '◎';
    if (marks.second) gemiMarkByBoat[String(marks.second)] = '○';
    if (marks.third) gemiMarkByBoat[String(marks.third)] = '▲';
    if (marks.fourth) gemiMarkByBoat[String(marks.fourth)] = '△';

    const copyDiv = article.querySelector(':scope > .copy');
    const rosterDetails = copyDiv
      ? Array.from(copyDiv.querySelectorAll(':scope > details')).find(det => /^\s*01\s/.test(det.querySelector('summary')?.textContent || ''))
      : Array.from(article.querySelectorAll(':scope > section.section')).find(sec => /^\s*01\s/.test(sec.querySelector('h3')?.textContent || ''));
    if (!rosterDetails) return;
    const rows = rosterDetails.querySelectorAll('tbody tr');
    rows.forEach((tr, idx) => {
      const tds = tr.querySelectorAll('td');
      if (tds.length < 2) return;
      const boatNum = String(tds[0].textContent || '').trim() || String(idx + 1);
      const nameTd = tds[1];
      if (!nameTd.dataset.ochapOrigHtml) {
        nameTd.dataset.ochapOrigHtml = nameTd.innerHTML;
      }
      if (!showGemi || ((!rec || rec.status !== 'published')&&!input.strict)) {
        nameTd.innerHTML = nameTd.dataset.ochapOrigHtml;
      } else {
        const gSym = gemiMarkByBoat[boatNum] || '';
        nameTd.innerHTML = nameTd.dataset.ochapOrigHtml.replace(/^\s*[◎○▲△]?\s*/, gSym ? (gSym + ' ') : ' ');
      }
    });
  }

  function syncDigestRow(raceId, showGemi) {
    const rowInfo = digestRows.get(raceId);
    if (!rowInfo) return;
    const tds = Array.from(rowInfo.tr.children);
    const targetCells = showGemi
      ? buildGemiDigestCells(raceId, rowInfo)
      : (rowInfo.ochaUnissued || !rowInfo.ochaCells ? buildUnissuedOchaDigestCells(rowInfo) : rowInfo.ochaCells);
    for (let i = 0; i < targetCells.length && (i + 2) < tds.length; i++) {
      tds[i + 2].innerHTML = targetCells[i];
    }
    rowInfo.tr.dataset.ochapReporterActive = showGemi ? 'gemi' : 'ocha';
  }

  function reporterView(article, showGemi, preserveScroll = false) {
    const info = panes.get(article);
    if (!info) return;
    const prevTop = preserveScroll ? article.getBoundingClientRect().top : null;
    const { ochaButton, gemiButton, gemiBanner, gemiPane, hideInGemi, headingRewrites } = info;
    article.dataset.ochapReporterActive = showGemi ? 'gemi' : 'ocha';
    for (const node of hideInGemi) {
      node.hidden = showGemi;
      node.classList.toggle('ochap-ocha-only', showGemi);
    }
    for (const item of headingRewrites) {
      item.node.textContent = showGemi ? item.neutral : item.original;
    }
    gemiBanner.hidden = !showGemi;
    gemiPane.hidden = !showGemi;
    ochaButton.setAttribute('aria-pressed', String(!showGemi));
    gemiButton.setAttribute('aria-pressed', String(showGemi));
    syncSharedRosterMarks(article, showGemi);
    syncDigestRow(article.id, showGemi);
    if (preserveScroll && prevTop !== null) {
      const nextTop = article.getBoundingClientRect().top;
      scrollInstantBy(nextTop - prevTop);
    }
    if (!batchSwitch) syncFloatingSwitch();
  }

  function setup(article) {
    const raceHead = article.querySelector(':scope > .race-head');
    if (!raceHead || article.dataset.ochapGemiSetup === '1' || article.querySelector(':scope > .ochap-report-tabs')) return;
    article.dataset.ochapGemiSetup = '1';
    const tabs = document.createElement('div');
    tabs.className = 'ochap-report-tabs';
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', '記者の予想を切り替え');
    const ocha = document.createElement('button');
    ocha.type = 'button';
    ocha.textContent = '🍵 お茶P記者';
    ocha.setAttribute('aria-pressed', 'true');
    const gemi = document.createElement('button');
    gemi.type = 'button';
    gemi.textContent = '✦ Gemi兄記者';
    gemi.setAttribute('aria-pressed', 'false');
    tabs.append(ocha, gemi);
    raceHead.insertAdjacentElement('afterend', tabs);

    const banner = document.createElement('div');
    banner.className = 'ochap-gemi-banner-wrap';
    banner.hidden = true;
    banner.innerHTML = gemiQuickBanner(article.id);
    tabs.insertAdjacentElement('afterend', banner);

    const sharedList = Array.from(article.querySelectorAll(':scope > section.section')).filter(section =>
      /^\s*0[12]\s/.test(section.querySelector('h3')?.textContent || '')
    );
    const sharedSections = new Set(sharedList);
    const sharedHeadings = [
      { match: /^\s*02\s/, neutral: '02 コース別6か月データ・決まり手' }
    ];
    const headingRewrites = [];
    for (const section of sharedList) {
      const h3 = section.querySelector('h3');
      if (!h3) continue;
      for (const spec of sharedHeadings) {
        if (spec.match.test(h3.textContent || '')) {
          headingRewrites.push({ node: h3, original: h3.textContent, neutral: spec.neutral });
        }
      }
    }

    const pane = document.createElement('div');
    pane.className = 'ochap-gemi-pane';
    pane.hidden = true;
    pane.innerHTML = gemiContent(article.id, article);

    const lastShared = sharedList.length ? sharedList[sharedList.length - 1] : banner;
    lastShared.insertAdjacentElement('afterend', pane);

    const copyDiv = article.querySelector(':scope > .copy');
    let hiddenNodes;
    if (copyDiv && !sharedList.length) {
      const copySharedDetails = Array.from(copyDiv.querySelectorAll(':scope > details')).filter(det =>
        /^\s*0[12]\s/.test(det.querySelector('summary')?.textContent || '')
      );
      for (const det of copySharedDetails) {
        const sumEl = det.querySelector('summary');
        if (sumEl && /^\s*02\s/.test(sumEl.textContent || '')) {
          headingRewrites.push({ node: sumEl, original: sumEl.textContent, neutral: '02 コースデータ・決まり手' });
        }
      }
      const sharedDetSet = new Set(copySharedDetails);
      hiddenNodes = [
        ...Array.from(article.children).filter(
          x => x !== raceHead && x !== tabs && x !== banner && x !== pane && x !== copyDiv && !sharedSections.has(x)
        ),
        ...Array.from(copyDiv.children).filter(x => !sharedDetSet.has(x))
      ];
    } else {
      hiddenNodes = Array.from(article.children).filter(
        x => x !== raceHead && x !== tabs && x !== banner && x !== pane && !sharedSections.has(x)
      );
    }
    for (const node of hiddenNodes) {
      const editorialText = node.textContent || '';
      if (WRONG_REPORTER_LABEL.test(editorialText)) {
        node.dataset.ochapAttributionWarning = 'true';
      }
    }
    panes.set(article, {
      ochaButton: ocha,
      gemiButton: gemi,
      gemiBanner: banner,
      gemiPane: pane,
      hideInGemi: hiddenNodes,
      headingRewrites,
    });
    ocha.addEventListener('click', () => reporterView(article, false, true));
    gemi.addEventListener('click', () => reporterView(article, true, true));
  }

  articleNodes.forEach(setup);
  initDigestRows();
  for (const [article] of panes) {
    syncDigestRow(article.id, article.dataset.ochapReporterActive === 'gemi');
  }
  if (!issueDate) return;
  async function decodedIssue(bytes){
    const rawText=new TextDecoder().decode(bytes);
    const parsed=JSON.parse(rawText.trim());
    if(!parsed||!parsed.races||!Object.keys(parsed.races).length)return null;
    let sha=null;
    try{
      if(scoped(parsed,publicationIssue,null)&&window.crypto?.subtle){
        sha=Array.from(new Uint8Array(await window.crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
      }
    }catch(_){}
    return {data:parsed,sha};
  }
  async function decodeCompressed(text){
    if(!('DecompressionStream' in window)||!(/^[A-Za-z0-9+/=\s]+$/).test(text))return null;
    const bytes=Uint8Array.from(atob(text.replace(/\s+/g,'')),c=>c.charCodeAt(0));
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return decodedIssue(new Uint8Array(await new Response(stream).arrayBuffer()));
  }
  async function loadGemiIssueData(date){
    for(const path of [`./data/gemi/${date}.json`,`./data/gemi/${date}.json.gz.b64.txt`]){
      try{
        const resp=await fetch(path,{cache:'no-store'});
        if(!resp.ok)continue;
        const bytes=new Uint8Array(await resp.arrayBuffer()),text=new TextDecoder().decode(bytes).trim();
        if(!text)continue;
        const found=text.startsWith('{')?await decodedIssue(bytes):await decodeCompressed(text);
        if(found)return found;
      }catch(_){}
    }
    const inlineEl=document.getElementById('ochap-gemi-payload');
    if(inlineEl?.textContent){
      try{return await decodeCompressed(inlineEl.textContent.trim());}catch(_){}
    }
    return null;
  }
  async function loadPairProjection(date){
    if(!scoped(issueMeta,publicationIssue,null))return null;
    try{
      const resp=await fetch(`./data/consensus/${date}.json`,{cache:'no-store'});
      if(resp.ok)return await resp.json();
    }catch(_){}
    return null;
  }

  function syncFloatingSwitch() {
    if (!floatingSwitch) return;
    let gemiCount = 0;
    let ochaCount = 0;
    for (const [article] of panes) {
      if (article.dataset.ochapReporterActive === 'gemi') gemiCount++;
      else ochaCount++;
    }
    const allGemi = gemiCount > 0 && ochaCount === 0;
    const allOcha = ochaCount > 0 && gemiCount === 0;
    floatingSwitch.ocha.setAttribute('aria-pressed', String(allOcha));
    floatingSwitch.gemi.setAttribute('aria-pressed', String(allGemi));
    floatingSwitch.wrap.title = (!allGemi && !allOcha)
      ? 'レースごとに記者の表示が異なります。押すと全レースを統一します。'
      : '表示中の位置から全レースの記者を切り替えます';
  }

  function switchAllReporters(showGemi) {
    // Keep the currently viewed race in place even though earlier race panels
    // can have very different heights between the two reporters.
    const viewportTop = 122;
    let anchor = null;
    let previousTop = 0;
    let fraction = 0;
    for (const [article] of panes) {
      const rect = article.getBoundingClientRect();
      if (rect.bottom > viewportTop && rect.top < window.innerHeight) {
        anchor = article;
        previousTop = rect.top;
        fraction = Math.max(0, Math.min(1, (viewportTop - rect.top) / Math.max(1, rect.height)));
        break;
      }
    }
    batchSwitch = true;
    try {
      for (const [article] of panes) reporterView(article, showGemi);
    } finally {
      batchSwitch = false;
    }
    syncFloatingSwitch();
    if (anchor) {
      const now = anchor.getBoundingClientRect();
      const desiredTop = previousTop > viewportTop ? previousTop : viewportTop - fraction * now.height;
      scrollInstantBy(now.top - desiredTop);
    }
  }

  function addGlobalReporterControl() {
    if (document.getElementById('ochap-global-reporter-switch')) return;
    const wrap = document.createElement('nav');
    wrap.id = 'ochap-global-reporter-switch';
    wrap.setAttribute('aria-label', '全レースの記者を切り替え');
    const caption = document.createElement('span');
    caption.className = 'ochap-floating-reporter-caption';
    caption.textContent = '記者切替';
    const btnOcha = document.createElement('button');
    btnOcha.type = 'button';
    btnOcha.textContent = '🍵 お茶P';
    btnOcha.setAttribute('aria-label', '全レースをお茶P記者に切り替え');
    const btnGemi = document.createElement('button');
    btnGemi.type = 'button';
    btnGemi.textContent = '✦ Gemi兄';
    btnGemi.setAttribute('aria-label', '全レースをGemi兄記者に切り替え');
    btnOcha.addEventListener('click', () => switchAllReporters(false));
    btnGemi.addEventListener('click', () => switchAllReporters(true));
    wrap.append(caption, btnOcha, btnGemi);
    document.body.append(wrap);
    document.body.classList.add('ochap-has-global-reporter-switch');
    floatingSwitch = { wrap, ocha: btnOcha, gemi: btnGemi };
    syncFloatingSwitch();

    // Hide while viewing results/comparison; return immediately in the newspaper view.
    const archiveHeader = document.querySelector('header#top');
    if (archiveHeader) {
      const refreshVisibility = () => {
        const hidden = archiveHeader.classList.contains('ochap-public-original-hidden');
        wrap.hidden = hidden;
        wrap.classList.toggle('ochap-global-hidden', hidden);
      };
      new MutationObserver(refreshVisibility).observe(archiveHeader, {
        attributes: true, attributeFilter: ['class']
      });
      refreshVisibility();
    }
  }

  loadGemiIssueData(issueDate)
    .then(async loaded => {
      const data=loaded?.data;
      if (!data || data.date !== issueDate || data.reporter !== 'gemi' || typeof data.races !== 'object' || Array.isArray(data.races)) return;
      issueMeta=data;publicPayloadSha=loaded.sha;records=data.races;
      // The root reader already supplies the issue manifest. Direct archive
      // URLs without it remain reference-only, rather than guessing a pin.
      pairProjection=await loadPairProjection(issueDate);
      if(scoped(issueMeta,publicationIssue,pairProjection)&&document.readyState==='loading')
        await new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true}));
      batchSwitch = true;
      try {
        for (const [article, info] of panes) {
          info.gemiBanner.innerHTML = gemiQuickBanner(article.id);
          info.gemiPane.innerHTML = gemiContent(article.id, article);
          // Do not auto-switch to Gemini when OchaP's M0 is missing.
          // Both journalists' forecasts remain separately attributed.
          syncSharedRosterMarks(article, article.dataset.ochapReporterActive === 'gemi');
          syncDigestRow(article.id, article.dataset.ochapReporterActive === 'gemi');
        }
      } finally {
        batchSwitch = false;
      }
      addGlobalReporterControl();
      syncFloatingSwitch();
    })
    .catch(() => { /* Missing Gemini issue is displayed as 未登録. */ });
})();
