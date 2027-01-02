#!/usr/bin/env python3
"""Derived public newspaper agreement only; never forecasts or formal BC."""
import argparse, base64, gzip, hashlib, html as html_lib, json, re, subprocess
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
ARTICLE = re.compile(r'<article\b([^>]*\bid="(v\d+-r\d+)"[^>]*)>(.*?)</article>', re.S)
NORMAL = 'normal_m0'
MIXED = 'ocha_forecast_with_separate_postdeadline_reference'
SAME_DAY = 'ocha_morning_and_same_day_predeadline_forecasts'

def published_before(root, archive_path, current, deadlines):
    """Match exact article bytes in committed dated public archives before each deadline.
    This is newspaper publication evidence, not independent formal BC certification."""
    if not current:
        return {}
    history = subprocess.run(
        ['git', '-C', str(root), 'log', '--format=%H%x09%cI', '--', archive_path],
        check=True, capture_output=True, text=True).stdout.splitlines()
    remaining = set(current)
    proofs = {}
    for line in history:
        commit, stamp = line.split('\t', 1)
        observed = datetime.fromisoformat(stamp)
        eligible = {rid for rid in remaining if observed < deadlines[rid]}
        if not eligible:
            continue
        raw = subprocess.run(['git', '-C', str(root), 'show', commit + ':' + archive_path],
                             capture_output=True, check=True).stdout
        # An invalid historical blob cannot establish publication. Do not
        # repair or reinterpret its bytes; continue looking for exact matches
        # in other independently timestamped, valid history.
        try:
            prior = gzip.decompress(base64.b64decode(raw)) if archive_path.endswith('.gz.b64.txt') else raw
            historical_html = prior.decode('utf-8')
        except (ValueError, OSError, EOFError, UnicodeError) as exc:
            print(f"::warning::Invalid historical archive ignored: {archive_path} {commit} ({type(exc).__name__})")
            continue
        for m in ARTICLE.finditer(historical_html):
            rid = m[2]
            if rid in eligible and m[0] == current[rid]:
                proofs[rid] = {'commit': commit, 'published_at': stamp}
                remaining.remove(rid)
        if not remaining:
            break
    return proofs

def build(date, root=ROOT, publication_reader=published_before):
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
    edition = issue.get('edition_status')
    if edition not in (NORMAL, MIXED, SAME_DAY):
        return {'status': 'unsupported_edition', 'date': date, 'edition_status': edition}
    # Both mixed and same-day supplements require per-race publication proof.
    mixed = edition in (MIXED, SAME_DAY)
    expected = issue.get('official_target_races') or issue.get('races')
    if not isinstance(expected, int) or not 1 <= expected <= 288:
        raise ValueError('missing race count')
    published = issue.get('forecast_races', issue.get('races'))
    if not isinstance(published, int) or not 1 <= published <= expected:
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
    articles, candidates, deadlines = {}, {}, {}
    gemi_only_ids = set()
    late_ids = set(issue.get('post_deadline_reference_races') or [])
    for m in ARTICLE.finditer(source):
        attrs, rid, body = m.groups()
        match = ID.fullmatch(rid)
        header = re.search(r'<h2\b[^>]*>(.*?)</h2>', body, re.S)
        dl = re.search(r'\bdata-deadline="([^"]+)"', attrs)
        if not match or not header or not dl or rid in articles or rid in gemi_only_ids:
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
        # Reporter-only cards are reader presentation, not Ocha forecast articles.
        # Exclude only explicitly marked, verified reference cards containing no Ocha tickets.
        if re.search(r'\bdata-ocha-unissued="true"', attrs):
            if (not mixed or not re.search(r'\bdata-forecast-available="false"', attrs)
                    or not re.search(r'\bdata-official-crosscheck="true"', attrs)
                    or any(parser.rows.get(rid, {}).values())
                    or parser.seen_groups.get(rid) or rid in parser.invalid_rows):
                raise ValueError('invalid Gemi-only article: ' + rid)
            gemi_only_ids.add(rid)
            continue
        timing = re.search(r'\bdata-postdeadline-reference="([^"]+)"', attrs)
        late = rid in late_ids or (timing is not None and timing[1] != 'false')
        articles[rid] = (venue, rn, name[1], dl[1], late)
        if mixed and not late and timing is not None and timing[1] == 'false':
            candidates[rid] = m[0]
            deadlines[rid] = deadline
    if len(articles) != published or set(parser.rows) - set(articles) - gemi_only_ids:
        raise ValueError('archive coverage mismatch')
    proofs = publication_reader(root, archive_path, candidates, deadlines) if mixed else {}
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
        if not mixed and published == expected and set(gemi) - set(articles):
            raise ValueError('unexpected Gemi race IDs')
        gemi_hash = sha(raw_gemi)
    rows = []
    for rid, (venue, rn, name, deadline, late) in articles.items():
        rec = gemi.get(rid)
        reporters, error = {}, False
        if not late and rid in parser.rows and (not mixed or rid in proofs):
            try:
                if rid in parser.invalid_rows or parser.seen_groups.get(rid) != set(GROUPS):
                    raise ValueError('incomplete archive categories')
                reporters['ocha'] = reporter(categories(parser.rows[rid]))
            except ValueError:
                error = True
        if rec and rec.get('status') == 'published' and not rec.get('retrospective') and (rec.get('frozen_before_race_closing') is True if mixed else rec.get('frozen_before_race_closing') is not False) and not str(rec.get('m0_status', '')).startswith('POST_DEADLINE') and not issue.get('gemi_publication_pending'):
            try:
                closing = datetime.fromisoformat(rec['closing_at'])
                frozen = datetime.fromisoformat(rec['freeze_at'])
                if closing != datetime.fromisoformat(deadline) or frozen.tzinfo is None or not frozen < closing or (mixed and frozen.astimezone(JST).date().isoformat() != date):
                    raise ValueError('Gemi timing mismatch')
                reporters['gemi'] = reporter(categories(rec.get('bets')))
            except (ValueError, KeyError, TypeError):
                error = True
        row = {'race_id': rid, 'venue_code': venue, 'venue': name, 'race_no': rn,
               'deadline': deadline, 'reporters': reporters, 'comparison_error': error}
        if mixed:
            row['ocha_publication_evidence'] = proofs.get(rid)
            row['ocha_exclusion_reason'] = ('postdeadline_reference' if late else 'missing_predeadline_publication_evidence') if 'ocha' not in reporters and not error else None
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
    if mixed:
        report['ocha_publication_proven'] = len(proofs)
        report['ocha_excluded'] = sum('ocha' not in r['reporters'] for r in rows)
        if not paired:
            report['status'] = 'no_eligible_pairs'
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
