#!/usr/bin/env python3
"""Derived public newspaper agreement only; never forecasts or formal BC."""
import argparse, base64, gzip, hashlib, html as html_lib, json, re
from datetime import datetime, timezone, timedelta
from pathlib import Path
from enrich_consensus_categories import NewspaperBets, GROUPS
ROOT = Path(__file__).resolve().parents[1]
OWNER = 'ochap.press.consensus.missing.v1'
JST = timezone(timedelta(hours=9))
ID = re.compile(r'v([1-9]|1[0-9]|2[0-4])-r([1-9]|1[0-2])$')
def sha(raw):
    return hashlib.sha256(raw).hexdigest()
def read_source(path, expected=None):
    raw = path.read_bytes()
    if expected and sha(raw) != expected:
        raise ValueError('source hash mismatch: ' + str(path))
    return raw, gzip.decompress(base64.b64decode(raw)) if path.name.endswith('.gz.b64.txt') else raw
def categories(bets):
    if not isinstance(bets, dict):
        raise ValueError('missing categories')
    out = {}
    for k in GROUPS:
        v = bets.get(k)
        if not isinstance(v, list) or any(not isinstance(t, str) or not re.fullmatch(r'[1-6]-[1-6]-[1-6]', t) or len(set(t.split('-'))) != 3 for t in v):
            raise ValueError('invalid or missing category: ' + k)
        out[k] = sorted(set(v))
    if not out['main']:
        raise ValueError('missing main tickets')
    return out
def reporter(bets):
    return {'categories': bets, '2': sorted({t[:3] for t in bets['main']}),
            '3': sorted({t for k in GROUPS for t in bets[k]})}
def pair(ocha, gemi):
    return {k: sorted(set(ocha[k]) & set(gemi[k])) for k in ('2', '3')}
def build(date, root=ROOT):
    if not re.fullmatch(r'20\d{2}-\d{2}-\d{2}', date):
        raise ValueError('invalid date')
    path = root / 'data/consensus' / (date + '.json')
    prior = json.loads(path.read_text()) if path.exists() else None
    if prior is not None and prior.get('builder') != OWNER:
        return {'status': 'preserved_existing', 'date': date}
    index = json.loads((root / 'data/issue-index.json').read_text())
    issues = [i for i in index['issues'] if i['date'] == date]
    if not issues:
        return {'status': 'waiting_issue', 'date': date}
    if len(issues) != 1:
        raise ValueError('duplicate issue date')
    issue = issues[0]
    if issue.get('edition_status') != 'normal_m0':
        return {'status': 'not_normal_m0', 'date': date}
    expected = issue.get('official_target_races') or issue.get('races')
    if not isinstance(expected, int) or not 1 <= expected <= 288:
        raise ValueError('missing race count')
    if issue.get('forecast_races', issue.get('races')) != expected:
        return {'status': 'waiting_ocha_publication', 'date': date}
    archive_path = issue['path']
    if archive_path not in (f'archives/{date}.html.gz.b64.txt', f'archives/{date}.html'):
        raise ValueError('invalid archive path')
    archive, raw_html = read_source(root / archive_path, issue.get('archive_sha256'))
    if issue.get('html_sha256') and sha(raw_html) != issue['html_sha256']:
        raise ValueError('HTML hash mismatch')
    source = raw_html.decode('utf-8')
    parser = NewspaperBets()
    parser.feed(source)
    articles = {}
    for m in re.finditer(r'<article\b([^>]*\bid="(v\d+-r\d+)"[^>]*)>(.*?)</article>', source, re.S):
        attrs, rid, body = m.groups()
        match = ID.fullmatch(rid)
        header = re.search(r'<h2\b[^>]*>(.*?)</h2>', body, re.S)
        dl = re.search(r'\bdata-deadline="([^"]+)"', attrs)
        if not match or not header or not dl or rid in articles:
            raise ValueError('invalid/duplicate race identity: ' + rid)
        venue, rn = map(int, match.groups())
        head = html_lib.unescape(re.sub(r'<[^>]+>', '', header[1])).strip()
        name = re.fullmatch(r'(.+?)\s+(\d+)R\s*締切\s*(\d{1,2}:\d{2})', head)
        deadline = datetime.fromisoformat(dl[1])
        if not name or int(name[2]) != rn or deadline.tzinfo is None or deadline.astimezone(JST).date().isoformat() != date or deadline.astimezone(JST).strftime('%H:%M') != name[3].zfill(5):
            raise ValueError('race/deadline mismatch: ' + rid)
        for key, val in [('venue', venue), ('race', rn)]:
            attr = re.search(r'\bdata-' + key + r'="(\d+)"', attrs)
            if attr and int(attr[1]) != val:
                raise ValueError('race attribute mismatch: ' + rid)
        articles[rid] = (venue, rn, name[1], dl[1], 'data-postdeadline-reference="true"' in attrs)
    if len(articles) != expected or set(parser.rows) - set(articles):
        raise ValueError('archive coverage mismatch')
    gemi, gemi_hash = {}, None
    gp = issue.get('gemi_json')
    if gp:
        if gp not in (f'data/gemi/{date}.json', f'data/gemi/{date}.json.gz.b64.txt'):
            raise ValueError('invalid Gemi path')
        _, raw_gemi = read_source(root / gp)
        doc = json.loads(raw_gemi)
        if doc.get('date') != date or doc.get('reporter') != 'gemi' or not isinstance(doc.get('races'), dict):
            raise ValueError('wrong Gemi identity')
        gemi = doc['races']
        if set(gemi) - set(articles):
            raise ValueError('unexpected Gemi race IDs')
        gemi_hash = sha(raw_gemi)
    rows = []
    for rid, (venue, rn, name, deadline, late) in articles.items():
        rec = gemi.get(rid)
        reporters, error = {}, False
        if not late and rid in parser.rows:
            try:
                if rid in parser.invalid_rows or parser.seen_groups.get(rid) != set(GROUPS):
                    raise ValueError('incomplete archive categories')
                reporters['ocha'] = reporter(categories(parser.rows[rid]))
            except ValueError:
                error = True
        if rec and rec.get('status') == 'published' and not rec.get('retrospective') and rec.get('frozen_before_race_closing') is not False and not str(rec.get('m0_status', '')).startswith('POST_DEADLINE') and not issue.get('gemi_publication_pending'):
            try:
                closing = datetime.fromisoformat(rec['closing_at'])
                frozen = datetime.fromisoformat(rec['freeze_at'])
                if closing != datetime.fromisoformat(deadline) or frozen.tzinfo is None or not frozen < closing:
                    raise ValueError('Gemi timing mismatch')
                reporters['gemi'] = reporter(categories(rec.get('bets')))
            except (ValueError, KeyError, TypeError):
                error = True
        row = {'race_id': rid, 'venue_code': venue, 'venue': name, 'race_no': rn,
               'deadline': deadline, 'reporters': reporters, 'comparison_error': error}
        common = pair(reporters['ocha'], reporters['gemi']) if not error and len(reporters)==2 else {'2':[],'3':[]}
        row.update(exacta=common['2'], trifecta=common['3'])
        rows.append(row)
    paired = [r for r in rows if len(r['reporters']) == 2 and not r['comparison_error']]
    waiting = sum(len(r['reporters']) == 1 and not r['comparison_error'] for r in rows)
    errors = sum(r['comparison_error'] for r in rows)
    hashes = {'newspaper_archive_sha256': sha(archive), 'newspaper_html_sha256': sha(raw_html), 'gemi_public_json_sha256': gemi_hash}
    payload = {'schema_version':'ochap.public.consensus.v1','schema_extension':'ochap.bc.consensus.followup.v1',
               'builder':OWNER,'date':date,'edition':'M0','reference_only':True,'formal_pair_verified':False,'public_source_hashes':hashes,
               'coverage':{'expected_races':expected,'paired_races':len(paired),'missing_races':expected-len(paired),'waiting_races':waiting,'error_races':errors},'races':rows}
    report = {'date':date,'status':'built','expected':expected,'paired':len(paired),'waiting':waiting,'errors':errors,
              'exacta_races':sum(bool(r['exacta']) for r in paired),'exacta_points':sum(len(r['exacta']) for r in paired),
              'trifecta_races':sum(bool(r['trifecta']) for r in paired),'trifecta_points':sum(len(r['trifecta']) for r in paired),
              'super_iron_races':sum(len(r['reporters']['ocha']['categories']['main'])==4 and r['reporters']['ocha']['categories']['main']==r['reporters']['gemi']['categories']['main'] for r in paired),'source_hashes':hashes}
    if prior and {k:v for k,v in prior.items() if k!='snapshot_at_jst'} == payload:
        report['status']='unchanged'
        return report
    payload['snapshot_at_jst'] = datetime.now(JST).isoformat(timespec='seconds')
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(payload, ensure_ascii=False, separators=(',',':'))+'\n', encoding='utf-8')
    tmp.replace(path)
    return report
if __name__ == '__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('dates', nargs='+')
    for d in ap.parse_args().dates:
        print(json.dumps(build(d), ensure_ascii=False))
