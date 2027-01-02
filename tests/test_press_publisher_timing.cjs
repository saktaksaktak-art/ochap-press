'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const vm = require('node:vm');
const zlib = require('node:zlib');

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');

function makeUtilities() {
  return {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    newBlob(data) {
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
      return { getBytes: () => buf };
    },
    base64Decode: (b64) => Buffer.from(b64, 'base64'),
    ungzip: (blob) => ({ getBytes: () => zlib.gunzipSync(Buffer.from(blob.getBytes())) }),
    computeDigest: (_algo, bytes) => Array.from(crypto.createHash('sha256').update(Buffer.from(bytes)).digest()),
    formatDate: (d, tz, fmt) => {
      assert.equal(tz, 'Asia/Tokyo');
      assert.equal(fmt, 'yyyy-MM-dd');
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).formatToParts(d);
      const get = (t) => parts.find((p) => p.type === t).value;
      return `${get('year')}-${get('month')}-${get('day')}`;
    }
  };
}

function loadRuntime(nowJst) {
  const runtime = vm.createContext({
    Utilities: makeUtilities(),
    console: { log() {} }
  });
  vm.runInContext(fs.readFileSync('gas/PressPublisher.gs', 'utf8'), runtime);
  runtime.OCHAP_PRESS_NOW_JST_ = () => nowJst;
  return runtime;
}

const date = '2026-11-16';
const raceId = 'v01-r01';
const deadline = '2026-11-16T15:00:00+09:00';
const first = '2026-11-16T06:15:21+09:00';
const earlier = '2026-11-16T06:10:00+09:00';
const late = '2026-11-16T08:03:23+09:00';
const inputSha = 'a'.repeat(64);
const altInputSha = 'b'.repeat(64);
const ochaForecastSha = 'c'.repeat(64);
const htmlGzB64Sha = 'd'.repeat(64);
const htmlSha = 'e'.repeat(64);

function makeFixture(receiptConfirmedAt = first) {
  const gemiPublicText = JSON.stringify({ date, reporter: 'gemi', races: { [raceId]: { closing_at: deadline } } });
  const gemiSha = sha256(gemiPublicText);
  const gemiGzB64Text = zlib.gzipSync(Buffer.from(gemiPublicText, 'utf8')).toString('base64');
  const receiptObj = {
    date,
    schema: 'ochap.m0.publication_receipt.v1',
    sha256: ochaForecastSha,
    input_drive_id: 'input-1',
    input_sha256: inputSha,
    target_manifest_drive_id: 'manifest-1',
    target_manifest_sha256: '1'.repeat(64),
    gemi_receipt_drive_id: 'freeze-1',
    gemi_receipt_sha256: '2'.repeat(64),
    published_gzip_base64_sha256: htmlGzB64Sha,
    publication_confirmed_at_jst: late,
    gemi_first_publication_confirmed_at_jst: receiptConfirmedAt,
    html_sha256: htmlSha,
    races: [{ race_id: raceId, deadline_jst: deadline, freeze_jst: '2026-11-16T06:00:00+09:00', first_publication_verified_jst: '2026-11-16T06:12:00+09:00' }]
  };
  const manifestObj = { date, input_sha256: inputSha, target_count: 1, race_list: [{ race_id: raceId, deadline_jst: deadline }] };
  const freezeObj = {
    target_date: date,
    frozen_at: '2026-11-16T06:05:00+09:00',
    inputs: { shared_input_m0_v1: { file_id: 'input-1', file_sha256: inputSha } },
    outputs: { gemi_public_json: { sha256: gemiSha } }
  };
  return { gemiPublicText, gemiSha, gemiGzB64Text, receiptObj, manifestObj, freezeObj };
}

function wireMocks(runtime, fx) {
  runtime.OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_ = (_folder, name) => (
    name === 'OCHAP_M0_20261116_PUBLICATION_RECEIPT.json'
      ? { getBlob: () => ({ getDataAsString: () => JSON.stringify(fx.receiptObj) }) }
      : null
  );
  runtime.OCHAP_PRESS_READ_BOUND_JSON_ = (id) => {
    if (id === 'manifest-1') return fx.manifestObj;
    if (id === 'freeze-1') return fx.freezeObj;
    throw new Error('unexpected id: ' + id);
  };
}

test('same Gemi artifact preserves the earlier verified publication timestamp', () => {
  const runtime = loadRuntime('2026-11-16T09:00:00+09:00');
  const fx = makeFixture(first);
  wireMocks(runtime, fx);
  const preserved = {
    gemi_public_sha256: fx.gemiSha,
    gemi_first_publication_confirmed_at_jst: earlier
  };
  const ctx = runtime.OCHAP_PRESS_BUILD_TIMING_CONTEXT_({}, date, preserved, {
    htmlGzB64Sha256: htmlGzB64Sha,
    gemiPublicText: fx.gemiPublicText,
    gemiGzB64Text: fx.gemiGzB64Text
  });
  assert.equal(ctx._pairEvidenceVerified, true);
  assert.equal(ctx.gemi_first_publication_confirmed_at_jst, earlier);
  assert.equal(ctx.gemi_public_sha256, fx.gemiSha);
});

test('mismatched gemi_public_sha256 cannot inherit verified timing evidence', () => {
  const runtime = loadRuntime('2026-11-16T09:00:00+09:00');
  const fx = makeFixture(first);
  wireMocks(runtime, fx);
  const preserved = {
    gemi_public_sha256: 'f'.repeat(64),
    gemi_first_publication_confirmed_at_jst: earlier
  };
  const ctx = runtime.OCHAP_PRESS_BUILD_TIMING_CONTEXT_({}, date, preserved, {
    htmlGzB64Sha256: htmlGzB64Sha,
    gemiPublicText: fx.gemiPublicText,
    gemiGzB64Text: fx.gemiGzB64Text
  });
  assert.equal(ctx._pairEvidenceVerified, undefined);
  assert.equal(runtime.OCHAP_PRESS_INPUT_SHAS_MATCH_(ctx, inputSha, altInputSha), false);
});

test('missing or failing receipt lookup leaves timing unverified without throwing', () => {
  const runtime = loadRuntime('2026-11-16T09:00:00+09:00');
  const fx = makeFixture(first);
  runtime.OCHAP_PRESS_FIND_LATEST_FILE_BY_NAME_ = () => {
    throw new Error('Drive transient HTTP 503');
  };
  const preserved = { gemi_first_publication_confirmed_at_jst: first };
  const ctx = runtime.OCHAP_PRESS_BUILD_TIMING_CONTEXT_({}, date, preserved, {
    htmlGzB64Sha256: htmlGzB64Sha,
    gemiPublicText: fx.gemiPublicText,
    gemiGzB64Text: fx.gemiGzB64Text
  });
  assert.equal(ctx._pairEvidenceVerified, undefined);
  assert.equal(ctx.gemi_first_publication_confirmed_at_jst, first);
});

test('pair timing passes before deadline with ordered freeze/receipt/publication and rejects late or mismatched SHAs', () => {
  const runtime = loadRuntime('2026-11-16T09:00:00+09:00');
  const fx = makeFixture(first);
  wireMocks(runtime, fx);
  const ctx = runtime.OCHAP_PRESS_BUILD_TIMING_CONTEXT_({}, date, {}, {
    htmlGzB64Sha256: htmlGzB64Sha,
    gemiPublicText: fx.gemiPublicText,
    gemiGzB64Text: fx.gemiGzB64Text
  });
  assert.equal(
    runtime.OCHAP_PRESS_PAIR_TIMING_VERIFIED_(
      date, deadline, deadline, ctx, ochaForecastSha, fx.gemiSha,
      inputSha, inputSha, raceId,
      '2026-11-16T06:00:00+09:00', '2026-11-16T06:02:00+09:00', inputSha
    ),
    true
  );
  assert.equal(
    runtime.OCHAP_PRESS_PAIR_TIMING_VERIFIED_(
      date, deadline, deadline, ctx, ochaForecastSha, fx.gemiSha,
      inputSha, altInputSha, raceId,
      '2026-11-16T06:00:00+09:00', '2026-11-16T06:02:00+09:00', altInputSha
    ),
    false
  );
  const afterClose = loadRuntime('2026-11-16T15:01:00+09:00');
  assert.equal(afterClose.OCHAP_PRESS_PAIR_EVIDENCE_EXPECTED_(fx.gemiPublicText, date), false);
  assert.equal(runtime.OCHAP_PRESS_PAIR_EVIDENCE_EXPECTED_(fx.gemiPublicText, date), true);
});
