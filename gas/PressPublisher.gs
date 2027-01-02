/**
 * OchaP Press: Google Drive -> GitHub Pages (`saktaksaktak-art/ochap-press`) Auto-Publisher
 * Version: v1.6.3 (2026-11-18: current issue sync, idempotent publication, verified timing, Drive receipt & GitHub->Drive consensus mirror)
 *
 * Purpose:
 *   1. Automatically discovers dates in `05_HP共有データ` (`1RXzB7HRUvsRfKQIQAgPkk7WNjDeQ5Ndb`) from EITHER:
 *      - `ochap_press_YYYY-MM-DD.html`, OR
 *      - `gemi_public_YYYY-MM-DD.json` / `YYYY-MM-DD.json.gz.b64.txt` / `YYYY-MM-DD.json.gz`
 *   2. Preserves any existing `archives/YYYY-MM-DD.html.gz.b64.txt` on GitHub (`HTML_CHANGE_CONTROL.md` compliant).
 *   3. Publishes issue data only; shared display assets use the editorial release route.
 *   4. Auto-builds `data/consensus/YYYY-MM-DD.json` (`consensus_YYYY-MM-DD.json`) from EITHER:
 *      - `OchaP_predictions_YYYYMMDD_M0_v1.json` in Drive (`05_HP共有データ`), OR
 *      - The gunzipped GitHub newspaper HTML (`b.rawHtml`) + `gemi_public_YYYY-MM-DD.json` when OchaP published directly to GitHub without placing `OchaP_predictions_YYYYMMDD_M0_v1.json` on Drive,
 *      while enforcing `pair_timing_eligible` per race deadline vs first publication timestamp.
 */

var OCHAP_PRESS_PUBLISHER_CFG = Object.freeze({
  version: '1.6.3',
  owner: 'saktaksaktak-art',
  repo: 'ochap-press',
  branch: 'main',
  pressDriveFolderId: '1RXzB7HRUvsRfKQIQAgPkk7WNjDeQ5Ndb',
  receiptPrefix: 'ochap_github_pages_publish_receipt_',
  receiptSchema: 'ochap.press.github_pages_publish_receipt.v1',
  knownIssues: Object.freeze({
    '2026-11-06': Object.freeze({
      date: '2026-11-06',
      label: '2026-11-06（金）全国13場・156R【両記者M0予想・予想一致レース・艇番カラー】',
      htmlFileId: '1z7q-YV3iCgC-C7MFnvZHEOhrAUGaMTqn',
      htmlGzB64FileId: '11swgw1YKOYzsAIi4M7AGcKCRrlQ9yOZN',
      gemiGzB64FileId: '1iez0JYmNG36k54ldf2__1W5z8Alz_UeZ',
      gemiPublicJsonFileId: '1sDuvqPB8Sbil3eRew6Hg20GfTLXld8gL',
      consensusJsonFileId: '1nSUprK2VwEw8utFzv_Lt6dC8M2_hrl-2',
      ochapStatus: 'live_m0_pre_deadline',
      gemiStatus: 'live_m0_pre_deadline'
    }),
    '2026-11-07': Object.freeze({
      date: '2026-11-07',
      label: '2026-11-07（土）全国11場・132R【Gemi兄M0予想・全国/当地/G1コース成績・艇番カラー】',
      htmlFileId: '1WaIpTVcREJCYWO4siSOFh_FOng2vROY-',
      htmlGzB64FileId: '1W1zxfk5S87H6VBHAKhzA0AOcLYMcsIpy',
      gemiGzB64FileId: '1U5h9FUg8PQnMDRoMKUxqdgfftRjvUoR1',
      gemiPublicJsonFileId: '1kD0hNaWF-jbJmjVoRZKLRbBYZ9UOAyqd',
      consensusJsonFileId: null,
      ochapStatus: 'missing_official_m0',
      gemiStatus: 'live_m0_pre_deadline'
    }),
    '2026-11-17': Object.freeze({
      date: '2026-11-17',
      label: '2026-11-17（火）全国11場・132R',
      htmlFileId: null,
      htmlGzB64FileId: null,
      gemiGzB64FileId: '1DhuQIhhqwNZmc_5FOmNHa5Kbx6fbUSGz',
      gemiPublicJsonFileId: '13GyvGHVV0Wfm2WQe7w1xjNzkHOgMbLhc',
      consensusJsonFileId: null,
      ochapStatus: 'published_original_preserved',
      gemiStatus: 'live_m0_pre_deadline'
    })
  })
});

function OCHAP_PRESS_PUBLISH_20261117_NOW() {
  return OCHAP_PRESS_GITHUB_PUBLISH_TICK(['2026-11-16', '2026-11-17'], true);
}

function OCHAP_PRESS_PUBLISH_20261106_AND_20261107_NOW() {
  return OCHAP_PRESS_GITHUB_PUBLISH_TICK(['2026-11-06', '2026-11-07'], true);
}

function OCHAP_PRESS_GITHUB_PUBLISH_TICK(explicitDates, forcePublish) {
  if (explicitDates && explicitDates.triggerUid && typeof OCHAP_M0_HANDOFF_TICK_ === 'function') {
    try {
      OCHAP_M0_HANDOFF_TICK_();
    } catch (handoffError) {
      console.log('M0_HANDOFF_FAILED: ' + String(handoffError.message || handoffError).slice(0, 160));
    }
  }
  try {
    if (typeof OCHAP_PRE_BC_AUTO_HOOK_FROM_15MIN_TICK_ === 'function') {
      OCHAP_PRE_BC_AUTO_HOOK_FROM_15MIN_TICK_();
    }
  } catch (preBcErr) {
    console.log('OCHAP_PRE_BC_AUTO_HOOK_FROM_15MIN_TICK_ non-blocking error: ' + String(preBcErr && preBcErr.message ? preBcErr.message : preBcErr));
  }

  // Recover a missing basic BC run from the existing clock trigger.
  if (explicitDates && explicitDates.triggerUid && typeof OCHAP_BC_WATCHDOG_TICK_ === 'function') {
    try {
      OCHAP_BC_WATCHDOG_TICK_();
    } catch (err) {
      console.log('BC_WATCHDOG_FAILED: ' + String(err.message || err).slice(0, 160));
    }
  }

  // ST recovery runs before the publisher lock; failure never stops newspaper sync.
  try {
    if (typeof OCHAP_ST_READER_RECOVERY_TICK_ === 'function') OCHAP_ST_READER_RECOVERY_TICK_();
  } catch (stErr) { console.log('ST_READER_RECOVERY_FAILED: ' + String(stErr.message || stErr).slice(0,160)); }
  try {
    if (typeof OCHAP_ST_WATCHDOG_TICK_ === 'function') OCHAP_ST_WATCHDOG_TICK_();
  } catch (stErr) { console.log('ST_WATCHDOG_FAILED: ' + String(stErr.message || stErr).slice(0,160)); }


  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) {
    console.log('OCHAP_PRESS_GITHUB_PUBLISH_TICK: another publish run is in progress; skipping.');
    return { status: 'LOCKED_SKIP' };
  }
  try {
    var cfg = OCHAP_PRESS_PUBLISHER_CFG;
    var token = OCHAP_PRESS_GET_TOKEN_();
    var folder = DriveApp.getFolderById(cfg.pressDriveFolderId);

    var today = OCHAP_PRESS_NOW_JST_().slice(0, 10);
    var inventory = forcePublish ? null : OCHAP_PRESS_DRIVE_CHECKSUM_INVENTORY_(cfg);
    var candidateDates = Array.isArray(explicitDates) && explicitDates.length
      ? Array.from(new Set(explicitDates)).sort()
      : [today];

    if (!candidateDates.length) {
      return { status: 'NO_CANDIDATE_DATES', checkedAtJst: OCHAP_PRESS_NOW_JST_() };
    }

    var toPublish = [];
    for (var i = 0; i < candidateDates.length; i++) {
      var dateStr = candidateDates[i];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) throw new Error('Invalid issue date');
      var existingReceipt = OCHAP_PRESS_READ_RECEIPT_(folder, dateStr, cfg);
      if (dateStr < today && existingReceipt &&
          existingReceipt.status === 'PUBLISHED_AND_GIT_COMMIT_VERIFIED') {
        console.log('ARCHIVED_ISSUE_SKIP for ' + dateStr);
        continue;
      }
      var snapshot = null;
      try{if(inventory && dateStr === today)snapshot=OCHAP_PRESS_SOURCE_CHECKSUM_SNAPSHOT_(inventory,dateStr,cfg);}catch(_){}
      if (!forcePublish && OCHAP_PRESS_CHECKSUM_RECEIPT_VALID_(existingReceipt,dateStr,cfg) &&
          OCHAP_PRESS_SOURCE_RECEIPT_MATCH_(existingReceipt,snapshot)) {
        // Pending Pages still uses the existing receipt-only HTTP recheck.
        OCHAP_PRESS_PAGES_RECHECK_(existingReceipt,dateStr,token,cfg,folder);
        console.log('SOURCE_SHA_UNCHANGED_SKIP for ' + dateStr);
        continue;
      }
      var bundle = OCHAP_PRESS_LOAD_DRIVE_ISSUE_BUNDLE_(folder, dateStr, cfg, existingReceipt, snapshot);
      if (!bundle) {
        if (dateStr === today) OCHAP_PRESS_PAGES_RECHECK_(existingReceipt, dateStr, token, cfg);
        console.log('WAITING_FOR_ISSUE_INPUTS for ' + dateStr);
        continue;
      }
      if (!forcePublish && OCHAP_PRESS_RECEIPT_MATCHES_(existingReceipt, bundle)) {
        var bootstrapped = false;
        if (bundle.driveSourceChecksums && OCHAP_PRESS_CHECKSUM_RECEIPT_VALID_(existingReceipt,dateStr,cfg)) {
          var previousSnapshot=existingReceipt.drive_source_checksums_v1;
          existingReceipt.drive_source_checksums_v1=bundle.driveSourceChecksums;
          if(OCHAP_PRESS_SOURCE_RECEIPT_MATCH_(existingReceipt,bundle.driveSourceChecksums)) {
            bootstrapped=JSON.stringify(previousSnapshot)!==JSON.stringify(bundle.driveSourceChecksums);
          }else{if(previousSnapshot===undefined)delete existingReceipt.drive_source_checksums_v1;else existingReceipt.drive_source_checksums_v1=previousSnapshot;}
        }
        var wasPagesVerified=existingReceipt.pages_deployment_verified===true;
        if (dateStr === today) OCHAP_PRESS_PAGES_RECHECK_(existingReceipt, dateStr, token, cfg, folder);
        if (bootstrapped && wasPagesVerified) OCHAP_PRESS_WRITE_RECEIPT_(folder,dateStr,existingReceipt,cfg);
        console.log('IDEMPOTENT_SKIP for ' + dateStr + ' (commit ' + existingReceipt.git_commit_sha + ')');
        continue;
      }
      bundle.previousReceipt = existingReceipt;
      toPublish.push(bundle);
    }

    if (!toPublish.length) {
      var checked = {
        status: 'NO_PUBLICATION_NEEDED',
        checkedDates: candidateDates,
        checkedAtJst: OCHAP_PRESS_NOW_JST_()
      };
      console.log(JSON.stringify(checked));
      return checked;
    }

    var publishResult = OCHAP_PRESS_COMMIT_BUNDLES_TO_GITHUB_(toPublish, token, cfg);
    if (!publishResult.commitSha) {
      console.log(JSON.stringify(publishResult));
      return publishResult;
    }

    for (var j = 0; j < toPublish.length; j++) {
      var b = toPublish[j];
      if (b.skippedNoArchiveOnGitHub || b.consensusSavePending) continue;
      var prior = b.previousReceipt || {};
      var gitChanged = publishResult.status === 'PUBLISHED_SUCCESS';
      if (!gitChanged && (OCHAP_PRESS_RECEIPT_MATCHES_(prior, b) ||
          (b.waitingPairEvidence && prior.consensus_status === 'WAITING_FOR_PAIR_EVIDENCE' &&
           OCHAP_PRESS_RECEIPT_FINGERPRINT_MATCHES_(prior, b)))) {
        if (b.date === today) OCHAP_PRESS_PAGES_RECHECK_(prior, b.date, token, cfg, folder);
        continue;
      }
      var sameCommit = prior.git_commit_sha === publishResult.commitSha;
      var pagesCheck = sameCommit ? OCHAP_PRESS_PAGES_RECHECK_(prior, b.date, token, cfg) : null;
      if (!pagesCheck) pagesCheck = OCHAP_PRESS_PAGES_AT_COMMIT_(b.date, publishResult.commitSha, token, cfg);
      var gitCommittedAt = gitChanged ? publishResult.publishedAtJst :
        (sameCommit ? (prior.git_committed_at_jst || prior.published_at_jst || null) : null);
      var publicReadbackAt = pagesCheck.verified ?
        ((sameCommit && prior.public_readback_confirmed_at_jst) || pagesCheck.checked_at_jst) : null;
      var receipt = {
        schema: cfg.receiptSchema,
        drive_input_fingerprint: b.driveInputFingerprint,
        date: b.date,
        // The legacy publication field tracks the Git receipt.
        published_at_jst: gitChanged ? publishResult.publishedAtJst : (prior.published_at_jst || null),
        publication_timestamp_kind: 'git_commit_readback',
        git_committed_at_jst: gitCommittedAt,
        public_readback_confirmed_at_jst: publicReadbackAt,
        verified_at_jst: OCHAP_PRESS_NOW_JST_(),
        publisher_version: cfg.version,
        repository: cfg.owner + '/' + cfg.repo,
        branch: cfg.branch,
        git_commit_sha: publishResult.commitSha,
        previous_head_sha: publishResult.previousHeadSha,
        html_drive_file_id: b.htmlFileId,
        html_policy: 'existing_complete_archive_preserved',
        pages_deployment_verified: pagesCheck.verified,
        pages_verification_scope: 'public_reader_index_and_archive_sha256',
        pages_http_evidence: pagesCheck,
        html_gz_b64_drive_file_id: b.htmlGzB64FileId,
        html_gz_b64_sha256: b.htmlGzB64Sha256,
        gemi_gz_b64_drive_file_id: b.gemiGzB64FileId,
        gemi_gz_b64_sha256: b.gemiGzB64Sha256,
        gemi_public_json_drive_file_id: b.gemiPublicJsonFileId,
        consensus_json_drive_file_id: b.consensusJsonFileId,
        consensus_json_sha256: b.consensusSha256,
        consensus_status: b.consensusSha256 ? 'DRIVE_BYTES_VERIFIED' :
          (b.waitingPairEvidence ? 'WAITING_FOR_PAIR_EVIDENCE' : 'NO_CONSENSUS_AVAILABLE'),
        gemi_reporter_js_drive_file_id: null,
        gemi_reporter_js_sha256: null,
        public_url: 'https://saktaksaktak-art.github.io/ochap-press/?date=' + b.date,
        direct_html_url: 'https://saktaksaktak-art.github.io/ochap-press/?date=' + b.date,
        archive_url: 'https://saktaksaktak-art.github.io/ochap-press/' + OCHAP_PRESS_PAGES_ARCHIVE_PATH_(b.date),
        status: 'PUBLISHED_AND_GIT_COMMIT_VERIFIED'
      };
      if (b.driveSourceChecksums && OCHAP_PRESS_CHECKSUM_RECEIPT_VALID_(receipt,b.date,cfg)) {
        receipt.drive_source_checksums_v1=b.driveSourceChecksums;
        if(!OCHAP_PRESS_SOURCE_RECEIPT_MATCH_(receipt,b.driveSourceChecksums))delete receipt.drive_source_checksums_v1;
      }
      OCHAP_PRESS_WRITE_RECEIPT_(folder, b.date, receipt, cfg);
    }

    PropertiesService.getScriptProperties().setProperty('OCHAP_PRESS_WRITE_VERIFIED', 'true');
    console.log(JSON.stringify(publishResult));
    return publishResult;
  } finally {
    // Publish the aggregate after the existing scheduled newspaper step.
    try {
      if (explicitDates && explicitDates.triggerUid && !forcePublish && typeof OCHAP_BC_HEATMAP_PUBLISH_TICK_ === 'function') {
        var heatmap = OCHAP_BC_HEATMAP_PUBLISH_TICK_();
        console.log('BC heatmap bridge: ' + String(heatmap.status));
      }
    } catch (heatmapErr) {
      console.log('BC heatmap bridge: HOLD_NONBLOCKING');
    } finally {
      lock.releaseLock();
    }
  }
}

function OCHAP_PRESS_INSTALL_AUTO_TRIGGER() {
  if (PropertiesService.getScriptProperties().getProperty('OCHAP_PRESS_WRITE_VERIFIED') !== 'true') throw new Error('Run and verify one successful publish before installing the auto trigger');
  var handler = 'OCHAP_PRESS_GITHUB_PUBLISH_TICK';
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === handler) {
      return { status: 'TRIGGER_ALREADY_EXISTS', triggerId: triggers[i].getUniqueId() };
    }
  }
  var t = ScriptApp.newTrigger(handler).timeBased().everyMinutes(15).create();
  return { status: 'TRIGGER_INSTALLED', triggerId: t.getUniqueId(), handler: handler };
}

function OCHAP_PRESS_PAGES_ARCHIVE_PATH_(date) {
  return 'archives/' + date + '.html.gz.b64.txt';
}

function OCHAP_PRESS_PAGES_HTTP_CHECK_(date, expectedSha) {
  var base = 'https://saktaksaktak-art.github.io/ochap-press/';
  var result = {
    verified: false, checked_at_jst: OCHAP_PRESS_NOW_JST_(),
    reader_http_status: null, index_http_status: null, archive_http_status: null,
    expected_archive_sha256: expectedSha || null, archive_sha256: null
  };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^[0-9a-f]{64}$/.test(expectedSha || '')) {
    result.reason = 'ARCHIVE_REFERENCE_UNVERIFIED';
    return result;
  }
  try {
    var opts = { muteHttpExceptions: true, followRedirects: false };
    var reader = UrlFetchApp.fetch(base + '?date=' + date, opts);
    var idx = UrlFetchApp.fetch(base + 'data/issue-index.json', opts);
    result.reader_http_status = reader.getResponseCode();
    result.index_http_status = idx.getResponseCode();
    if (result.reader_http_status !== 200 || result.index_http_status !== 200) {
      result.reason = 'READER_OR_INDEX_HTTP';
      return result;
    }
    var index = JSON.parse(idx.getContentText());
    if (!index || !Array.isArray(index.issues)) {
      result.reason = 'INVALID_INDEX';
      return result;
    }
    var matches = index.issues.filter(function(row) { return row && row.date === date; });
    var path = OCHAP_PRESS_PAGES_ARCHIVE_PATH_(date);
    if (matches.length !== 1 || (matches[0].reader_path || matches[0].path) !== path ||
        matches[0].compression !== 'base64gzip') {
      result.reason = 'INDEX_DATE_PATH_OR_COMPRESSION_MISMATCH';
      return result;
    }
    var archive = UrlFetchApp.fetch(base + path, opts);
    result.archive_http_status = archive.getResponseCode();
    if (result.archive_http_status !== 200) {
      result.reason = 'ARCHIVE_HTTP';
      return result;
    }
    var body = archive.getContentText().replace(/\s+/g, '');
    result.archive_sha256 = OCHAP_PRESS_TEXT_SHA256_(body);
    if (result.archive_sha256 !== expectedSha) {
      result.reason = 'ARCHIVE_SHA_MISMATCH';
      return result;
    }
    var gzip = Utilities.base64Decode(body);
    if (gzip.length < 18 || (gzip[0] & 255) !== 31 || (gzip[1] & 255) !== 139 ||
        (gzip[2] & 255) !== 8) {
      result.reason = 'ARCHIVE_FORMAT_MISMATCH';
      return result;
    }
    if (!Utilities.ungzip(Utilities.newBlob(gzip, 'application/gzip')).getBytes().length) {
      result.reason = 'ARCHIVE_FORMAT_MISMATCH';
      return result;
    }
    result.verified = true;
  } catch (e) {
    result.reason = 'HTTP_OR_RESPONSE_UNAVAILABLE';
  }
  return result;
}

function OCHAP_PRESS_PAGES_AT_COMMIT_(date, commitSha, token, cfg) {
  // Compare Pages against the archive in the verified Git commit, including when
  // publication preserved an existing archive rather than the Drive candidate.
  var expectedSha = null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(date) && /^[0-9a-f]{40}$/.test(commitSha || '')) {
    try {
      var api = 'https://api.github.com/repos/' + cfg.owner + '/' + cfg.repo;
      var archive = OCHAP_PRESS_READ_GITHUB_TEXT_(api, OCHAP_PRESS_PAGES_ARCHIVE_PATH_(date), commitSha, token);
      if (archive) expectedSha = OCHAP_PRESS_TEXT_SHA256_(archive.replace(/\s+/g, ''));
    } catch (e) {
      // A Git-read failure must not be mistaken for a Pages verification.
    }
  }
  var result = OCHAP_PRESS_PAGES_HTTP_CHECK_(date, expectedSha);
  return Object.assign(result, { date: date, git_commit_sha: commitSha || null });
}

function OCHAP_PRESS_PAGES_RECHECK_(receipt, date, token, cfg, folder) {
  if (!receipt || receipt.date !== date || !receipt.git_commit_sha ||
      receipt.status !== 'PUBLISHED_AND_GIT_COMMIT_VERIFIED') return null;
  if (receipt.pages_deployment_verified === true &&
      receipt.pages_verification_scope === 'public_reader_index_and_archive_sha256' &&
      receipt.pages_http_evidence && receipt.pages_http_evidence.verified === true &&
      receipt.pages_http_evidence.git_commit_sha === receipt.git_commit_sha) {
    return receipt.pages_http_evidence;
  }
  var result = OCHAP_PRESS_PAGES_AT_COMMIT_(date, receipt.git_commit_sha, token, cfg);
  console.log('OCHAP_PRESS_PAGES_READONLY_RECHECK ' + JSON.stringify(result));
  if (folder && receipt.pages_deployment_verified !== true) {
    // The scheduled retry updates only the receipt for the existing Git commit.
    receipt.pages_http_evidence = result;
    receipt.pages_deployment_verified = result.verified === true;
    if (result.verified === true && !receipt.public_readback_confirmed_at_jst) {
      receipt.public_readback_confirmed_at_jst = result.checked_at_jst;
    }
    OCHAP_PRESS_WRITE_RECEIPT_(folder, date, receipt, cfg);
  }
  return result;
}

function OCHAP_PRESS_GET_TOKEN_() {
  var props = PropertiesService.getScriptProperties();
  var tok = props.getProperty('OCHAP_PRESS_GITHUB_TOKEN') || props.getProperty('OCHAP_GITHUB_READ_TOKEN');
  if (!tok) {
    throw new Error('Missing GitHub token in Script Properties (set OCHAP_PRESS_GITHUB_TOKEN with Contents:write on saktaksaktak-art/ochap-press)');
  }
  return tok.trim();
}

// 第6-B: optional metadata-only optimization. Any ambiguity uses the original loader.
function OCHAP_PRESS_DRIVE_CHECKSUM_INVENTORY_(cfg) {
  var backoffKey='OCHAP_PRESS_CHECKSUM_METADATA_BACKOFF_UNTIL',props=null;
  try {
    try{props=PropertiesService.getScriptProperties();}catch(_){}
    if(props&&Number(props.getProperty(backoffKey)||0)>Date.now())return null;
    if(!/^[A-Za-z0-9_-]+$/.test(cfg.pressDriveFolderId))return null;
    var token=ScriptApp.getOAuthToken(),files=[],seen={},page='';
    if(!token)return null;
    for(var n=0;n<30;n++){
      var q="'"+cfg.pressDriveFolderId+"' in parents and trashed = false";
      var url='https://www.googleapis.com/drive/v3/files?q='+encodeURIComponent(q)+
        '&pageSize=1000&fields='+encodeURIComponent('nextPageToken,incompleteSearch,files(id,name,size,mimeType,modifiedTime,sha256Checksum)')+
        (page?'&pageToken='+encodeURIComponent(page):'');
      var response=UrlFetchApp.fetch(url,{headers:{Authorization:'Bearer '+token},muteHttpExceptions:true});
      var status=response.getResponseCode();
      if(status!==200){
        if(props)try{props.setProperty(backoffKey,String(Date.now()+([401,403].indexOf(status)>=0?86400000:3600000)));}catch(_){}
        return null;
      }
      var batch=JSON.parse(response.getContentText());
      if(batch.incompleteSearch===true||!Array.isArray(batch.files))return null;
      for(var i=0;i<batch.files.length;i++){
        var f=batch.files[i];
        if(!f||typeof f.id!=='string'||!f.id||seen[f.id]||typeof f.name!=='string'||!isFinite(Date.parse(f.modifiedTime)))return null;
        seen[f.id]=true;files.push(f);
      }
      if(!batch.nextPageToken)return files;
      if(batch.nextPageToken===page)return null;
      page=batch.nextPageToken;
    }
  }catch(_){}
  return null;
}
// v1.6.3 has independent archive-only, native Docs, raw gzip, rebound and pair-recovery routes.
// Only the complete unambiguous five binary source route is eligible. Never change those fallbacks.
function OCHAP_PRESS_SOURCE_CHECKSUM_SNAPSHOT_(inventory,date,cfg){
  if(!Array.isArray(inventory)||cfg.knownIssues[date])return null;
  function pick(name){
    var m=inventory.filter(function(f){return f.name===name;});
    if(m.length!==1)return null;
    var f=m[0],size=Number(f.size);
    if(!/^[a-f0-9]{64}$/.test(f.sha256Checksum||'')||!Number.isSafeInteger(size)||size<=0||
       !f.mimeType||f.mimeType.indexOf('application/vnd.google-apps.')===0)return null;
    return {name:name,id:f.id,sha256:f.sha256Checksum,size:size};
  }
  var html=pick('ochap_press_'+date+'.html'),archive=pick(date+'.html.gz.b64.txt'),
      gemi=pick('gemi_public_'+date+'.json'),gz=pick(date+'.json.gz.b64.txt');
  if(!html||!archive||!gemi||!gz)return null;
  // Selection precedence must match the loader exactly; ambiguous alternatives fail closed.
  var names=['consensus_'+date+'_gemi_'+gemi.sha256+'.json','consensus_'+date+'.json',
    'ochap_consensus_'+date+'_M0_reference_v1.json','ochap_consensus_'+date+'_M0_v1.json'];
  var cons=null;
  for(var i=0;i<names.length;i++){
    if(inventory.some(function(f){return f.name===names[i];})){cons=pick(names[i]);if(!cons)return null;break;}
  }
  if(!cons)return null;
  return {schema:'ochap.press.live-source-checksums.v1',files:[html,archive,gemi,gz,cons]};
}
function OCHAP_PRESS_CHECKSUM_RECEIPT_VALID_(r,date,cfg){
  return !!(r&&r.schema===cfg.receiptSchema&&r.date===date&&r.repository===cfg.owner+'/'+cfg.repo&&r.branch===cfg.branch&&
    r.status==='PUBLISHED_AND_GIT_COMMIT_VERIFIED'&&r.consensus_status==='DRIVE_BYTES_VERIFIED'&&
    /^[a-f0-9]{40}$/.test(r.git_commit_sha||'')&&/^[a-f0-9]{64}$/.test(r.drive_input_fingerprint||'')&&
    /^[a-f0-9]{64}$/.test(r.html_gz_b64_sha256||'')&&/^[a-f0-9]{64}$/.test(r.consensus_json_sha256||'')&&
    (r.pages_deployment_verified===false||(r.pages_deployment_verified===true&&
      r.pages_verification_scope==='public_reader_index_and_archive_sha256'&&r.pages_http_evidence&&
      r.pages_http_evidence.verified===true&&r.pages_http_evidence.git_commit_sha===r.git_commit_sha&&
      isFinite(Date.parse(r.public_readback_confirmed_at_jst)))));
}
function OCHAP_PRESS_SOURCE_TEXT_(file,slot,proof){
  if(!file){if(proof)proof.valid=false;return null;}
  var blob=file.getBlob();
  if(proof&&proof.valid){
    try{
      var expected=proof.expected.files[slot],bytes=blob.getBytes();
      if(!expected||expected.id!==file.getId()||expected.size!==bytes.length||
         expected.sha256!==OCHAP_PRESS_SHA256_HEX_(bytes))proof.valid=false;
    }catch(_){proof.valid=false;}
  }
  return blob.getDataAsString('UTF-8');
}
function OCHAP_PRESS_SOURCE_RECEIPT_MATCH_(r,snapshot){
  if(!snapshot||!r.drive_source_checksums_v1||JSON.stringify(snapshot)!==JSON.stringify(r.drive_source_checksums_v1))return false;
  var f=snapshot.files;
  return r.html_drive_file_id===f[0].id&&r.html_gz_b64_drive_file_id===f[1].id&&
    r.gemi_public_json_drive_file_id===f[2].id&&r.gemi_gz_b64_drive_file_id===f[3].id&&
    r.consensus_json_drive_file_id===f[4].id;
}

function OCHAP_PRESS_LOAD_DRIVE_ISSUE_BUNDLE_(folder, dateStr, cfg, priorReceipt, sourceSnapshot) {
  var proof=sourceSnapshot?{expected:sourceSnapshot,valid:true}:null;
  var known = cfg.knownIssues[dateStr] || null;
  var htmlFile = known && known.htmlFileId
    ? DriveApp.getFileById(known.htmlFileId)
    : OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, 'ochap_press_' + dateStr + '.html');

  var rawHtml = null;
  var htmlGzB64Text = null;
  var htmlGzB64FileId = null;
  var htmlGzB64Sha256 = null;

  var htmlGzB64File = known && known.htmlGzB64FileId
    ? DriveApp.getFileById(known.htmlGzB64FileId)
    : OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, dateStr + '.html.gz.b64.txt');

  if (htmlFile) {
    rawHtml = OCHAP_PRESS_SOURCE_TEXT_(htmlFile,0,proof);
    var htmlBytes = Utilities.newBlob(rawHtml, 'text/html', 'ochap_press_' + dateStr + '.html').getBytes();
    if (htmlGzB64File) {
      htmlGzB64Text = OCHAP_PRESS_SOURCE_TEXT_(htmlGzB64File,1,proof).replace(/\s+/g, '');
      htmlGzB64FileId = htmlGzB64File.getId();
    } else {
      var gzBlob = Utilities.gzip(Utilities.newBlob(htmlBytes, 'text/html', dateStr + '.html'));
      htmlGzB64Text = Utilities.base64Encode(gzBlob.getBytes());
    }
    var htmlGzB64Bytes = Utilities.newBlob(htmlGzB64Text, 'text/plain').getBytes();
    htmlGzB64Sha256 = OCHAP_PRESS_SHA256_HEX_(htmlGzB64Bytes);
  } else if (htmlGzB64File) {
    htmlGzB64Text = OCHAP_PRESS_SOURCE_TEXT_(htmlGzB64File,1,proof).replace(/\s+/g, '');
    htmlGzB64FileId = htmlGzB64File.getId();
    htmlGzB64Sha256 = OCHAP_PRESS_SHA256_HEX_(Utilities.newBlob(htmlGzB64Text, 'text/plain').getBytes());
  }

  var gemiPublicFile = known && known.gemiPublicJsonFileId
    ? DriveApp.getFileById(known.gemiPublicJsonFileId)
    : OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, 'gemi_public_' + dateStr + '.json');
  var gemiPublicText = OCHAP_PRESS_SOURCE_TEXT_(gemiPublicFile,2,proof);

  var gemiGzB64File = known && known.gemiGzB64FileId
    ? DriveApp.getFileById(known.gemiGzB64FileId)
    : (OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, dateStr + '.json.gz.b64.txt') ||
       OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, dateStr + '.json.gz.b64'));
  var gemiGzB64Text = null;
  var gemiGzB64FileId = null;
  if (gemiGzB64File) {
    try {
      if (gemiGzB64File.getMimeType() === 'application/vnd.google-apps.document') {
        if(proof)proof.valid=false;
        gemiGzB64Text = DocumentApp.openById(gemiGzB64File.getId()).getBody().getText().replace(/\s+/g, '');
      } else {
        gemiGzB64Text = OCHAP_PRESS_SOURCE_TEXT_(gemiGzB64File,3,proof).replace(/\s+/g, '');
      }
      gemiGzB64FileId = gemiGzB64File.getId();
    } catch (_) {
      gemiGzB64Text = null;
    }
  }
  if (!gemiGzB64Text) {
    if(proof)proof.valid=false;
    var gemiGzRawFile = OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, dateStr + '.json.gz');
    if (gemiGzRawFile) {
      gemiGzB64Text = Utilities.base64Encode(gemiGzRawFile.getBlob().getBytes());
      gemiGzB64FileId = gemiGzRawFile.getId();
    } else if (gemiPublicText) {
      var gemiGzBlob = Utilities.gzip(Utilities.newBlob(gemiPublicText, 'application/json', dateStr + '.json'));
      gemiGzB64Text = Utilities.base64Encode(gemiGzBlob.getBytes());
      gemiGzB64FileId = null;
    }
  }
  var gemiGzB64Sha256 = gemiGzB64Text ? OCHAP_PRESS_SHA256_HEX_(Utilities.newBlob(gemiGzB64Text).getBytes()) : null;

  if (!htmlGzB64Text && !gemiGzB64Text && !gemiPublicText) return null;

  var gemiPublicSha = gemiPublicText ? OCHAP_PRESS_TEXT_SHA256_(gemiPublicText) : null;
  var reboundFile = gemiPublicSha && OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(
    folder, 'consensus_' + dateStr + '_gemi_' + gemiPublicSha + '.json');
  var consFile = known && known.consensusJsonFileId
    ? DriveApp.getFileById(known.consensusJsonFileId)
    : (reboundFile || OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, 'consensus_' + dateStr + '.json') ||
       OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, 'ochap_consensus_' + dateStr + '_M0_reference_v1.json') ||
       OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, 'ochap_consensus_' + dateStr + '_M0_v1.json'));
  var consText = OCHAP_PRESS_SOURCE_TEXT_(consFile,4,proof);
  if (!OCHAP_PRESS_VALID_CONSENSUS_(consText, dateStr, reboundFile && !known ? gemiPublicSha : null)) {
    consText = null;
    consFile = null;
  }
  var ochaFile = !consText && gemiPublicText ? OCHAP_PRESS_FIND_OCHA_FORECAST_(folder, dateStr) : null;

  var titleMatch = rawHtml ? /<title>([^<]+)<\/title>/i.exec(rawHtml) : null;
  var label = (known && known.label) ? known.label : (titleMatch ? titleMatch[1].replace(/^お茶P新聞｜/, '') : dateStr + ' 全国版');

  var bundle = {
    date: dateStr,
    label: label,
    htmlFileId: htmlFile ? htmlFile.getId() : null,
    driveHtmlSource: rawHtml,
    driveHtmlArchiveSha: htmlGzB64FileId ? htmlGzB64Sha256 : null,
    driveGemiArchiveSha: gemiGzB64File && gemiGzB64FileId ? gemiGzB64Sha256 : null,
    legacyDriveInputFingerprint: consText ? OCHAP_PRESS_SHA256_HEX_(Utilities.newBlob(JSON.stringify([
      rawHtml ? OCHAP_PRESS_INJECT_COMPAT_GUARD_(rawHtml, dateStr) : 'GITHUB_PRESERVED_HTML',
      htmlGzB64Text || 'GITHUB_PRESERVED_B64', gemiGzB64Text, gemiPublicText, consText,
      OCHAP_PRESS_RECEIPT_REPORTER_SHA_(priorReceipt, dateStr)
    ])).getBytes()) : null,
    rawHtml: rawHtml,
    htmlGzB64FileId: htmlGzB64FileId,
    htmlGzB64Text: htmlGzB64Text,
    htmlGzB64Sha256: htmlGzB64Sha256,
    gemiGzB64FileId: gemiGzB64FileId,
    gemiGzB64Text: gemiGzB64Text,
    gemiGzB64Sha256: gemiGzB64Sha256,
    gemiPublicJsonFileId: gemiPublicFile ? gemiPublicFile.getId() : null,
    gemiPublicText: gemiPublicText,
    gemiPublicSha: gemiPublicSha,
    consensusJsonFileId: consFile ? consFile.getId() : null,
    consensusSha256: consText ? OCHAP_PRESS_TEXT_SHA256_(consText) : null,
    ochaFile: ochaFile,
    consensusText: consText,
    ochapStatus: known ? known.ochapStatus : 'published_original_preserved',
    gemiStatus: known ? known.gemiStatus : 'live_m0_pre_deadline'
  };
  OCHAP_PRESS_SET_BUNDLE_FINGERPRINTS_(bundle, ochaFile, priorReceipt);
  bundle.driveSourceChecksums=proof&&proof.valid&&htmlFile&&htmlGzB64File&&gemiPublicFile&&gemiGzB64File&&consFile&&consText&&!ochaFile&&gemiPublicSha===sourceSnapshot.files[2].sha256?sourceSnapshot:null;
  return bundle;
}

function OCHAP_PRESS_TEXT_SHA256_(text) {
  return OCHAP_PRESS_SHA256_HEX_(Utilities.newBlob(text).getBytes());
}

function OCHAP_PRESS_CONSENSUS_CONTENT_(text) {
  var content = JSON.parse(text);
  delete content.generated_at_jst;
  delete content.snapshot_at_jst;
  return content;
}

function OCHAP_PRESS_RECEIPT_REPORTER_SHA_(receipt, dateStr) {
  var sha = receipt && receipt.date === dateStr && receipt.gemi_reporter_js_sha256;
  return typeof sha === 'string' && /^[a-f0-9]{64}$/.test(sha) ? sha : null;
}

function OCHAP_PRESS_FINGERPRINT_(bundle, ochaFile, historicalReporterSha) {
  var consensus = bundle.consensusText;
  var html = bundle.driveHtmlSource;
  var gemi = bundle.gemiPublicText;
  return OCHAP_PRESS_TEXT_SHA256_(JSON.stringify([
    html && OCHAP_PRESS_TEXT_SHA256_(html), gemi && OCHAP_PRESS_TEXT_SHA256_(gemi),
    bundle.driveHtmlArchiveSha, bundle.driveGemiArchiveSha,
    consensus ? OCHAP_PRESS_CONSENSUS_CONTENT_(consensus) : null,
    historicalReporterSha || null,
    ochaFile ? [ochaFile.getId(), ochaFile.getLastUpdated().getTime()] : null
  ]));
}

function OCHAP_PRESS_SET_BUNDLE_FINGERPRINTS_(bundle, ochaFile, priorReceipt) {
  bundle.driveInputFingerprint = OCHAP_PRESS_FINGERPRINT_(bundle, ochaFile, null);
  // An existing receipt may include a historical display asset in its input hash.
  // Use that value only to recognize the receipt; never load or publish that asset.
  var sha = OCHAP_PRESS_RECEIPT_REPORTER_SHA_(priorReceipt, bundle.date);
  bundle.receiptCompatibleDriveInputFingerprint = sha ?
    OCHAP_PRESS_FINGERPRINT_(bundle, ochaFile, sha) : null;
}

function OCHAP_PRESS_RECEIPT_FINGERPRINT_MATCHES_(receipt, bundle) {
  return receipt.drive_input_fingerprint === bundle.driveInputFingerprint ||
    Boolean(bundle.receiptCompatibleDriveInputFingerprint &&
      receipt.drive_input_fingerprint === bundle.receiptCompatibleDriveInputFingerprint);
}

function OCHAP_PRESS_RECEIPT_MATCHES_(receipt, bundle) {
  if (!receipt || receipt.date !== bundle.date ||
      receipt.status !== 'PUBLISHED_AND_GIT_COMMIT_VERIFIED' || !receipt.git_commit_sha) return false;
  if (bundle.consensusSha256) {
    if (receipt.consensus_json_drive_file_id !== bundle.consensusJsonFileId) return false;
    if (receipt.consensus_json_sha256) {
      return receipt.consensus_json_sha256 === bundle.consensusSha256 &&
        OCHAP_PRESS_RECEIPT_FINGERPRINT_MATCHES_(receipt, bundle);
    }
    return Boolean(bundle.legacyDriveInputFingerprint &&
      receipt.drive_input_fingerprint === bundle.legacyDriveInputFingerprint);
  }
  return !receipt.consensus_json_drive_file_id &&
    receipt.consensus_status === 'NO_CONSENSUS_AVAILABLE' &&
    OCHAP_PRESS_RECEIPT_FINGERPRINT_MATCHES_(receipt, bundle);
}

function OCHAP_PRESS_INJECT_COMPAT_GUARD_(htmlStr, dateStr) {
  var hasInlineGemiPayload = htmlStr.indexOf('id="ochap-gemi-payload"') !== -1;
  var guard = hasInlineGemiPayload
    ? ('<script>window.__OCHAP_GEMI_REPORTER_INITIALIZED__=true;' +
       'window.__OCHAP_GEMI_REPORTER_SCRIPT_LOADED__=true;' +
       'document.documentElement.dataset.ochapGemiDocInit="1";' +
       'window.__OCHAP_SELECTED_DATE__=window.__OCHAP_SELECTED_DATE__||"' + dateStr + '";</script>\n')
    : ('<script>window.__OCHAP_SELECTED_DATE__=window.__OCHAP_SELECTED_DATE__||"' + dateStr + '";</script>\n');
  if (htmlStr.indexOf('window.__OCHAP_SELECTED_DATE__') === -1 && htmlStr.indexOf('window.__OCHAP_GEMI_REPORTER_INITIALIZED__') === -1) {
    htmlStr = htmlStr.replace('</head>', guard + '</head>');
  }
  if (htmlStr.indexOf('id="ochap-issue-datebar"') === -1) {
    htmlStr = htmlStr.replace('</header>', '</header>\n<div id="ochap-issue-datebar"></div>');
  }
  return htmlStr;
}

function OCHAP_PRESS_COMMIT_BUNDLES_TO_GITHUB_(bundles, token, cfg) {
  var apiBase = 'https://api.github.com/repos/' + cfg.owner + '/' + cfg.repo;

  var refObj = OCHAP_PRESS_GH_REQ_(apiBase + '/git/ref/heads/' + cfg.branch, 'get', null, token);
  var headSha = refObj.object.sha;
  var headCommit = OCHAP_PRESS_GH_REQ_(apiBase + '/git/commits/' + headSha, 'get', null, token);
  var baseTreeSha = headCommit.tree.sha;

  var idxFileMeta = OCHAP_PRESS_GH_REQ_(apiBase + '/contents/data/issue-index.json?ref=' + headSha, 'get', null, token);
  var idxBlob = OCHAP_PRESS_GH_REQ_(apiBase + '/git/blobs/' + idxFileMeta.sha, 'get', null, token);
  var idxJsonStr = Utilities.newBlob(Utilities.base64Decode(idxBlob.content.replace(/\s+/g, ''))).getDataAsString('UTF-8');
  var manifest = JSON.parse(idxJsonStr);
  if (!Array.isArray(manifest.issues)) manifest.issues = [];

  var treeEntries = [];
  var publishedIssueEntries = manifest.issues;
  var publishedDates = [];

  for (var i = 0; i < bundles.length; i++) {
    var b = bundles[i];

    var preserved = publishedIssueEntries.filter(function(x) { return x.date === b.date; })[0];
    var preserveArchive = Boolean(preserved && preserved.path);
    if (preserveArchive) {
      if (b.consensusText || !b.gemiPublicText || preserved.consensus_json) {
        b.rawHtml = null;
      } else {
        var oldMeta = OCHAP_PRESS_GH_REQ_(apiBase + '/contents/' + preserved.path + '?ref=' + headSha, 'get', null, token);
        var oldBlob = OCHAP_PRESS_GH_REQ_(apiBase + '/git/blobs/' + oldMeta.sha, 'get', null, token);
        var oldText = Utilities.newBlob(Utilities.base64Decode(oldBlob.content.replace(/\s+/g, ''))).getDataAsString('UTF-8');
        if (preserved.compression !== 'base64gzip') throw new Error('Existing newspaper format needs explicit review: ' + b.date);
        b.htmlGzB64Text = oldText.replace(/\s+/g, '');
        b.htmlGzB64Sha256 = OCHAP_PRESS_SHA256_HEX_(Utilities.newBlob(b.htmlGzB64Text).getBytes());
        b.rawHtml = Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(b.htmlGzB64Text), 'application/gzip')).getDataAsString('UTF-8');
      }
    } else if (!b.htmlGzB64Text) {
      try {
        var ghArchPath = 'archives/' + b.date + '.html.gz.b64.txt';
        var ghArchMeta = OCHAP_PRESS_GH_REQ_(apiBase + '/contents/' + ghArchPath + '?ref=' + headSha, 'get', null, token);
        var ghArchBlob = OCHAP_PRESS_GH_REQ_(apiBase + '/git/blobs/' + ghArchMeta.sha, 'get', null, token);
        var ghArchText = Utilities.newBlob(Utilities.base64Decode(ghArchBlob.content.replace(/\s+/g, ''))).getDataAsString('UTF-8');
        b.htmlGzB64Text = ghArchText.replace(/\s+/g, '');
        b.htmlGzB64Sha256 = OCHAP_PRESS_SHA256_HEX_(Utilities.newBlob(b.htmlGzB64Text).getBytes());
        b.rawHtml = Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(b.htmlGzB64Text), 'application/gzip')).getDataAsString('UTF-8');
      } catch (_) {
        console.log('Skipping ' + b.date + ' because base HTML archive is not yet on GitHub or Drive.');
        b.skippedNoArchiveOnGitHub = true;
        continue;
      }
    }

    var oldGemiSha = null;
    var oldConsensusSha = null;
    try {
      if (b.gemiPublicSha && b.gemiGzB64Text) {
        var archivedGemi = Utilities.ungzip(Utilities.newBlob(
          Utilities.base64Decode(b.gemiGzB64Text), 'application/gzip'));
        b.gemiArchiveVerified = OCHAP_PRESS_SHA256_HEX_(archivedGemi.getBytes()) === b.gemiPublicSha;
        if (!b.gemiArchiveVerified) throw new Error('Current Gemi public JSON and gzip SHA differ');
      }
      oldGemiSha = OCHAP_PRESS_GEMI_REVISION_(b, preserved, apiBase, headSha, token);
      if (oldGemiSha) {
        var revisionPath = 'data/consensus/' + b.date + '.json';
        var repoConsensus = OCHAP_PRESS_READ_GITHUB_TEXT_(apiBase, revisionPath, headSha, token);
        var previous = repoConsensus || b.consensusText;
        if (previous) {
          if (repoConsensus || !OCHAP_PRESS_VALID_CONSENSUS_(previous, b.date, b.gemiPublicSha)) {
            var rebound = OCHAP_PRESS_REBIND_CONSENSUS_(previous, b.date, oldGemiSha, b.gemiPublicSha);
            oldConsensusSha = JSON.parse(rebound).gemi_timing_public_sha256;
            OCHAP_PRESS_SAVE_GENERATED_CONSENSUS_(DriveApp.getFolderById(cfg.pressDriveFolderId), b, rebound, b.gemiPublicSha);
            OCHAP_PRESS_SET_BUNDLE_FINGERPRINTS_(b, null, b.previousReceipt);
          }
        }
      }
    } catch (revisionError) {
      b.consensusSavePending = true;
      console.log('GEMI_REVISION_PENDING for ' + b.date + ': ' + String(revisionError.message || revisionError));
      continue;
    }

    publishedDates.push(b.date);

    var archPath = preserveArchive ? preserved.path : 'archives/' + b.date + '.html.gz.b64.txt';
    if (!preserveArchive) {
      var archBlobSha = OCHAP_PRESS_CREATE_BLOB_(apiBase, b.htmlGzB64Text, token);
      treeEntries.push({ path: archPath, mode: '100644', type: 'blob', sha: archBlobSha });

      var directHtmlPath = 'ochap_press_' + b.date + '.html';
      var directHtmlSha = OCHAP_PRESS_CREATE_BLOB_(apiBase, '<!doctype html><html lang="ja"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=./?date=' + b.date + '"><title>お茶P新聞</title><a href="./?date=' + b.date + '">新聞を開く</a></html>', token);
      treeEntries.push({ path: directHtmlPath, mode: '100644', type: 'blob', sha: directHtmlSha });
    }

    if (b.gemiGzB64Text) {
      var gemiB64Path = 'data/gemi/' + b.date + '.json.gz.b64.txt';
      var gemiB64Sha = OCHAP_PRESS_CREATE_BLOB_(apiBase, b.gemiGzB64Text, token);
      treeEntries.push({ path: gemiB64Path, mode: '100644', type: 'blob', sha: gemiB64Sha });
    }

    if (b.gemiPublicText) {
      var gemiJsonPath = 'data/gemi/' + b.date + '.json';
      var gemiJsonSha = OCHAP_PRESS_CREATE_BLOB_(apiBase, b.gemiPublicText, token);
      treeEntries.push({ path: gemiJsonPath, mode: '100644', type: 'blob', sha: gemiJsonSha });
    }

    var driveFolder = DriveApp.getFolderById(cfg.pressDriveFolderId);
    var effectiveTimingCtx = null;
    var githubConsensusExists = false;
    var consensusPath = 'data/consensus/' + b.date + '.json';
    if (!b.consensusText && (!preserved || !preserved.consensus_json || preserved.consensus_json === consensusPath)) {
      try {
        var ghConsText = OCHAP_PRESS_READ_GITHUB_TEXT_(apiBase, consensusPath, headSha, token);
        githubConsensusExists = ghConsText !== null;
        if (githubConsensusExists && !OCHAP_PRESS_VALID_CONSENSUS_(ghConsText, b.date)) {
          throw new Error('Existing GitHub consensus needs review');
        }
        if (OCHAP_PRESS_VALID_CONSENSUS_(ghConsText, b.date)) {
          OCHAP_PRESS_SAVE_GENERATED_CONSENSUS_(driveFolder, b, ghConsText);
          OCHAP_PRESS_SET_BUNDLE_FINGERPRINTS_(b, null, b.previousReceipt);
        }
      } catch (mirrorErr) {
        b.consensusSavePending = true;
        console.log('CONSENSUS_GH_MIRROR_NON_FATAL for ' + b.date + ': ' + String(mirrorErr.message || mirrorErr));
      }
    }
    if (!b.consensusText && !b.consensusSavePending && b.gemiPublicText && !(preserved && preserved.consensus_json)) {
      effectiveTimingCtx = OCHAP_PRESS_BUILD_TIMING_CONTEXT_(driveFolder, b.date, preserved, b);
      b.waitingPairEvidence = !effectiveTimingCtx._pairEvidenceVerified &&
        OCHAP_PRESS_PAIR_EVIDENCE_EXPECTED_(b.gemiPublicText, b.date);
      if (b.waitingPairEvidence) console.log('PAIR_TIMING_EVIDENCE_PENDING for ' + b.date);
    }
    if (effectiveTimingCtx && !b.waitingPairEvidence) {
      var built = b.ochaFile ? OCHAP_PRESS_AUTO_BUILD_CONSENSUS_(
        driveFolder, b.date, b.gemiPublicText, effectiveTimingCtx, b.ochaFile) : null;
      if (!built && b.rawHtml) {
        built = OCHAP_PRESS_BUILD_CONSENSUS_FROM_HTML_(b.date, b.rawHtml, b.gemiPublicText, effectiveTimingCtx);
      }
      if (OCHAP_PRESS_VALID_CONSENSUS_(built, b.date)) {
        try {
          OCHAP_PRESS_SAVE_GENERATED_CONSENSUS_(driveFolder, b, built);
          OCHAP_PRESS_SET_BUNDLE_FINGERPRINTS_(b, null, b.previousReceipt);
        } catch (error) {
          b.consensusSavePending = true;
          console.log('CONSENSUS_DRIVE_PENDING for ' + b.date + ': ' + String(error.message || error));
        }
      }
    }

    if (b.consensusText && OCHAP_PRESS_VALID_CONSENSUS_(b.consensusText, b.date)) {
      var consPath = 'data/consensus/' + b.date + '.json';
      var consensusVersion = b.consensusText;
      if (preserved && preserved.consensus_json === consPath) {
        var previousConsensus = OCHAP_PRESS_READ_GITHUB_TEXT_(apiBase, consPath, headSha, token);
        if (OCHAP_PRESS_VALID_CONSENSUS_(previousConsensus, b.date) &&
            JSON.stringify(OCHAP_PRESS_CONSENSUS_CONTENT_(previousConsensus)) ===
            JSON.stringify(OCHAP_PRESS_CONSENSUS_CONTENT_(consensusVersion))) {
          if (previousConsensus !== consensusVersion) {
            b.consensusSavePending = true;
            console.log('CONSENSUS_TIMESTAMP_ONLY_SKIP for ' + b.date);
          }
          consensusVersion = null;
        }
      }
      if (consensusVersion && !githubConsensusExists) {
        var consSha = OCHAP_PRESS_CREATE_BLOB_(apiBase, consensusVersion, token);
        treeEntries.push({ path: consPath, mode: '100644', type: 'blob', sha: consSha });
      }
    }

    var existingIdx = -1;
    for (var k = 0; k < manifest.issues.length; k++) {
      if (manifest.issues[k] && manifest.issues[k].date === b.date) {
        existingIdx = k;
        break;
      }
    }
    var issueEntry = existingIdx >= 0 ? Object.assign({}, manifest.issues[existingIdx]) : {};
    issueEntry.date = b.date;
    issueEntry.label = issueEntry.label || b.label;
    issueEntry.path = archPath;
    if (!preserveArchive) issueEntry.compression = 'base64gzip';
    issueEntry.gemi_tabs = Boolean(b.gemiGzB64Text || b.gemiPublicText) || issueEntry.gemi_tabs === true;
    if (b.date === '2026-11-07') issueEntry.gemi_script = 'assets/20261107/gemi-reporter.js';
    if (b.gemiGzB64Text) {
      issueEntry.gemi_json = 'data/gemi/' + b.date + '.json.gz.b64.txt';
      issueEntry.gemi_data = './data/gemi/' + b.date + '.json';
    }
    if (b.consensusText && OCHAP_PRESS_VALID_CONSENSUS_(b.consensusText, b.date)) {
      issueEntry.consensus_json = 'data/consensus/' + b.date + '.json';
    }
    if (effectiveTimingCtx && effectiveTimingCtx._pairEvidenceVerified) {
      if (!issueEntry.forecast_sha256 && effectiveTimingCtx.forecast_sha256) {
        issueEntry.forecast_sha256 = effectiveTimingCtx.forecast_sha256;
      }
      if (!issueEntry.publication_timing_checked_at && effectiveTimingCtx.publication_timing_checked_at) {
        issueEntry.publication_timing_checked_at = effectiveTimingCtx.publication_timing_checked_at;
      }
      if (!issueEntry.gemi_public_sha256 || !issueEntry.gemi_first_publication_confirmed_at_jst) {
        issueEntry.gemi_public_sha256 = effectiveTimingCtx.gemi_public_sha256;
        issueEntry.gemi_first_publication_confirmed_at_jst = effectiveTimingCtx.gemi_first_publication_confirmed_at_jst;
      }
    }
    if (oldGemiSha) {
      issueEntry.gemi_public_sha256 = b.gemiPublicSha;
      if (issueEntry.gemi_first_publication_confirmed_at_jst) {
        issueEntry.gemi_timing_public_sha256 = issueEntry.gemi_timing_public_sha256 || oldConsensusSha || oldGemiSha;
      }
    }
    issueEntry.ochap_status = issueEntry.ochap_status || (issueEntry.forecast_sha256 ? 'published_original_preserved' : b.ochapStatus);
    issueEntry.gemi_status = b.gemiStatus;

    if (existingIdx >= 0) {
      manifest.issues[existingIdx] = issueEntry;
    } else {
      manifest.issues.unshift(issueEntry);
    }
  }

  if (!publishedDates.length) {
    return {
      status: 'SKIPPED_WAITING_FOR_BASE_HTML_ARCHIVE',
      checkedAtJst: OCHAP_PRESS_NOW_JST_()
    };
  }

  manifest.issues.sort(function(a, b) {
    return String(b.date || '').localeCompare(String(a.date || ''));
  });
  var newestDate = manifest.issues[0].date;
  manifest.default_date = newestDate;
  manifest.latest = newestDate;

  var updatedIdxStr = JSON.stringify(manifest, null, 2) + '\n';
  var updatedIdxSha = OCHAP_PRESS_CREATE_BLOB_(apiBase, updatedIdxStr, token);
  treeEntries.push({ path: 'data/issue-index.json', mode: '100644', type: 'blob', sha: updatedIdxSha });

  OCHAP_PRESS_ASSERT_DAILY_TREE_(treeEntries, publishedDates);

  var newTree = OCHAP_PRESS_GH_REQ_(apiBase + '/git/trees', 'post', {
    base_tree: baseTreeSha,
    tree: treeEntries
  }, token);

  if (newTree.sha === baseTreeSha) {
    return {
      status: 'IDEMPOTENT_NO_GIT_CHANGES',
      publishedDates: publishedDates,
      previousHeadSha: headSha,
      commitSha: headSha
    };
  }

  var commitMsg = 'publish(press): auto-sync ' + publishedDates.join(', ') + ' via GAS v' + cfg.version;
  var newCommit = OCHAP_PRESS_GH_REQ_(apiBase + '/git/commits', 'post', {
    message: commitMsg,
    tree: newTree.sha,
    parents: [headSha]
  }, token);

  var currentRef = OCHAP_PRESS_GH_REQ_(apiBase + '/git/ref/heads/' + cfg.branch, 'get', null, token);
  if (currentRef.object.sha !== headSha) throw new Error('HEAD_CONFLICT before newspaper ref update');

  OCHAP_PRESS_GH_REQ_(apiBase + '/git/refs/heads/' + cfg.branch, 'patch', {
    sha: newCommit.sha,
    force: false
  }, token);

  var verifiedRef = OCHAP_PRESS_GH_REQ_(apiBase + '/git/ref/heads/' + cfg.branch, 'get', null, token);
  if (verifiedRef.object.sha !== newCommit.sha) throw new Error('Branch advanced during verification; check commit before retry');
  return {
    status: 'PUBLISHED_SUCCESS',
    publishedDates: publishedDates,
    previousHeadSha: headSha,
    commitSha: newCommit.sha,
    treeSha: newTree.sha,
    defaultDate: newestDate,
    publishedAtJst: OCHAP_PRESS_NOW_JST_()
  };
}

function OCHAP_PRESS_ASSERT_DAILY_TREE_(entries, dates) {
  var allowed = new Set(['data/issue-index.json']);
  dates.forEach(function(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('INVALID_PUBLICATION_DATE');
    allowed.add('archives/' + date + '.html.gz.b64.txt');
    allowed.add('ochap_press_' + date + '.html');
    allowed.add('data/gemi/' + date + '.json');
    allowed.add('data/gemi/' + date + '.json.gz.b64.txt');
    allowed.add('data/consensus/' + date + '.json');
  });
  var seen = new Set();
  entries.forEach(function(entry) {
    if (!entry || !allowed.has(entry.path) || seen.has(entry.path) ||
        entry.mode !== '100644' || entry.type !== 'blob' || !/^[a-f0-9]{40}$/.test(entry.sha || '')) {
      throw new Error('PATH_NOT_ALLOWED for newspaper tree');
    }
    seen.add(entry.path);
  });
  if (!seen.has('data/issue-index.json')) throw new Error('ISSUE_INDEX_MISSING');
}

function OCHAP_PRESS_READ_GITHUB_TEXT_(apiBase, path, ref, token) {
  var meta;
  try {
    meta = OCHAP_PRESS_GH_REQ_(apiBase + '/contents/' + path + '?ref=' + ref, 'get', null, token);
  } catch (error) {
    if (String(error.message).indexOf('GitHub API HTTP 404 on GET ') === 0) return null;
    throw error;
  }
  var blob = OCHAP_PRESS_GH_REQ_(apiBase + '/git/blobs/' + meta.sha, 'get', null, token);
  return Utilities.newBlob(Utilities.base64Decode(blob.content.replace(/\s+/g, ''))).getDataAsString('UTF-8');
}

function OCHAP_PRESS_CREATE_BLOB_(apiBase, utf8Content, token) {
  var bytes = Utilities.newBlob(utf8Content, 'application/octet-stream').getBytes();
  var b64 = Utilities.base64Encode(bytes);
  var res = OCHAP_PRESS_GH_REQ_(apiBase + '/git/blobs', 'post', {
    content: b64,
    encoding: 'base64'
  }, token);
  var header = Utilities.newBlob('blob ' + bytes.length + '\u0000').getBytes();
  var expectedGitSha1 = OCHAP_PRESS_HEX_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_1, header.concat(bytes)));
  if (String(res.sha || '').toLowerCase() !== expectedGitSha1.toLowerCase()) {
    throw new Error('Git blob SHA-1 mismatch: expected ' + expectedGitSha1 + ' got ' + res.sha);
  }
  return res.sha;
}

function OCHAP_PRESS_GH_REQ_(url, method, payloadObj, token) {
  var params = {
    method: method.toUpperCase(),
    muteHttpExceptions: true,
    headers: {
      'Authorization': 'Bearer ' + token,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'OchaP-Press-GAS-Publisher/1.5'
    }
  };
  if (payloadObj !== null && payloadObj !== undefined) {
    params.contentType = 'application/json';
    params.payload = JSON.stringify(payloadObj);
  }
  var resp = UrlFetchApp.fetch(url, params);
  var code = resp.getResponseCode();
  var text = resp.getContentText();
  if (code < 200 || code >= 300) {
    throw new Error('GitHub API HTTP ' + code + ' on ' + method.toUpperCase() + ' ' + url + ': ' + text.slice(0, 300));
  }
  return JSON.parse(text);
}

function OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, name) {
  var it = folder.getFilesByName(name);
  var best = null;
  while (it.hasNext()) {
    var f = it.next();
    if (!best || f.getLastUpdated().getTime() > best.getLastUpdated().getTime()) {
      best = f;
    }
  }
  return best;
}

function OCHAP_PRESS_READ_RECEIPT_(folder, dateStr, cfg) {
  var f = OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, cfg.receiptPrefix + dateStr + '.json');
  if (!f) return null;
  try {
    return JSON.parse(f.getBlob().getDataAsString('UTF-8'));
  } catch (_) {
    return null;
  }
}

function OCHAP_PRESS_WRITE_RECEIPT_(folder, dateStr, receiptObj, cfg) {
  var name = cfg.receiptPrefix + dateStr + '.json';
  var body = JSON.stringify(receiptObj, null, 2);
  var existing = OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, name);
  if (existing) {
    existing.setContent(body);
    return existing.getId();
  }
  var created = folder.createFile(Utilities.newBlob(body, 'application/json', name));
  return created.getId();
}

function OCHAP_PRESS_SHA256_HEX_(bytes) {
  return OCHAP_PRESS_HEX_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes));
}

function OCHAP_PRESS_HEX_(digestBytes) {
  return digestBytes.map(function(b) {
    var v = (b < 0) ? b + 256 : b;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
}

function OCHAP_PRESS_NOW_JST_() {
  return Utilities.formatDate(new Date(), 'Asia/Tokyo', "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function OCHAP_PRESS_PUBLISHER_STATUS() {
  var p = PropertiesService.getScriptProperties();
  var out = {
    schema: 'ochap.press.publisher.status.v1',
    version: OCHAP_PRESS_PUBLISHER_CFG.version,
    pressTokenConfigured: Boolean(p.getProperty('OCHAP_PRESS_GITHUB_TOKEN')),
    fallbackReadTokenConfigured: Boolean(p.getProperty('OCHAP_GITHUB_READ_TOKEN')),
    publisherTriggers: ScriptApp.getProjectTriggers().filter(function(t) { return t.getHandlerFunction() === 'OCHAP_PRESS_GITHUB_PUBLISH_TICK'; }).length
  };
  console.log(JSON.stringify(out));
  return out;
}

function OCHAP_PRESS_PUBLISHER_CHECK_TODAY() {
  var cfg = OCHAP_PRESS_PUBLISHER_CFG;
  var today = OCHAP_PRESS_NOW_JST_().slice(0, 10);
  var folder = DriveApp.getFolderById(cfg.pressDriveFolderId);
  var receipt = OCHAP_PRESS_READ_RECEIPT_(folder, today, cfg);
  var bundle = OCHAP_PRESS_LOAD_DRIVE_ISSUE_BUNDLE_(folder, today, cfg, receipt);
  var result = {
    date: today,
    version: cfg.version,
    readOnly: true,
    status: bundle ? (OCHAP_PRESS_RECEIPT_MATCHES_(receipt, bundle) ? 'IDEMPOTENT_SKIP' : 'CHECK_INPUT_DIFF')
      : 'WAITING_FOR_ISSUE_INPUTS',
    consensusDriveSha256: bundle && bundle.consensusSha256,
    receiptConsensusIdMatch: Boolean(bundle && receipt && bundle.consensusJsonFileId &&
      bundle.consensusJsonFileId === receipt.consensus_json_drive_file_id)
  };
  if (receipt && receipt.date === today && receipt.status === 'PUBLISHED_AND_GIT_COMMIT_VERIFIED') {
    try {
      result.pages_http_evidence = OCHAP_PRESS_PAGES_RECHECK_(receipt, today, OCHAP_PRESS_GET_TOKEN_(), cfg);
    } catch (e) {
      result.pages_http_evidence = { verified: false, reason: 'READONLY_CHECK_UNAVAILABLE' };
    }
  }
  console.log(JSON.stringify(result));
  return result;
}

function OCHAP_PRESS_VALID_CONSENSUS_(text, date, expectedGemiSha) {
  try {
    var x = JSON.parse(text);
    return x.schema_version === 'ochap.public.consensus.v1' && x.date === date &&
      (!expectedGemiSha || x.gemi_public_sha256 === expectedGemiSha) && Array.isArray(x.races) && x.races.length > 0 && x.races.every(function(r) { return Array.isArray(r.exacta) && Array.isArray(r.trifecta); });
  } catch (_) {
    return false;
  }
}

function OCHAP_PRESS_FIND_OCHA_FORECAST_(folder, dateStr) {
  var compactDate = dateStr.replace(/-/g, '');
  return OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, 'OchaP_predictions_' + compactDate + '_M0_v1.json') ||
    OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, 'OchaP_predictions_' + compactDate + '_M0_reference_v1.json') ||
    OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, 'OchaP_' + compactDate + '_M0_v1.json') ||
    OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, 'OchaP_' + compactDate + '_M0_reference_v1.json');
}

function OCHAP_PRESS_SAVE_GENERATED_CONSENSUS_(folder, bundle, text, gemiVersion) {
  var name = 'consensus_' + bundle.date + (gemiVersion ? '_gemi_' + gemiVersion : '') + '.json';
  var file = OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, name);
  var savedText = file ? file.getBlob().getDataAsString('UTF-8') : null;
  if (file && (!OCHAP_PRESS_VALID_CONSENSUS_(savedText, bundle.date) ||
      JSON.stringify(OCHAP_PRESS_CONSENSUS_CONTENT_(savedText)) !==
      JSON.stringify(OCHAP_PRESS_CONSENSUS_CONTENT_(text)))) {
    throw new Error('Existing Drive consensus needs review');
  }
  if (!file) {
    file = folder.createFile(name, text, 'application/json');
    savedText = text;
  }
  var sha = OCHAP_PRESS_TEXT_SHA256_(savedText);
  var id = file.getId();
  if (OCHAP_PRESS_SHA256_HEX_(DriveApp.getFileById(id).getBlob().getBytes()) !== sha) {
    throw new Error('Drive consensus readback SHA mismatch');
  }
  bundle.consensusText = savedText;
  bundle.consensusSha256 = sha;
  bundle.consensusJsonFileId = id;
}

function OCHAP_PRESS_TIMESTAMP_(value, date) {
  if (typeof value !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return NaN;
  var ms = Date.parse(value);
  if (!Number.isFinite(ms) || Utilities.formatDate(new Date(ms), 'Asia/Tokyo', 'yyyy-MM-dd') !== date) return NaN;
  return ms;
}

function OCHAP_PRESS_CANONICAL_JSON_(value) {
  return JSON.stringify(value, function(_, part) {
    if (!part || typeof part !== 'object' || Array.isArray(part)) return part;
    var ordered = Object.create(null);
    Object.keys(part).sort().forEach(function(key) { ordered[key] = part[key]; });
    return ordered;
  });
}

function OCHAP_PRESS_SAME_GEMI_PREDICTIONS_(previous, current, date) {
  var old = JSON.parse(previous);
  var next = JSON.parse(current);
  if (old.date !== date || next.date !== date || old.reporter !== 'gemi' ||
      next.reporter !== 'gemi' || !old.races || !next.races) return false;
  var compatible = Object.keys(next.races).every(function(id) {
    var priorRace = old.races[id];
    if (!priorRace) return false;
    var before = priorRace.diagrams || {};
    var after = next.races[id].diagrams || {};
    if (before.pause_1m_turn_svg !== true || after.pause_1m_turn_svg !== true) return true;
    ['escape_branch', 'collapse_branch'].forEach(function(name) {
      var orig = before[name];
      var changed = after[name];
      if (!orig || !changed || orig.winner != null) return;
      var head = name === 'escape_branch' ? 1 :
        Number(String(((priorRace.bets || {}).reverse || [])[0] || '').split('-')[0]);
      var permitted = Number(orig.paused_winner_reference || head);
      if (Number.isInteger(permitted) && permitted >= 1 && permitted <= 6 &&
          Number(changed.winner) === permitted) changed.winner = orig.winner;
    });
    ['reverse_summary', 'navi_summary'].forEach(function(name) {
      if (!Object.prototype.hasOwnProperty.call(before, name)) delete after[name];
    });
    return true;
  });
  return compatible && OCHAP_PRESS_CANONICAL_JSON_(old) === OCHAP_PRESS_CANONICAL_JSON_(next);
}

function OCHAP_PRESS_GEMI_REVISION_(bundle, prior, apiBase, head, token) {
  if (!prior || !(prior.gemi_data || prior.gemi_json) || !bundle.gemiPublicText) return null;
  var date = bundle.date;
  var previousSha = prior.gemi_public_sha256;
  var currentSha = bundle.gemiPublicSha;
  if (previousSha === currentSha ||
      (!previousSha && bundle.previousReceipt && bundle.driveGemiArchiveSha &&
       bundle.previousReceipt.gemi_gz_b64_sha256 === bundle.driveGemiArchiveSha &&
       bundle.previousReceipt.gemi_public_json_drive_file_id === bundle.gemiPublicJsonFileId)) return null;
  var publicPath = 'data/gemi/' + date + '.json';
  var previous = OCHAP_PRESS_READ_GITHUB_TEXT_(apiBase, publicPath, head, token);
  if (!previous && prior.gemi_json === publicPath + '.gz.b64.txt') {
    var gzipText = OCHAP_PRESS_READ_GITHUB_TEXT_(apiBase, prior.gemi_json, head, token);
    if (gzipText) previous = Utilities.ungzip(Utilities.newBlob(
      Utilities.base64Decode(gzipText.replace(/\s+/g, '')), 'application/gzip')).getDataAsString('UTF-8');
  }
  if (!previous) throw new Error('Previous Gemi publication is unavailable');
  var oldSha = OCHAP_PRESS_TEXT_SHA256_(previous);
  if (oldSha === currentSha) return null;
  if ((previousSha && previousSha !== oldSha) ||
      !OCHAP_PRESS_SAME_GEMI_PREDICTIONS_(previous, bundle.gemiPublicText, date)) {
    throw new Error('Gemi revision changes frozen prediction or provenance');
  }
  if (!bundle.gemiArchiveVerified) throw new Error('Current Gemi revision has no matching gzip');
  return oldSha;
}

function OCHAP_PRESS_REBIND_CONSENSUS_(text, date, oldSha, currentSha) {
  if (!OCHAP_PRESS_VALID_CONSENSUS_(text, date, oldSha)) {
    throw new Error('Consensus cannot be linked to the previous Gemi publication');
  }
  var original = JSON.parse(text);
  original.gemi_timing_public_sha256 = original.gemi_timing_public_sha256 || oldSha;
  original.gemi_public_sha256 = currentSha;
  return JSON.stringify(original, null, 2) + '\n';
}

function OCHAP_PRESS_READ_BOUND_JSON_(id, sha) {
  if (!id || !/^[a-f0-9]{64}$/.test(sha || '')) return null;
  var blob = DriveApp.getFileById(id).getBlob();
  if (OCHAP_PRESS_SHA256_HEX_(blob.getBytes()) !== sha) return null;
  return JSON.parse(blob.getDataAsString('UTF-8'));
}

function OCHAP_PRESS_BUILD_TIMING_CONTEXT_(folder, date, preserved, bundle) {
  var base = Object.assign({ date: date }, preserved || {});
  var compact = date.replace(/-/g, '');
  var firstPublication = OCHAP_PRESS_TIMESTAMP_(base.gemi_first_publication_confirmed_at_jst, date);
  try {
    var direct = OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(folder, 'OCHAP_M0_' + compact + '_PUBLICATION_RECEIPT.json');
    var addendum = direct ? null : OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_(
      folder, 'ochap_runtime_index_' + compact + '_ocha_publication_v1.json');
    var receipt = direct && JSON.parse(direct.getBlob().getDataAsString('UTF-8'));
    if (addendum) {
      var ref = JSON.parse(addendum.getBlob().getDataAsString('UTF-8'));
      if (ref.date === date) receipt = OCHAP_PRESS_READ_BOUND_JSON_(ref.receipt_drive_id, ref.receipt_sha256);
    }
    if (!receipt || receipt.date !== date || receipt.schema !== 'ochap.m0.publication_receipt.v1' ||
        !Array.isArray(receipt.races) || !/^[a-f0-9]{64}$/.test(receipt.sha256 || '') ||
        (base.forecast_sha256 && base.forecast_sha256 !== receipt.sha256) ||
        receipt.published_gzip_base64_sha256 !== bundle.htmlGzB64Sha256) return base;
    var manifest = OCHAP_PRESS_READ_BOUND_JSON_(receipt.target_manifest_drive_id, receipt.target_manifest_sha256);
    if (!manifest || manifest.date !== date ||
        (manifest.input_sha256 && manifest.input_sha256 !== receipt.input_sha256) ||
        !Array.isArray(manifest.race_list) || manifest.target_count !== manifest.race_list.length) return base;
    var gemiSha = OCHAP_PRESS_TEXT_SHA256_(bundle.gemiPublicText);
    if (base.gemi_public_sha256 && base.gemi_public_sha256 !== gemiSha) return base;
    var gemi = JSON.parse(bundle.gemiPublicText);
    if (gemi.date !== date || gemi.reporter !== 'gemi') return base;
    var freeze = OCHAP_PRESS_READ_BOUND_JSON_(receipt.gemi_receipt_drive_id, receipt.gemi_receipt_sha256);
    var output = freeze && freeze.outputs && freeze.outputs.gemi_public_json;
    var input = freeze && freeze.inputs && freeze.inputs.shared_input_m0_v1;
    if (!freeze || freeze.target_date !== date || !output || output.sha256 !== gemiSha || !input ||
        !bundle.gemiGzB64Text ||
        OCHAP_PRESS_SHA256_HEX_(Utilities.ungzip(Utilities.newBlob(
          Utilities.base64Decode(bundle.gemiGzB64Text), 'application/gzip')).getBytes()) !== gemiSha) return base;
    var receiptTime = OCHAP_PRESS_TIMESTAMP_(receipt.gemi_first_publication_confirmed_at_jst, date);
    var indexedTime = (base.gemi_timing_public_sha256 || base.gemi_public_sha256) === gemiSha ? firstPublication : NaN;
    var publishedAt = Number.isFinite(indexedTime) ?
      (Number.isFinite(receiptTime) && receiptTime < indexedTime ?
        receipt.gemi_first_publication_confirmed_at_jst : base.gemi_first_publication_confirmed_at_jst) :
      receipt.gemi_first_publication_confirmed_at_jst;
    var now = OCHAP_PRESS_TIMESTAMP_(OCHAP_PRESS_NOW_JST_(), date);
    if (!(OCHAP_PRESS_TIMESTAMP_(publishedAt, date) <= now)) return base;

    var official = Object.create(null);
    for (var race of manifest.race_list) {
      if (!/^v\d{1,2}-r\d{1,2}$/.test(race.race_id || '') || official[race.race_id]) return base;
      official[race.race_id] = race;
    }
    var timing = Object.create(null);
    for (var row of receipt.races) {
      if (!official[row.race_id] || timing[row.race_id]) return base;
      timing[row.race_id] = row;
    }
    if (receipt.races.length !== manifest.target_count) return base;
    var aliases = [];
    if (receipt.input_drive_id && receipt.input_drive_id === input.file_id &&
        /^[a-f0-9]{64}$/.test(input.file_sha256 || '') && receipt.input_sha256 === input.file_sha256) {
      aliases.push(input.file_sha256);
      var binding = receipt.gas_handoff && receipt.gas_handoff.binding_evidence;
      if (input.canonical_sha256 === receipt.input_canonical_sha256 &&
          (!manifest.input_canonical_sha256 || input.canonical_sha256 === manifest.input_canonical_sha256) &&
          /^[a-f0-9]{64}$/.test(input.canonical_sha256 || '')) aliases.push(input.canonical_sha256);
      if (binding && binding.parent_file_sha256 === input.file_sha256 &&
          binding.parent_legacy_object_sha256 === input.legacy_object_sha256 &&
          /^[a-f0-9]{64}$/.test(input.legacy_object_sha256 || '')) aliases.push(input.legacy_object_sha256);
    }
    return Object.assign(base, {
      forecast_sha256: receipt.sha256,
      publication_timing_checked_at: base.publication_timing_checked_at || receipt.publication_confirmed_at_jst,
      gemi_public_sha256: gemiSha,
      gemi_first_publication_confirmed_at_jst: publishedAt,
      _pairEvidenceVerified: true,
      _official: official,
      _raceTiming: timing,
      _aliases: aliases,
      _ochaInputSha: receipt.input_sha256,
      _gemiInputSha: input.file_sha256,
      _gemiFreezeReceiptAt: freeze.frozen_at,
      _htmlSha: receipt.html_sha256,
      _now: now
    });
  } catch (error) {
    console.log('PAIR_TIMING_EVIDENCE_UNAVAILABLE for ' + date + ': ' + String(error.message || error).slice(0, 160));
    return base;
  }
}

function OCHAP_PRESS_INPUT_SHAS_MATCH_(issue, ochaSha, gemiSha) {
  if (!/^[a-f0-9]{64}$/.test(ochaSha || '') || !/^[a-f0-9]{64}$/.test(gemiSha || '')) return false;
  if (!issue || !issue._pairEvidenceVerified) return ochaSha === gemiSha;
  var aliases = issue._aliases;
  if (aliases.length) return aliases.indexOf(ochaSha) >= 0 && aliases.indexOf(gemiSha) >= 0;
  return ochaSha === gemiSha && ochaSha === issue._ochaInputSha && gemiSha === issue._gemiInputSha;
}

function OCHAP_PRESS_PAIR_TIMING_VERIFIED_(date, ochaDeadline, gemiDeadline, issue, ochaSha, gemiSha,
    inputSha, gemiInputSha, raceId, ochaFreezeAt, gemiFreezeAt, gemiRaceInputSha) {
  if (!issue || !issue._pairEvidenceVerified || issue.date !== date ||
      issue.forecast_sha256 !== ochaSha || issue.gemi_public_sha256 !== gemiSha ||
      !OCHAP_PRESS_INPUT_SHAS_MATCH_(issue, inputSha, gemiInputSha) ||
      !OCHAP_PRESS_INPUT_SHAS_MATCH_(issue, inputSha, gemiRaceInputSha)) return false;
  var excluded = issue.post_deadline_reference_races || [];
  if (!Array.isArray(excluded) || excluded.indexOf(raceId) !== -1) return false;
  var official = issue._official[raceId];
  var row = issue._raceTiming[raceId];
  if (!official || !row) return false;
  var close = OCHAP_PRESS_TIMESTAMP_(official.deadline_jst, date);
  if (!Number.isFinite(close) || ![ochaDeadline, gemiDeadline, row.deadline_jst].every(function(value) {
    return OCHAP_PRESS_TIMESTAMP_(value, date) === close;
  })) return false;
  var oFreeze = OCHAP_PRESS_TIMESTAMP_(row.freeze_jst, date);
  var gFreeze = OCHAP_PRESS_TIMESTAMP_(gemiFreezeAt, date);
  var gReceipt = OCHAP_PRESS_TIMESTAMP_(issue._gemiFreezeReceiptAt, date);
  var oPublic = OCHAP_PRESS_TIMESTAMP_(row.first_publication_verified_jst, date);
  var gPublic = OCHAP_PRESS_TIMESTAMP_(issue.gemi_first_publication_confirmed_at_jst, date);
  return OCHAP_PRESS_TIMESTAMP_(ochaFreezeAt, date) === oFreeze &&
    oFreeze <= oPublic && gFreeze <= gReceipt && gReceipt <= gPublic &&
    Math.max(oPublic, gPublic) <= issue._now && issue._now < close;
}

function OCHAP_PRESS_PAIR_EVIDENCE_EXPECTED_(text, date) {
  try {
    var races = JSON.parse(text).races || {};
    var now = OCHAP_PRESS_TIMESTAMP_(OCHAP_PRESS_NOW_JST_(), date);
    return Object.values(races).some(function(race) {
      return OCHAP_PRESS_TIMESTAMP_(race.closing_at, date) > now;
    });
  } catch (_) {
    return false;
  }
}

function OCHAP_PRESS_AUTO_BUILD_CONSENSUS_(folder, dateStr, gemiPublicText, preserved, ochaFile) {
  try {
    ochaFile = ochaFile || OCHAP_PRESS_FIND_OCHA_FORECAST_(folder, dateStr);
    if (!ochaFile) return null;
    var ochaRawBytes = ochaFile.getBlob().getBytes();
    var ochaSha = OCHAP_PRESS_SHA256_HEX_(ochaRawBytes);
    var ochaObj = JSON.parse(Utilities.newBlob(ochaRawBytes).getDataAsString('UTF-8'));
    var gemiRawBytes = Utilities.newBlob(gemiPublicText, 'application/json').getBytes();
    var gemiPubSha = OCHAP_PRESS_SHA256_HEX_(gemiRawBytes);
    var gemiObj = JSON.parse(gemiPublicText);
    if (!ochaObj || !Array.isArray(ochaObj.races) || !gemiObj || !gemiObj.races) return null;

    var ochaInputSha = String(ochaObj.shared_input_sha256 || '');
    var gemiInputSha = String((gemiObj.shared_input && gemiObj.shared_input.sha256) || '');
    var inputDiffer = !OCHAP_PRESS_INPUT_SHAS_MATCH_(preserved, ochaInputSha, gemiInputSha);

    var norm3 = function(t) { return Array.isArray(t) ? (t[0] + '-' + t[1] + '-' + t[2]) : String(t || '').trim(); };
    var uniq = function(arr) {
      var out = [], seen = {};
      for (var i = 0; i < (arr || []).length; i++) {
        var x = arr[i];
        if (x && !seen[x]) { seen[x] = true; out.push(x); }
      }
      return out;
    };
    var proj2 = function(arr3) {
      var out = [], seen = {};
      for (var i = 0; i < arr3.length; i++) {
        var p = String(arr3[i]).split('-');
        if (p.length >= 2) {
          var ex = p[0] + '-' + p[1];
          if (!seen[ex]) { seen[ex] = true; out.push(ex); }
        }
      }
      return out;
    };
    var catLabel = function(cats) {
      var map = { main: '本線', reverse: '逆張り', navi: '舟券ナビ' };
      var labels = [];
      ['main', 'reverse', 'navi'].forEach(function(c) { if (cats.indexOf(c) !== -1) labels.push(map[c]); });
      return labels.length ? labels.join('＋') : '区分未確認';
    };

    var ochaByRid = {};
    ochaObj.races.forEach(function(r) { if (r && r.race_id) ochaByRid[r.race_id] = r; });
    var rids = Object.keys(ochaByRid).filter(function(rid) { return Boolean(gemiObj.races[rid]); });
    rids.sort(function(a, b) {
      var pa = a.split('-'), pb = b.split('-');
      var va = parseInt(pa[0].slice(1), 10), vb = parseInt(pb[0].slice(1), 10);
      if (va !== vb) return va - vb;
      return parseInt(pa[1].slice(1), 10) - parseInt(pb[1].slice(1), 10);
    });

    var honmeiAgree = 0, exCommonRaces = 0, exCommonTickets = 0, triCommonRaces = 0, triCommonTickets = 0;
    var outRaces = [];

    for (var idx = 0; idx < rids.length; idx++) {
      var rid = rids[idx];
      var orace = ochaByRid[rid];
      var grace = gemiObj.races[rid];
      var vNum = Number(orace.venue_number || rid.split('-')[0].slice(1));
      var rNum = Number(orace.race_number || rid.split('-')[1].slice(1));
      var vName = String(orace.venue_name || '');
      var closedIso = String(orace.closed_at_jst || grace.closing_at || '');
      var deadlineDisp = String(orace.deadline_display || (closedIso.length >= 16 ? closedIso.slice(11, 16) : ''));

      var om = orace.marks || {};
      var oMarks = ['◎', '○', '▲', '△'].map(function(k) { return om[k] != null ? String(om[k]) : ''; }).filter(Boolean);
      var gm = grace.marks || {};
      var gMarks = ['main', 'second', 'third', 'fourth'].map(function(k) { return gm[k] != null ? String(gm[k]) : ''; }).filter(Boolean);
      var hMatch = Boolean(oMarks.length && gMarks.length && oMarks[0] === gMarks[0]);
      if (hMatch) honmeiAgree++;

      var oMain = uniq((orace.main || []).map(norm3));
      var oRev = uniq(((orace.reverse || orace.gyakubari) || []).map(norm3));
      var oNavi = uniq(((orace.navi && orace.navi.tickets) || []).map(norm3));

      var gb = grace.bets || {};
      var gMain = uniq((gb.main || []).map(norm3));
      var gRev = uniq((gb.reverse || []).map(norm3));
      var gNavi = uniq((gb.navi || []).map(norm3));

      var o2 = proj2(oMain);
      var g2 = proj2(gMain);
      var exCommon = o2.filter(function(t) { return g2.indexOf(t) !== -1; });
      if (exCommon.length) { exCommonRaces++; exCommonTickets += exCommon.length; }

      var o3 = uniq(oMain.concat(oRev).concat(oNavi));
      var g3 = uniq(gMain.concat(gRev).concat(gNavi));
      var triCommon = o3.filter(function(t) { return g3.indexOf(t) !== -1; });
      if (triCommon.length) { triCommonRaces++; triCommonTickets += triCommon.length; }

      var triCats = triCommon.map(function(t) {
        var oc = ['main', 'reverse', 'navi'].filter(function(c) {
          return (c === 'main' ? oMain : (c === 'reverse' ? oRev : oNavi)).indexOf(t) !== -1;
        });
        var gc = ['main', 'reverse', 'navi'].filter(function(c) {
          return (c === 'main' ? gMain : (c === 'reverse' ? gRev : gNavi)).indexOf(t) !== -1;
        });
        return { t: t, ticket: t, oc: catLabel(oc), gc: catLabel(gc), ocha_categories: oc, gemi_categories: gc };
      });

      outRaces.push({
        race_id: rid,
        venue: vName,
        venue_code: vNum,
        venue_number: vNum,
        venue_name: vName,
        race_no: rNum,
        race_number: rNum,
        deadline: closedIso,
        deadline_display: deadlineDisp,
        pair_timing_eligible: OCHAP_PRESS_PAIR_TIMING_VERIFIED_(dateStr,
          orace.closed_at_jst, grace.closing_at, preserved, ochaSha, gemiPubSha,
          String(orace.shared_input_sha256 || ochaInputSha), gemiInputSha, rid, orace.frozen_at_jst, grace.freeze_at, grace.input_sha256),
        input_versions_differ: inputDiffer,
        honmei_match: hMatch,
        ocha_marks: oMarks,
        gemi_marks: gMarks,
        ocha_method: String(orace.main_predicted_method || ''),
        gemi_method: String(grace.predicted_method || ''),
        exacta: exCommon,
        exacta_common: exCommon,
        trifecta: triCommon,
        trifecta_common: triCommon,
        trifecta_categories: triCats,
        reporters: {
          ocha: { '2': o2, '3': o3, categories: { main: oMain, reverse: oRev, navi: oNavi } },
          gemi: { '2': g2, '3': g3, categories: { main: gMain, reverse: gRev, navi: gNavi } }
        },
        result: null
      });
    }

    var built = {
      schema_version: 'ochap.public.consensus.v1',
      schema_extension: 'ochap.bc.consensus.followup.v1',
      date: dateStr,
      edition: 'M0',
      generated_at_jst: OCHAP_PRESS_NOW_JST_(),
      snapshot_at_jst: OCHAP_PRESS_NOW_JST_(),
      reference_only: true,
      formal_pair_verified: false,
      formal_bc_eligible: false,
      input_versions_differ: inputDiffer,
      ocha_frozen_sha256: ochaSha,
      gemi_public_sha256: gemiPubSha,
      source_hashes: { ocha: ochaSha, gemi: gemiPubSha },
      total_races: outRaces.length,
      coverage: { expected_races: Number(ochaObj.target_count || outRaces.length), paired_races: outRaces.length, missing_races: Math.max(0, Number(ochaObj.target_count || outRaces.length) - outRaces.length) },
      metrics: {
        '2': { hits: 0, n: 0, hit_rate_pct: null, return_rate_pct: null, profit_yen: null, finance_races: 0, ticket_points: exCommonTickets },
        '3': { hits: 0, n: 0, hit_rate_pct: null, return_rate_pct: null, profit_yen: null, finance_races: 0, ticket_points: triCommonTickets }
      },
      summary: {
        honmei_agree_races: honmeiAgree,
        exacta_common_races: exCommonRaces,
        exacta_common_tickets: exCommonTickets,
        trifecta_common_races: triCommonRaces,
        trifecta_common_tickets: triCommonTickets
      },
      races: outRaces
    };
    return JSON.stringify(built, null, 2);
  } catch (e) {
    console.log('OCHAP_PRESS_AUTO_BUILD_CONSENSUS_ error: ' + String(e && e.message ? e.message : e));
    return null;
  }
}

function OCHAP_PRESS_EXTRACT_OCHA_FROM_HTML_(htmlStr, dateStr, preservedEntry) {
  if (!htmlStr) return null;
  var forecastSha = (preservedEntry && preservedEntry.forecast_sha256) ? String(preservedEntry.forecast_sha256) : '';
  if (!forecastSha) {
    var shaMatch = /forecast_sha256!=='([0-9a-f]{64})'/i.exec(htmlStr);
    if (shaMatch) forecastSha = shaMatch[1];
  }
  var races = [];
  var articleRegex = /<article\b([^>]*)>([\s\S]*?)<\/article>/gi;
  var m;
  var seenRace = Object.create(null);
  while ((m = articleRegex.exec(htmlStr)) !== null) {
    var idMatch = /\s+id\s*=\s*(["'])(v\d{1,2}-r\d{1,2})\1/i.exec(m[1]);
    if (!idMatch) continue;
    var rid = idMatch[2].toLowerCase();
    if (seenRace[rid]) return null;
    seenRace[rid] = true;
    var body = m[2];
    var parts = rid.split('-');
    var vNum = parseInt(parts[0].slice(1), 10);
    var rNum = parseInt(parts[1].slice(1), 10);

    var h2Match = /<h2>([^<]+)<\/h2>/i.exec(body);
    var h2Text = h2Match ? h2Match[1] : '';
    var vNameMatch = /^(\S+)\s+\d+R/.exec(h2Text.replace(/\u3000/g, ' ').trim());
    var vName = vNameMatch ? vNameMatch[1] : '';

    var dlAttrMatch = /\s+data-deadline\s*=\s*(["'])([^"']+)\1/i.exec(m[1]);
    var dlMatch = /締切\s*(\d{2}:\d{2})/.exec(h2Text);
    var dlDisp = dlMatch ? dlMatch[1] : '';
    var closedIso = dlAttrMatch ? dlAttrMatch[2] : (dlDisp ? (dateStr + 'T' + dlDisp + ':00+09:00') : '');

    var marks = {};
    var leadMatch = /<p\s+class="lead">([\s\S]*?)<\/p>/i.exec(body);
    if (leadMatch) {
      var leadHtml = leadMatch[1];
      ['◎', '○', '▲', '△'].forEach(function(sym) {
        var rm = new RegExp(sym + '<span[^>]*>([1-6])<\/span>').exec(leadHtml);
        if (rm) marks[sym] = parseInt(rm[1], 10);
      });
    }

    var method = '';
    var methMatch = /予想決まり手[:：]\s*(?:<span[^>]*>[1-6]<\/span>\s*)?([^<]+)<\/b>/i.exec(body);
    if (methMatch) method = methMatch[1].trim();

    var extractTicketsFromDiv = function(divHtml) {
      if (!divHtml) return [];
      var out = [];
      var boat = '<span\\b[^>]*>\\s*([1-6])\\s*<\\/span>';
      var dash = '\\s*(?:-|<span\\b[^>]*>\\s*-\\s*<\\/span>)\\s*';
      var tm = new RegExp(boat + dash + boat + dash + boat, 'gi');
      var hit;
      while ((hit = tm.exec(divHtml)) !== null) {
        if (new Set(hit.slice(1, 4)).size === 3) out.push(hit[1] + '-' + hit[2] + '-' + hit[3]);
      }
      return out;
    };

    var mainSec = /<h3>本線[^<]*<\/h3>\s*<div\s+class="tickets[^"]*">([\s\S]*?)<\/div>/i.exec(body);
    var revSec = /<h3>逆張り[^<]*<\/h3>\s*<div\s+class="tickets[^"]*">([\s\S]*?)<\/div>/i.exec(body);
    var naviSec = /<h3>舟券ナビ[\s\S]*?<\/h3>\s*<div\s+class="tickets[^"]*">([\s\S]*?)<\/div>/i.exec(body);

    races.push({
      race_id: rid,
      venue_number: vNum,
      venue_name: vName,
      race_number: rNum,
      closed_at_jst: closedIso,
      deadline_display: dlDisp,
      marks: marks,
      main_predicted_method: method,
      main: extractTicketsFromDiv(mainSec ? mainSec[1] : ''),
      reverse: extractTicketsFromDiv(revSec ? revSec[1] : ''),
      navi: { tickets: extractTicketsFromDiv(naviSec ? naviSec[1] : '') }
    });
  }
  if (!races.length) return null;
  return {
    target_date: dateStr,
    target_count: races.length,
    forecast_sha256: forecastSha,
    formal_bc_eligible: false,
    races: races
  };
}

function OCHAP_PRESS_BUILD_CONSENSUS_FROM_HTML_(dateStr, rawHtml, gemiPublicText, preservedEntry) {
  try {
    var ochaObj = OCHAP_PRESS_EXTRACT_OCHA_FROM_HTML_(rawHtml, dateStr, preservedEntry);
    if (!ochaObj || !Array.isArray(ochaObj.races) || !ochaObj.races.length) return null;
    var ochaSha = ochaObj.forecast_sha256 || (preservedEntry && preservedEntry.forecast_sha256) || OCHAP_PRESS_SHA256_HEX_(Utilities.newBlob(rawHtml, 'text/html').getBytes());
    var gemiRawBytes = Utilities.newBlob(gemiPublicText, 'application/json').getBytes();
    var gemiPubSha = OCHAP_PRESS_SHA256_HEX_(gemiRawBytes);
    var gemiObj = JSON.parse(gemiPublicText);
    if (!gemiObj || !gemiObj.races) return null;

    var htmlVerified = preservedEntry && preservedEntry._htmlSha &&
      preservedEntry._htmlSha === OCHAP_PRESS_TEXT_SHA256_(rawHtml);
    var ochaInputSha = String((preservedEntry && (preservedEntry._ochaInputSha ||
      (preservedEntry.reporters && preservedEntry.reporters.ocha && preservedEntry.reporters.ocha.input_sha256))) || '');
    var gemiInputSha = String((gemiObj.shared_input && gemiObj.shared_input.sha256) || '');
    var inputDiffer = !OCHAP_PRESS_INPUT_SHAS_MATCH_(preservedEntry, ochaInputSha, gemiInputSha);

    var norm3 = function(t) { return Array.isArray(t) ? (t[0] + '-' + t[1] + '-' + t[2]) : String(t || '').trim(); };
    var uniq = function(arr) {
      var out = [], seen = {};
      for (var i = 0; i < (arr || []).length; i++) {
        var x = arr[i];
        if (x && !seen[x]) { seen[x] = true; out.push(x); }
      }
      return out;
    };
    var proj2 = function(arr3) {
      var out = [], seen = {};
      for (var i = 0; i < arr3.length; i++) {
        var p = String(arr3[i]).split('-');
        if (p.length >= 2) {
          var ex = p[0] + '-' + p[1];
          if (!seen[ex]) { seen[ex] = true; out.push(ex); }
        }
      }
      return out;
    };
    var catLabel = function(cats) {
      var map = { main: '本線', reverse: '逆張り', navi: '舟券ナビ' };
      var labels = [];
      ['main', 'reverse', 'navi'].forEach(function(c) { if (cats.indexOf(c) !== -1) labels.push(map[c]); });
      return labels.length ? labels.join('＋') : '区分未確認';
    };

    var ochaByRid = {};
    ochaObj.races.forEach(function(r) { if (r && r.race_id) ochaByRid[r.race_id] = r; });
    var rids = Object.keys(ochaByRid).filter(function(rid) { return Boolean(gemiObj.races[rid]); });
    rids.sort(function(a, b) {
      var pa = a.split('-'), pb = b.split('-');
      var va = parseInt(pa[0].slice(1), 10), vb = parseInt(pb[0].slice(1), 10);
      if (va !== vb) return va - vb;
      return parseInt(pa[1].slice(1), 10) - parseInt(pb[1].slice(1), 10);
    });

    var honmeiAgree = 0, exCommonRaces = 0, exCommonTickets = 0, triCommonRaces = 0, triCommonTickets = 0;
    var outRaces = [];

    for (var idx = 0; idx < rids.length; idx++) {
      var rid = rids[idx];
      var orace = ochaByRid[rid];
      var grace = gemiObj.races[rid];
      var vNum = Number(orace.venue_number || rid.split('-')[0].slice(1));
      var rNum = Number(orace.race_number || rid.split('-')[1].slice(1));
      var vName = String(orace.venue_name || '');
      var closedIso = String(grace.closing_at || orace.closed_at_jst || '');
      var deadlineDisp = String(orace.deadline_display || (closedIso.length >= 16 ? closedIso.slice(11, 16) : ''));

      var row = htmlVerified && preservedEntry._raceTiming && preservedEntry._raceTiming[rid];
      var timingEligible = Boolean(row) && OCHAP_PRESS_PAIR_TIMING_VERIFIED_(dateStr, orace.closed_at_jst,
        grace.closing_at, preservedEntry, ochaSha, gemiPubSha, ochaInputSha, gemiInputSha, rid, row.freeze_jst,
        grace.freeze_at, grace.input_sha256);

      var om = orace.marks || {};
      var oMarks = ['◎', '○', '▲', '△'].map(function(k) { return om[k] != null ? String(om[k]) : ''; }).filter(Boolean);
      var gm = grace.marks || {};
      var gMarks = ['main', 'second', 'third', 'fourth'].map(function(k) { return gm[k] != null ? String(gm[k]) : ''; }).filter(Boolean);
      var hMatch = Boolean(oMarks.length && gMarks.length && oMarks[0] === gMarks[0]);
      if (hMatch) honmeiAgree++;

      var oMain = uniq((orace.main || []).map(norm3));
      var oRev = uniq(((orace.reverse || orace.gyakubari) || []).map(norm3));
      var oNavi = uniq(((orace.navi && orace.navi.tickets) || []).map(norm3));

      var gb = grace.bets || {};
      var gMain = uniq((gb.main || []).map(norm3));
      var gRev = uniq((gb.reverse || []).map(norm3));
      var gNavi = uniq((gb.navi || []).map(norm3));

      var o2 = proj2(oMain);
      var g2 = proj2(gMain);
      var exCommon = o2.filter(function(t) { return g2.indexOf(t) !== -1; });
      if (exCommon.length) { exCommonRaces++; exCommonTickets += exCommon.length; }

      var o3 = uniq(oMain.concat(oRev).concat(oNavi));
      var g3 = uniq(gMain.concat(gRev).concat(gNavi));
      var triCommon = o3.filter(function(t) { return g3.indexOf(t) !== -1; });
      if (triCommon.length) { triCommonRaces++; triCommonTickets += triCommon.length; }

      var triCats = triCommon.map(function(t) {
        var oc = ['main', 'reverse', 'navi'].filter(function(c) {
          return (c === 'main' ? oMain : (c === 'reverse' ? oRev : oNavi)).indexOf(t) !== -1;
        });
        var gc = ['main', 'reverse', 'navi'].filter(function(c) {
          return (c === 'main' ? gMain : (c === 'reverse' ? gRev : gNavi)).indexOf(t) !== -1;
        });
        return { t: t, ticket: t, oc: catLabel(oc), gc: catLabel(gc), ocha_categories: oc, gemi_categories: gc };
      });

      outRaces.push({
        race_id: rid,
        venue: vName,
        venue_code: vNum,
        venue_number: vNum,
        venue_name: vName,
        race_no: rNum,
        race_number: rNum,
        deadline: closedIso,
        deadline_display: deadlineDisp,
        pair_timing_eligible: timingEligible,
        input_versions_differ: inputDiffer,
        honmei_match: hMatch,
        ocha_marks: oMarks,
        gemi_marks: gMarks,
        ocha_method: String(orace.main_predicted_method || ''),
        gemi_method: String(grace.predicted_method || ''),
        exacta: exCommon,
        exacta_common: exCommon,
        trifecta: triCommon,
        trifecta_common: triCommon,
        trifecta_categories: triCats,
        reporters: {
          ocha: { '2': o2, '3': o3, categories: { main: oMain, reverse: oRev, navi: oNavi } },
          gemi: { '2': g2, '3': g3, categories: { main: gMain, reverse: gRev, navi: gNavi } }
        },
        result: null
      });
    }

    var built = {
      schema_version: 'ochap.public.consensus.v1',
      schema_extension: 'ochap.bc.consensus.followup.v1',
      date: dateStr,
      edition: 'M0',
      generated_at_jst: OCHAP_PRESS_NOW_JST_(),
      snapshot_at_jst: OCHAP_PRESS_NOW_JST_(),
      reference_only: true,
      formal_pair_verified: false,
      formal_bc_eligible: false,
      input_versions_differ: inputDiffer,
      shared_input_sha256: gemiInputSha || ochaInputSha,
      ocha_frozen_sha256: ochaSha,
      gemi_public_sha256: gemiPubSha,
      source_hashes: { ocha: ochaSha, gemi: gemiPubSha },
      total_races: outRaces.length,
      coverage: { expected_races: Number(ochaObj.target_count || outRaces.length), paired_races: outRaces.length, missing_races: Math.max(0, Number(ochaObj.target_count || outRaces.length) - outRaces.length) },
      metrics: {
        '2': { hits: 0, n: 0, hit_rate_pct: null, return_rate_pct: null, profit_yen: null, finance_races: 0, ticket_points: exCommonTickets },
        '3': { hits: 0, n: 0, hit_rate_pct: null, return_rate_pct: null, profit_yen: null, finance_races: 0, ticket_points: triCommonTickets }
      },
      summary: {
        honmei_agree_races: honmeiAgree,
        exacta_common_races: exCommonRaces,
        exacta_common_tickets: exCommonTickets,
        trifecta_common_races: triCommonRaces,
        trifecta_common_tickets: triCommonTickets
      },
      races: outRaces
    };
    return JSON.stringify(built, null, 2);
  } catch (e) {
    console.log('OCHAP_PRESS_BUILD_CONSENSUS_FROM_HTML_ error: ' + String(e && e.message ? e.message : e));
    return null;
  }
}
