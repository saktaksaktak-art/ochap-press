#!/usr/bin/env python3
"""Bounded reader-only payout popularity enrichment. Never certifies formal BC."""
from datetime import datetime
from html.parser import HTMLParser
import re
import time
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

JST=ZoneInfo('Asia/Tokyo')
MAX_REQUESTS=12
FIELDS=('trifecta_popularity','exacta_popularity','popularity_source_ref','popularity_observed_at_jst')

def official_url(day, row):
    return 'https://www.boatrace.jp/owpc/pc/race/raceresult?'+urlencode({
        'hd':day.replace('-',''),'jcd':f"{row['venue_code']:02d}",'rno':row['race_no']})

def normalized(text):
    return unicodedata.normalize('NFKC',text).strip()

class PayoutTables(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack=[]
        self.tables=[]
    def handle_starttag(self, tag, attrs):
        if tag=='table':
            self.stack.append({'rows':[],'row':None,'cell':None})
        elif self.stack:
            current=self.stack[-1]
            if tag=='tr':
                current['row']=[]
            elif tag in ('td','th') and current['row'] is not None:
                current['cell']=[]
    def handle_data(self, data):
        if self.stack and self.stack[-1]['cell'] is not None:
            self.stack[-1]['cell'].append(data)
    def handle_endtag(self, tag):
        if not self.stack:return
        current=self.stack[-1]
        if tag in ('td','th') and current['cell'] is not None:
            current['row'].append(normalized(''.join(current['cell'])))
            current['cell']=None
        elif tag=='tr' and current['row'] is not None:
            current['rows'].append(current['row'])
            current['row']=None
        elif tag=='table':
            self.tables.append(self.stack.pop()['rows'])

def parse_popularity(raw, row):
    parser=PayoutTables()
    parser.feed(raw.decode('utf-8') if isinstance(raw,bytes) else raw)
    tables=[t for t in parser.tables if any(
        {'勝式','組番','払戻金','人気'}.issubset(set(cells)) for cells in t)]
    if len(tables)!=1:return None
    out={}
    for kind,label,n,maximum in [('trifecta','3連単',3,120),('exacta','2連単',2,30)]:
        entries=[cells for cells in tables[0] if len(cells)>=4 and cells[0]==label]
        if len(entries)!=1:return None
        cells=entries[0]
        digits=re.sub(r'[\s\-‐‑–−]','',cells[1])
        price=re.sub(r'[\s,¥￥]','',cells[2])
        if (digits!=''.join(map(str,row['order'][:n])) or
            not price.isdecimal() or int(price)!=row.get(kind+'_payout_yen')):
            return None
        rank=cells[3]
        if rank.isdecimal() and 1<=int(rank)<=maximum:
            out[kind+'_popularity']=int(rank)
        elif rank in ('返','返還') or (rank in ('','-','—','―') and row.get('refund_boats')):
            out[kind+'_popularity']=None
        else:return None
    return out

def fetch_html(url):
    request=Request(url,headers={'User-Agent':'OchaPPressResults/1.2','Accept':'text/html'})
    with urlopen(request,timeout=10) as response:
        if response.status!=200 or response.geturl()!=url:
            raise ValueError('unexpected official response')
        raw=response.read(2_000_001)
    if len(raw)>2_000_000:raise ValueError('official response exceeds budget')
    return raw

def enrich(payload, fetcher=fetch_html, sleeper=time.sleep, limit=MAX_REQUESTS):
    """At most 12 missing races per existing run; no repeat for unchanged settlement.
    Match both ordered combinations and both amounts. A failure leaves the API row intact.
    """
    if not payload:return payload,0,0
    if not 0<=limit<=MAX_REQUESTS:raise ValueError('popularity request budget')
    pending=[row for row in payload['races'] if not all(k in row for k in FIELDS)
             and isinstance(row.get('exacta_payout_yen'),int)]
    pending.sort(key=lambda r:(r.get('source_observed_at_jst',''),r['race_no'],r['venue_code']),reverse=True)
    count=requests=failures=0
    for row in pending[:limit]:
        if requests:sleeper(1.0)
        url=official_url(payload['date'],row)
        requests+=1
        try:
            ranks=parse_popularity(fetcher(url),row)
        except (HTTPError,URLError,TimeoutError,OSError):
            break  # no retries/bypass on blocked or unreachable origin
        except (ValueError,UnicodeError):
            ranks=None
        if ranks is None:
            failures+=1
            if failures>=3:break
            continue
        failures=0
        row.update(ranks,popularity_source_ref=url,
                   popularity_observed_at_jst=datetime.now(JST).isoformat(timespec='seconds'))
        count+=1
    return payload,count,requests
