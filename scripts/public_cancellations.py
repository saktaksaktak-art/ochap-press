"""Newspaper-only official cancellation announcements, never race settlements."""
import re
from datetime import datetime
from zoneinfo import ZoneInfo
from html.parser import HTMLParser
from urllib.parse import urlsplit, parse_qs
from urllib.request import Request, urlopen

def official_index(day):
    return 'https://www.boatrace.jp/owpc/pc/race/index?hd='+day.replace('-','')

def announced_races(label):
    m=re.fullmatch(r'([1-9]|1[0-2])R(以降)?中止',label)
    if m:
        n=int(m[1])
        return range(n,13) if m[2] else (n,)
    return range(1,13) if label=='全レース中止' else ()

class Index(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.body=None
        self.cell=None
        self.bodies=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='tbody':
            self.body={'cells':[], 'links':[]}
        elif self.body is not None:
            if tag=='td':
                self.cell=[]
            elif tag=='a' and a.get('href'):
                self.body['links'].append(a['href'])
    def handle_data(self,data):
        if self.cell is not None:
            self.cell.append(data)
    def handle_endtag(self,tag):
        if tag=='td' and self.cell is not None:
            if self.body is not None:
                self.body['cells'].append(re.sub(r'\s+','', ''.join(self.cell)))
            self.cell=None
        elif tag=='tbody' and self.body is not None:
            self.bodies.append(self.body)
            self.body=None

def parse_index(html,day,observed):
    parser=Index()
    parser.feed(html)
    found={}
    for body in parser.bodies:
        codes=set()
        for link in body['links']:
            u=urlsplit(link)
            q=parse_qs(u.query)
            if (u.scheme,u.netloc) not in (('https','www.boatrace.jp'),('','')) or u.path!='/owpc/pc/race/raceindex':
                continue
            if q.get('hd')!=[day.replace('-','')] or len(q.get('jcd',[]))!=1:
                continue
            v=q['jcd'][0]
            if re.fullmatch(r'0[1-9]|1[0-9]|2[0-4]',v):
                codes.add(int(v))
        labels=[c for c in body['cells'] if announced_races(c)]
        if len(codes)!=1 or len(labels)!=1:
            continue
        venue=next(iter(codes))
        for no in announced_races(labels[0]):
            key=(venue,no)
            if key in found:
                raise ValueError('Duplicate official cancellation announcement')
            found[key]={'venue_code':venue,'race_no':no,'status':'OFFICIAL_CANCELLED',
                'announcement':labels[0],'source_url':official_index(day),'observed_at_jst':observed}
    return [found[k] for k in sorted(found)]

def validated(payload):
    day=payload['date']
    rows=payload.get('cancellations',[])
    if not isinstance(rows,list):
        raise ValueError('Invalid cancellation list')
    out={}
    for row in rows:
        v,n=row.get('venue_code'),row.get('race_no')
        if (type(v) is not int or not 1<=v<=24 or type(n) is not int or not 1<=n<=12
            or row.get('status')!='OFFICIAL_CANCELLED' or row.get('source_url')!=official_index(day)
            or n not in announced_races(row.get('announcement',''))):
            raise ValueError('Invalid official cancellation evidence')
        t=datetime.fromisoformat(row['observed_at_jst'])
        if t.tzinfo is None or t.astimezone(ZoneInfo('Asia/Tokyo')).date().isoformat()<day or (v,n) in out:
            raise ValueError('Invalid or duplicate cancellation observation')
        out[(v,n)]=row
    return out

def fetch_cancellations(day,observed):
    url=official_index(day)
    req=Request(url,headers={'User-Agent':'OchaPPressCancellation/1.0','Accept':'text/html'})
    with urlopen(req,timeout=12) as response:
        if response.status!=200 or response.geturl()!=url:
            raise ValueError('Unexpected official index response')
        raw=response.read(2_000_001)
    if len(raw)>2_000_000:
        raise ValueError('Official index exceeds byte budget')
    return parse_index(raw.decode('utf-8'),day,observed)
