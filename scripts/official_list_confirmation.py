"""Newspaper-only official list verification. No prediction or formal BC writes."""
from collections import Counter
from datetime import datetime
from hashlib import sha256
from html.parser import HTMLParser
import re
import time
import unicodedata
from urllib.parse import urlsplit, parse_qs
from zoneinfo import ZoneInfo

from popularity_enrichment import fetch_html

JST = ZoneInfo('Asia/Tokyo')
MAX_VENUES = 4
METHODS = {'逃げ','差し','まくり','まくり差し','抜き','恵まれ'}
KIND = 'official_result_list_v1'
FIELDS = ('order','method','trifecta_payout_yen','exacta_payout_yen','refund_boats')


def list_url(day, venue):
    return f'https://www.boatrace.jp/owpc/pc/race/resultlist?hd={day.replace("-", "")}&jcd={venue:02d}'


def compact(s):
    return re.sub(r'\s+', '', unicodedata.normalize('NFKC', s))


class Tables(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.tables = []

    def handle_starttag(self, tag, attrs):
        if tag == 'table':
            self.stack.append({'rows': [], 'row': None, 'cell': None})
        elif self.stack:
            t = self.stack[-1]
            if tag == 'tr':
                t['row'] = []
            elif tag in ('td','th') and t['row'] is not None:
                t['cell'] = {'text': '', 'links': []}
            elif tag == 'a' and t['cell'] is not None:
                t['cell']['links'].append(dict(attrs).get('href', ''))

    def handle_data(self, text):
        if self.stack and self.stack[-1]['cell'] is not None:
            self.stack[-1]['cell']['text'] += text

    def handle_endtag(self, tag):
        if not self.stack:
            return
        t = self.stack[-1]
        if tag in ('td','th') and t['cell'] is not None:
            t['cell']['text'] = compact(t['cell']['text'])
            t['row'].append(t['cell'])
            t['cell'] = None
        elif tag == 'tr' and t['row'] is not None:
            t['rows'].append(t['row'])
            t['row'] = None
        elif tag == 'table':
            self.tables.append(self.stack.pop()['rows'])


def texts(row):
    return [c['text'] for c in row]


def race_no(row, day, venue):
    if not row:
        return None
    m = re.fullmatch(r'([1-9]|1[0-2])R', row[0]['text'])
    if not m or len(row[0]['links']) != 1:
        return None
    n = int(m[1])
    u = urlsplit(row[0]['links'][0])
    if (u.scheme, u.netloc) not in (('', ''), ('https','www.boatrace.jp')):
        return None
    if u.path != '/owpc/pc/race/raceresult' or u.fragment:
        return None
    if parse_qs(u.query, keep_blank_values=True) != {
        'hd': [day.replace('-','')], 'jcd': [f'{venue:02d}'], 'rno': [str(n)]
    }:
        return None
    return n


def one_table(tables, header):
    found = [t for t in tables if any(set(header).issubset(texts(row)) for row in t)]
    if len(found) != 1:
        raise ValueError('Missing or ambiguous official table')
    return found[0]


def payout(s):
    if not re.fullmatch(r'¥[0-9]+(?:,[0-9]{3})*', s):
        return None
    value = int(s[1:].replace(',',''))
    return value if 100 <= value <= 100_000_000 else None


def combo(s, n):
    if not re.fullmatch(r'[1-6](?:-[1-6]){'+str(n-1)+r'}', s):
        return None
    boats = list(map(int,s.split('-')))
    return boats if len(set(boats)) == n else None


def parse_list(raw, day, venue):
    parser = Tables()
    parser.feed(raw.decode('utf-8'))
    pay = one_table(parser.tables, ('レース','3連勝単式','2連勝単式','備考'))
    rank = one_table(parser.tables, ('レース','種別','着順','決まり手','備考'))
    paid, ranked = {}, {}
    seen_pay, seen_rank = set(), set()
    for row in pay:
        n = race_no(row, day, venue)
        if n is None:
            continue
        if n in seen_pay:
            raise ValueError('Duplicate payout race')
        seen_pay.add(n)
        c = texts(row)
        if len(c) != 6 or c[5] not in ('','返還艇あり'):
            continue
        tri, exact = combo(c[1],3), combo(c[3],2)
        p3, p2 = payout(c[2]), payout(c[4])
        if not tri or exact != tri[:2] or p3 is None or p2 is None:
            continue
        paid[n] = (tri, p3, p2, c[5])
    for i, row in enumerate(rank):
        n = race_no(row, day, venue)
        if n is None:
            continue
        if n in seen_rank:
            raise ValueError('Duplicate ranking race')
        seen_rank.add(n)
        c = texts(row)
        if len(c) != 10 or c[2:5] != ['1着','2着','3着'] or c[8] not in METHODS or c[9] not in ('','返還艇あり'):
            continue
        if i+1 >= len(rank) or len(rank[i+1]) != 6 or race_no(rank[i+1],day,venue) is not None:
            continue
        people = texts(rank[i+1])
        if not all(re.match(r'^[1-6][^0-9]', x) for x in people):
            continue
        boats = [int(x[0]) for x in people]
        if sorted(boats) != list(range(1,7)):
            continue
        # Only explicitly identifiable F/L refunds. Other irregular statuses stay provisional.
        tail = c[5:8]
        if any(x not in ('4着','5着','6着','F','L') for x in tail):
            continue
        places = [x for x in tail if x not in ('F','L')]
        if places != [str(k)+'着' for k in range(4,4+len(places))]:
            continue
        refunds = sorted(boat for boat, place in zip(boats[3:],tail) if place in ('F','L'))
        if bool(refunds) != (c[9]=='返還艇あり'):
            continue
        ranked[n] = (boats[:3],c[8],refunds,c[9])
    result = {}
    for n, (tri,p3,p2,note) in paid.items():
        other = ranked.get(n)
        if other and other[0] == tri and other[3] == note:
            result[n] = dict(order=tri, method=other[1], trifecta_payout_yen=p3,
                             exacta_payout_yen=p2, refund_boats=other[2])
    return result


def validate_list_evidence(row, day):
    if row.get('official_confirmation_kind') != KIND:
        raise ValueError('Invalid list confirmation kind')
    if row.get('official_result_source_ref') != list_url(day,row['venue_code']):
        raise ValueError('Official list identity mismatch')
    if not re.fullmatch(r'[0-9a-f]{64}', str(row.get('official_html_sha256',''))):
        raise ValueError('Missing official HTML digest')
    t = datetime.fromisoformat(row['source_confirmed_at_jst'])
    if t.tzinfo is None or t.astimezone(JST).date().isoformat() < day:
        raise ValueError('Invalid official observation time')
    proof = row.get('official_list_evidence')
    if not isinstance(proof,dict) or set(proof) != set(FIELDS) | {'race_no'} or proof['race_no'] != row['race_no']:
        raise ValueError('Invalid official list race evidence')
    if any(field not in row or row[field] != proof[field] for field in FIELDS):
        raise ValueError('Official list settlement mismatch')
    if (row.get('result_status') != 'CONFIRMED_OFFICIAL_PUBLIC' or row.get('official_confirmed') is not True
        or row.get('method') not in METHODS or type(row.get('exacta_payout_yen')) is not int
        or row['exacta_payout_yen'] < 100 or not isinstance(row.get('refund_boats'),list)
        or row['refund_boats'] != sorted(set(row['refund_boats']))):
        raise ValueError('Incomplete list settlement')


def promote(payload, fetcher=fetch_html, clock=lambda: datetime.now(JST), sleeper=time.sleep, limit=MAX_VENUES):
    """Bounded fair venue rotation; never replace mismatched or missing data."""
    if not 0 <= limit <= MAX_VENUES:
        raise ValueError('Official list request budget')
    if not payload:
        return payload, {'requests':0,'promoted':0,'pending':0,'issues':{}}
    pending = {}
    for row in payload['races']:
        if row['official_confirmed'] is False:
            pending.setdefault(row['venue_code'],[]).append(row)
    # Rotate the starting venue each ten-minute slot; avoid starving later venues.
    now = clock()
    venues = sorted(pending)
    if venues:
        offset = (int(now.timestamp()) // 600) % len(venues)
        venues = venues[offset:] + venues[:offset]
    issues = Counter()
    requests = promoted = 0
    day = payload['date']
    for venue in venues[:limit]:
        if requests:
            sleeper(1)
        requests += 1
        try:
            raw = fetcher(list_url(day,venue))
            evidence = parse_list(raw,day,venue)
            digest = sha256(raw).hexdigest()
            observed = clock().isoformat(timespec='seconds')
        except (OSError, TimeoutError):
            issues['official_fetch_unavailable'] += 1
            break  # respect blocked/unavailable origin; no retry or bypass
        except (ValueError, UnicodeError):
            issues['official_list_invalid'] += 1
            continue
        for row in pending[venue]:
            proof = evidence.get(row['race_no'])
            if proof is None:
                issues['official_row_missing_or_irregular'] += 1
                continue
            if any(field not in row or row[field] != proof[field] for field in FIELDS):
                issues['official_api_mismatch_or_incomplete'] += 1
                continue
            candidate = {**row, 'official_confirmed':True, 'result_status':'CONFIRMED_OFFICIAL_PUBLIC',
                         'official_confirmation_kind':KIND, 'official_result_source_ref':list_url(day,venue),
                         'official_html_sha256':digest, 'source_confirmed_at_jst':observed,
                         'official_list_evidence':{**proof,'race_no':row['race_no']}}
            validate_list_evidence(candidate, day)
            row.update(candidate)
            promoted += 1
        if promoted:
            # Never move the bulletin observation time backwards.
            if datetime.fromisoformat(observed) > datetime.fromisoformat(payload['checked_at_jst']):
                payload['checked_at_jst'] = observed
    return payload, {'requests':requests,'promoted':promoted,
                     'pending':sum(len(v) for v in pending.values())-promoted,'issues':dict(issues)}
