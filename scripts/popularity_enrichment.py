#!/usr/bin/env python3
"""Bounded reader-only payout popularity enrichment. Never certifies formal BC."""
from datetime import datetime
import json
import sys
from html.parser import HTMLParser
import re
import time
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from urllib.parse import urlencode, urlsplit, parse_qs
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
    # Both official-list and popularity callers share this exact transport.
    # Observability only: no retries, timing policy, endpoint or exception changes.
    started=time.monotonic()
    status=None
    stage='request'
    error=None
    try:
        request=Request(url,headers={'User-Agent':'OchaPPressResults/1.2','Accept':'text/html'})
        stage='open'
        with urlopen(request,timeout=10) as response:
            status=response.status
            stage='response_validation'
            if response.status!=200 or response.geturl()!=url:
                raise ValueError('unexpected official response')
            stage='read'
            raw=response.read(2_000_001)
        stage='size_validation'
        if len(raw)>2_000_000:raise ValueError('official response exceeds budget')
        stage='complete'
        return raw
    except Exception as exc:
        error=exc
        if isinstance(exc,HTTPError):
            status=exc.code
        raise
    finally:
        # A diagnostic must never mask an original exception or change a result.
        # Do not emit response bodies, headers, arbitrary URLs or exception text.
        try:
            parsed=urlsplit(url)
            params=parse_qs(parsed.query)
            reason=getattr(error,'reason',None)
            errno=getattr(reason if isinstance(reason,BaseException) else error,'errno',None)
            event={
                'event':'official_fetch_diagnostic',
                'operation':{'resultlist':'official_list','raceresult':'popularity'}.get(parsed.path.rsplit('/',1)[-1],'unknown'),
                'date':params.get('hd',[None])[0],
                'venue_code':params.get('jcd',[None])[0],
                'race_no':params.get('rno',[None])[0],
                'http_status':status,
                'exception_type':type(error).__name__ if error is not None else None,
                'reason_type':type(reason).__name__ if reason is not None else None,
                'errno':errno if type(errno) is int else None,
                'stage':stage,
                'elapsed_ms':round((time.monotonic()-started)*1000),
                'success':error is None and stage=='complete',
            }
            print(json.dumps(event,ensure_ascii=False),file=sys.stderr,flush=True)
        except Exception:
            pass

def enrich(payload, fetcher=fetch_html, sleeper=time.sleep, limit=MAX_REQUESTS, *, clock=lambda: datetime.now(JST)):
    """At most 12 missing races per existing run; no repeat for unchanged settlement.
    Match both ordered combinations and both amounts. A failure leaves the API row intact.
    """
    if not payload:return payload,0,0
    if not 0<=limit<=MAX_REQUESTS:raise ValueError('popularity request budget')
    pending=[row for row in payload['races'] if not all(k in row for k in FIELDS)
             and isinstance(row.get('exacta_payout_yen'),int)]
    pending.sort(key=lambda r:(r.get('source_observed_at_jst',''),r['race_no'],r['venue_code']),reverse=True)
    # Rotate only the selection order. A stable pending set advances one
    # position per 20-minute bucket (including the observed 20-minute runs).
    # Two ten-minute slots can share a bucket; no new requests or retry state.
    if len(pending)>1:
        offset=(int(clock().timestamp())//1200)%len(pending)
        pending=pending[offset:]+pending[:offset]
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
