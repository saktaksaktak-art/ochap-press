'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const source=fs.readFileSync('assets/gemi-reporter.js','utf8');
const audit=fs.readFileSync('scripts/r05_policy_review.js','utf8');
const transport=fs.readFileSync('scripts/r05_browser_transport.js','utf8');
function between(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
function replace(s,a,b){assert.equal(s.split(a).length,2,a.slice(0,80));return s.replace(a,()=>b);}
let core=between(audit,'  const POLICY=','const digest=');
let assess=between(audit,'function assess(','module.exports=');
assess=replace(assess,"function assess(bytes,encoding,issue,projection,raceId){","function assessPacket(packet,issue,projection,raceId){");
assess=replace(assess," let packet;\n try{packet=decodePayload(bytes,encoding)}catch(_){return answer('UNVERIFIED_HOLD','payload_unreadable',false)}\n","");
assess=replace(assess,"if(validSha(pin)&&pin!==sha256)","if(validSha(pin)&&validSha(sha256)&&pin!==sha256)");
let s=replace(source,"  'use strict';","  'use strict';\n"+core+assess+"\n"+transport);
s=replace(s,between(source,'  function isInputShaMismatch(rec) {','  function gemiQuickBanner('),'');
s=replace(s,between(source,'  async function loadGemiIssueData(date) {','  function syncFloatingSwitch()'),'');
s=s.replaceAll('if (isInputShaMismatch(rec)) {','if (!r05Decision(raceId).display) {');
assert.ok(!s.includes('isInputShaMismatch'));
s=s.replaceAll('共通入力SHA-256不一致のため表示を停止しました。','原稿を確認できません。').replaceAll('共通入力ハッシュ不一致のため表示を停止しました。','原稿を確認できません。').replaceAll('共通入力SHA-256不一致','原稿を確認できません。');
s=replace(s,"if (rowInfo.gemiInitialCells) return rowInfo.gemiInitialCells;","if (rowInfo.gemiInitialCells && !r05Blocked && !validSha(r05Issue()?.gemi_public_payload_sha256) && !r05Packet) return rowInfo.gemiInitialCells;");
s=replace(s,"if (rowInfo.gemiInitialCells) {","if (rowInfo.gemiInitialCells && !r05Packet) {");
s=replace(s,"const marks = rec?.marks || {};","const marks = r05Decision(article.id).status==='DECLARED_PREDEADLINE_BINDING_MATCH' ? (rec?.marks || {}) : {};");
s=replace(s,"if (!showGemi || !rec || rec.status !== 'published') {","if (!showGemi) {");
s=replace(s,"      if (!data || data.date !== issueDate || data.reporter !== 'gemi' || typeof data.races !== 'object' || Array.isArray(data.races)) return;\n      issueMeta = data;\n      sharedInputMeta = (data.shared_input && typeof data.shared_input === 'object') ? data.shared_input : null;\n      records = data.races;","      if (!data && !r05Attempted) return;\n      if (data && (data.date !== issueDate || data.reporter !== 'gemi' || typeof data.races !== 'object' || Array.isArray(data.races))) return;\n      issueMeta = data || {};\n      sharedInputMeta = data?.shared_input || null;\n      records = data?.races || {};");
s=replace(s,"    if (records[raceId]) return records[raceId];","    if (r05Packet && !r05Decision(raceId).display) return null;\n    if (records[raceId]) return records[raceId];");
const dest=process.argv[2];assert.ok(dest&&dest!=='assets/gemi-reporter.js');fs.writeFileSync(dest,s);
console.log('R05_BROWSER_CANDIDATE_SHA '+crypto.createHash('sha256').update(s).digest('hex'));
