#!/usr/bin/env python3
"""Validate HTML and decoded reader fragments without altering audit originals."""
import argparse
import base64
import gzip
import hashlib
import json
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
PAYLOAD = re.compile(rb'<script id="ochap-rich-payload"[^>]*>([A-Za-z0-9+/=\s]+)</script>')
FORBIDDEN = re.compile(
    r'05 データの母数・期間・取得日|v\d+-r\d+:sources|締切前参考M0・対象|当日締切前M0凍結|'
    r'PDF準備中|保存元の連対率差分による参考値|朝刊の凍結原本と保存入力|'
    r'実際の踏込みを確定する値ではありません。|原本の(?:受益候補|2着候補順|役割)|'
    r'forecast_sha256|取得\s*20\d\d-\d\d-\d\dT|予想凍結[：:]|'
    r'OCHAP_(?:SHARED_INPUT|GEMI)_|\b[0-9a-fA-F]{64}\b'
)


def read(path):
    raw = path.read_bytes()
    return gzip.decompress(base64.b64decode(raw)) if path.suffix == '.txt' else raw


def load_audit_bytes(root, receipt):
    """Read legacy v2 audit sidecar or reconstruct it from a verified reference.v1 sidecar."""
    path = root / receipt['editorial_data']
    raw = path.read_bytes()
    if path.suffix == '.txt':
        return gzip.decompress(base64.b64decode(raw))
    ref = json.loads(raw)
    assert ref.get('schema') == 'ochap.editorial-audit-reference.v1', 'Unknown audit sidecar schema'
    if 'editorial_reference_sha256' in receipt:
        assert hashlib.sha256(raw).hexdigest() == receipt['editorial_reference_sha256']
    archive_raw = (root / ref['archive_path']).read_bytes()
    blob_sha1 = hashlib.sha1(f"blob {len(archive_raw)}\0".encode() + archive_raw).hexdigest()
    assert blob_sha1 == ref['archive_blob_sha1'], 'Archive Git blob SHA-1 mismatch'
    assert hashlib.sha256(archive_raw).hexdigest() == ref['archive_raw_sha256'], 'Archive raw SHA-256 mismatch'
    html = gzip.decompress(base64.b64decode(archive_raw))
    assert hashlib.sha256(html).hexdigest() == ref['html_sha256'], 'Decoded HTML SHA-256 mismatch'
    reader_raw, reader_data = payload(html)
    assert hashlib.sha256(reader_raw).hexdigest() == ref['reader_payload_sha256'], 'Reader payload SHA-256 mismatch'
    assert reader_data['schema'] == 'ochap.editorial-fragments.v2' and reader_data['date'] == ref['date']
    reconstructed_obj = {
        'schema': 'ochap.editorial-fragments.v2',
        'date': ref['date'],
        'forecast_sha256': ref['forecast_sha256'],
        'fragments': reader_data['fragments'],
    }
    if 'forecast_segments' in ref:
        reconstructed_obj['forecast_segments'] = ref['forecast_segments']
    reconstructed = json.dumps(reconstructed_obj, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    assert len(reconstructed) == ref['legacy_audit_bytes'], 'Reconstructed audit byte length mismatch'
    assert hashlib.sha256(reconstructed).hexdigest() == ref['legacy_audit_sha256'], 'Reconstructed audit SHA-256 mismatch'
    return reconstructed


def payload(html):
    packed = PAYLOAD.search(html)
    assert packed, 'Missing embedded editorial data'
    raw = gzip.decompress(base64.b64decode(packed[1]))
    return raw, json.loads(raw)


def validate(html, date, kinds=None):
    raw, data = payload(html)
    assert set(data) == {'schema', 'date', 'fragments'}, 'Unexpected reader metadata'
    assert data['schema'] == 'ochap.editorial-fragments.v2' and data['date'] == date
    assert not (leak := FORBIDDEN.search(PAYLOAD.sub(b'', html).decode())), leak
    assert not (leak := FORBIDDEN.search(raw.decode())), leak
    ids = re.findall(rb'<article\b[^>]*\bid="(v\d+-r\d+)"', html)
    if kinds is None:
        # Accept legacy two-fragment reader editions and the approved four-fragment
        # renderer; a partially migrated edition must still fail the exact-key checks.
        kinds = ('program', 'course', 'st', 'notes') if any(
            key.endswith((':program', ':course')) for key in data['fragments']
        ) else ('st', 'notes')
    keys = [rid.decode() + ':' + kind for rid in ids for kind in kinds]
    assert ids and len(ids) == len(set(ids))
    assert set(keys) == set(data['fragments'])
    assert keys == [key.decode() for key in re.findall(rb'data-rich-key="([^"]+)"', html)]
    assert all('全6艇の比較' in data['fragments'][key] for key in keys if key.endswith(':notes'))
    assert all('<table>' in data['fragments'][key] for key in keys if key.endswith(':st'))
    return raw, data



def course_method_audit(html):
    """Presentation coverage only; no claims about source acquisition or prediction use.
    The frozen HTML is read-only. Unknown legacy markup stays unclassified.
    """
    text = html.decode("utf-8")
    def plain(value):
        return re.sub(r"<[^>]*>", "", value).strip()
    def state(table, method=False):
        if not table:
            return "absent"
        body = re.search(r"<tbody>(.*?)</tbody>", table, re.S)
        if not body:
            return "unclassified"
        rows = re.findall(r"<tr\b[^>]*>(.*?)</tr>", body[1], re.S)
        if len(rows) != 6:
            return "unclassified"
        cells = []
        for row in rows:
            values = re.findall(r"<td\b[^>]*>(.*?)</td>", row, re.S)
            if not method:
                values = values[1:]
            if len(values) != (5 if method else 8):
                return "unclassified"
            cells += [plain(v) for v in values]
        # Known inapplicable cells are not observations; 0/0%/0走 are.
        observed = [v for v in cells if v and "未取得" not in v and v not in ("—", "-", "対象外")]
        return "observed_or_partial" if observed else "all_missing"
    result = {"schema":"ochap.press.course-method-coverage.v1","scope":"rendered_html_only",
              "races":0,"grade_races":0,"unclassified_races":0,"anomalies":[]}
    fragments = None
    for rid, article in re.findall(r'<article\b[^>]*\bid="(v\d+-r\d+)"[^>]*>(.*?)</article>', text, re.S):
        result["races"] += 1
        section = re.search(r"<details\b([^>]*)><summary>02[^<]*決まり手</summary>(.*?)</details>",article,re.S)
        if not section:
            result["unclassified_races"] += 1
            continue
        attrs, section = section.groups()
        lazy_key = re.search(r'\bdata-rich-key="([^"]+)"', attrs)
        if lazy_key:
            if fragments is None:
                _, data = payload(html)
                assert data['schema'] == 'ochap.editorial-fragments.v2'
                fragments = data['fragments']
            expected_key = rid + ':course'
            assert lazy_key[1] == expected_key, 'Course fragment bound to wrong race'
            section = fragments[expected_key]
            assert isinstance(section, str), 'Invalid course fragment'
        grade = "SG/G1コース成績" in section or "全国SG・G1のみ・直近" in section
        if grade:
            result["grade_races"] += 1
        def headed(label):
            match = re.search(r"<h3>"+re.escape(label)+r"</h3>\s*<div\b[^>]*>\s*(<table\b[^>]*>.*?</table>)",section,re.S)
            return match[1] if match else None
        national = headed("全国全レースコース成績（直近6か月）")
        if not national and not grade:
            match = re.search(r'<table\b[^>]*class="rich-course"[^>]*>.*?</table>',section,re.S)
            national = match[0] if match else None
        methods = {}
        for block in re.findall(r'<div class="ochap-method-section">(.*?)</div>',section,re.S):
            table = re.search(r"<table\b[^>]*>.*?</table>",block,re.S)
            if not table:
                continue
            if "全国・全レース区分・直近6か月" in block:
                methods["national"] = table[0]
            elif "全国SG・G1のみ・直近" in block:
                methods["grade"] = table[0]
        # No known modern heading or method caption: do not infer an old schema.
        if not grade and not methods:
            result["unclassified_races"] += 1
            continue
        tables = {"national_course":state(national),"national_method":state(methods.get("national"),True)}
        if grade:
            tables.update(grade_course=state(headed("SG/G1コース成績")),
                          grade_method=state(methods.get("grade"),True))
        abnormal = {key:value for key,value in tables.items() if value != "observed_or_partial"}
        if abnormal:
            result["anomalies"].append({"race_id":rid,"tables":abnormal})
    return result


def report_course_method_coverage(html, date):
    result = course_method_audit(html)
    result["date"] = date
    print("COURSE_METHOD_AUDIT "+json.dumps(result,ensure_ascii=False,separators=(",",":")))
    if result["anomalies"]:
        print(f"::warning::Course/method coverage anomaly: {date} {len(result['anomalies'])}/{result['races']} races; rendered HTML only")
    return result


def course_method_audit_test():
    national = "全国全レースコース成績（直近6か月）"
    grade = "SG/G1コース成績"
    def table(n,value,method=False):
        key = "<th>艇</th>" if method else "<td>艇</td>"
        return "<table><tbody>"+("<tr>"+key+("<td>"+value+"</td>")*n+"</tr>")*6+"</tbody></table>"
    def course(label,value):
        return "<h3>"+label+'</h3><div class="table-scroll">'+table(8,value)+"</div>"
    def method(label,value):
        return '<div class="ochap-method-section">'+table(5,value,True)+"<p>"+label+"</p></div>"
    def html(section):
        return ('<article id="v24-r1"><details><summary>02 🍵Pコースデータ・決まり手</summary>'+section+"</details></article>").encode()
    n=course(national,"0走")+method("全国・全レース区分・直近6か月","0%")
    g=course(grade,"未取得")+method("全国SG・G1のみ・直近6か月","未取得")
    assert course_method_audit(html(n))["anomalies"]==[]
    assert course_method_audit(html(n+g))["anomalies"]==[{"race_id":"v24-r1","tables":{"grade_course":"all_missing","grade_method":"all_missing"}}]
    assert course_method_audit(html(g))["anomalies"][0]["tables"]["national_course"]=="absent"
    assert course_method_audit(html(g))["anomalies"][0]["tables"]["national_method"]=="absent"
    assert course_method_audit(html(n+g.replace("未取得","0走")))["anomalies"]==[]
    def lazy(section):
        packed = base64.b64encode(gzip.compress(json.dumps({
            "schema": "ochap.editorial-fragments.v2", "date": "2027-01-03",
            "fragments": {"v24-r1:course": section}
        }).encode()))
        return html("placeholder").replace(
            b"<details>", b'<details data-rich-key="v24-r1:course">'
        ) + b'<script id="ochap-rich-payload">' + packed + b'</script>'
    for section in (n, n+g, g, n+g.replace("未取得","0走")):
        assert course_method_audit(lazy(section)) == course_method_audit(html(section))
    try:
        course_method_audit(lazy(n).replace(b'data-rich-key="v24-r1:course"', b'data-rich-key="v23-r1:course"'))
    except AssertionError as exc:
        assert 'wrong race' in str(exc)
    else:
        raise AssertionError("Incorrect course binding was accepted")
    print("PASS: inline and lazy scope coverage audit separates absent, missing, zero, and unclassified")

def archive_test():
    day = '2026-11-16'
    issue = next(i for i in json.loads((ROOT/'data/issue-index.json').read_bytes())['issues'] if i['date'] == day)
    old, new = read(ROOT/issue['path']), read(ROOT/issue['reader_path'])
    old_raw, old_data = payload(old)
    new_raw, new_data = validate(new, day)
    assert old_data['forecast_sha256'] == issue['forecast_sha256']
    assert hashlib.sha256(old_raw).hexdigest() == issue['editorial_data_sha256']
    assert len(old_data['fragments']) == 360 and len(new_data['fragments']) == 240
    assert re.findall(rb'<article\b[^>]+>', old) == re.findall(rb'<article\b[^>]+>', new)
    for pattern in (rb'<p class="lead">[^\n]*?</p>', rb'<b class="ticket">[^\n]*?</b>', rb'<div class="branches">.*?</div>'):
        old_parts, new_parts = re.findall(pattern, old), re.findall(pattern, new)
        assert old_parts and old_parts == new_parts, pattern
    for key, fragment in new_data['fragments'].items():
        if key.endswith(':st'):
            assert old_data['fragments'][key] == fragment, key
    assert len(new_raw) < len(old_raw)
    print(f'PASS: 120 untouched forecasts, 240 reader fragments, {len(old_raw):,} -> {len(new_raw):,} bytes')


def renderer_test(date='2026-11-17'):
    boat = lambda n: {'boat':n,'name':f'選手{n}', 'registration_number':4000+n,
        'program':{'average_start_timing':0.16}, 'st_metrics':{},
        'course':{'starts':10,'firstRate':10,'secondRate':20,'thirdRate':30,'top2Rate':30,'top3Rate':60,'averageST':0.16},
        'course_stats_by_scope':{'local_course':{'expected_course_stats':{
            'starts':5,'first_rate_pct':17,'second_rate_pct_estimated':23,
            'third_rate_pct_estimated':29,'average_st':0.18}}}}
    race = {'race_id':'v18-r1','venue_number':'18','venue_name':'徳山','race_number':1,
        'closed_at_jst':date+'T08:35:00+09:00', 'deadline_display':'08:35','marks':{'◎':1,'○':2,'▲':3,'△':4},
        'main':[[1,2,3],[1,2,4],[1,3,2],[1,3,4]],'reverse':[[3,1,2]],'predicted_methods_by_head':{'3':'まくり'},
        'main_predicted_method':'逃げ','comment':'枠なり想定','attack_boat':3,'beneficiary_boats':[5],
        'navi':{'status':'recommended','tickets':[[1,2,3],[1,2,4],[1,2,5],[1,2,6]],'axis_reason':'追走候補を比較'},
        'scenarios':{'escape_established':{'winner':1,'method':'逃げ','reason':'先マイ','second_candidates':[2,3],'third_candidates':[4,5]},
                     'escape_collapsed':{'winner':3,'method':'まくり','reason':'外から攻める','second_candidates':[1,4],'third_candidates':[5,6]}}}
    evidence = {'target_date':date,'races':[{'race_id':'v18-r1','boats':[boat(n) for n in range(1,7)]}]}
    frozen_at = date+'T06:15:33+09:00'
    input_sha = hashlib.sha256(json.dumps(evidence).encode()).hexdigest()
    pred = {'date':date,'frozen_at_jst':frozen_at,'shared_input_sha256':input_sha,'races':[race]}
    with tempfile.TemporaryDirectory() as space:
        root = Path(space)
        for d in ('scripts','data','archives'):
            (root/d).mkdir()
        renderer = root/'scripts/render.mjs'
        renderer.write_bytes((ROOT/'scripts/render_ochap_frozen.mjs').read_bytes())
        (root/'scripts/reader_methods.mjs').write_bytes((ROOT/'scripts/reader_methods.mjs').read_bytes())
        (root/'data/issue-index.json').write_text('{"issues": []}')
        (root/'input.json').write_text(json.dumps(evidence))
        (root/'pred.json').write_text(json.dumps(pred))
        original_sha = hashlib.sha256((root/'pred.json').read_bytes()).hexdigest()
        import os
        env = dict(os.environ, OCHAP_PREDICTION_JSON=str(root/'pred.json'), OCHAP_INPUT_JSON=str(root/'input.json'),
                   OCHAP_FIRST_PUBLICATION_AT=date+'T06:25:30+09:00', OCHAP_PDFS_READY='0')
        env.pop('OCHAP_SOURCE_JSON', None)
        subprocess.run(['node',str(renderer),'--diagrams'],env=env,check=True,capture_output=True)
        html = (root/f'archives/{date}.html').read_bytes()
        _, data = validate(html, date, kinds=('program', 'course', 'st', 'notes'))
        assert validate(html, date)[1] == data
        assert course_method_audit(html)['unclassified_races'] == 0
        st = data['fragments']['v18-r1:st']
        assert b'<footer>' not in html and '<svg ' in st
        if date >= "2027-01-02":
            zero = float(re.search(r'data-zero-x="([^"]+)"', st)[1])
            boats = re.findall(r'data-st="([^"]+)" data-bow-x="([^"]+)"', st)
            expected_scale = 975 if date >= '2027-01-03' else 650
            assert len(boats) == 6 and zero == 405
            assert all(abs(float(bow) - (zero - float(value)*expected_scale)) < 1e-8
                       for value, bow in boats), 'Incorrect reader-only ST slit scale'
        assert '<td class="rank1">30<small>1位</small>' in data['fragments']['v18-r1:course']
        # 2026-12-02: local course data is retired even when supplied upstream.
        reader_text = html.decode() + ''.join(data['fragments'].values())
        assert '当地コース成績' not in reader_text
        assert '当地想定C' not in reader_text
        assert frozen_at.encode() not in html
        receipt = json.loads((root/f'data/issue-source-{date}.json').read_bytes())
        audit_bytes = load_audit_bytes(root, receipt)
        assert receipt['forecast_sha256'] == json.loads(audit_bytes)['forecast_sha256'] == original_sha
        assert receipt['forecast_frozen_at_jst'] == frozen_at
        assert receipt['reporters']['ocha']['input_sha256'] == input_sha
        assert receipt['editorial_data_sha256'] == hashlib.sha256(audit_bytes).hexdigest()
        assert receipt['html_sha256'] == hashlib.sha256(html).hexdigest()
        if date >= '2027-01-03':
            assert receipt['editorial_data'].endswith('.ref.json')
            assert receipt['editorial_data_format'] == 'reference.v1'
            assert 'editorial_reference_sha256' in receipt
        subprocess.run(['node',str(renderer)],env=dict(env,OCHAP_PDFS_READY='1'),check=True,capture_output=True)
        assert (root/f'archives/{date}.html').read_bytes().count(b'.pdf"') == 3
    print('PASS: future renderer, valid PDF links, and untouched SHA/frozen-at audit chain')


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('--html', type=Path)
    cli.add_argument('--date')
    args = cli.parse_args()
    if args.html:
        html = read(args.html)
        validate(html, args.date)
        report_course_method_coverage(html, args.date)
    else:
        archive_test()
        renderer_test()
        renderer_test('2027-01-02')
        renderer_test('2027-01-03')
        course_method_audit_test()
        index = json.loads((ROOT/'data/issue-index.json').read_bytes())
        issue = next((i for i in index['issues'] if i['date'] == index.get('default_date')), None)
        if issue and (ROOT/issue['path']).is_file():
            report_course_method_coverage(read(ROOT/issue['path']), issue['date'])
