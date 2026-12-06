#!/usr/bin/env python3
"""Concurrent-safe public results merge. Official legacy rows never downgraded.
Unverified API rows may be corrected by fresher API data. No BC writes.
"""
from __future__ import annotations
import argparse,json,re
from datetime import datetime
from pathlib import Path
from popularity_enrichment import FIELDS as POPULARITY_FIELDS, official_url
from public_cancellations import validated as validated_cancellations
from official_list_confirmation import validate_list_evidence, KIND

SOURCE_RE=re.compile(r'^https://www\.boatrace\.jp/owpc/pc/race/raceresult\?')
API_RE=re.compile(r'^https://boatraceopenapi\.github\.io/api/v1/\d{4}/\d{8}\.json$')
DATE_RE=re.compile(r'^\d{4}-\d{2}-\d{2}$')
CORE=('venue_code','race_no','order','method','trifecta_payout_yen')
OPTIONAL_SETTLEMENT=('exacta_payout_yen','refund_boats')
OPTIONAL_RESULT_DETAIL=('api_result',)
BASE_RESULT_FIELDS=CORE+OPTIONAL_SETTLEMENT+OPTIONAL_RESULT_DETAIL
RESULT_FIELDS=BASE_RESULT_FIELDS+POPULARITY_FIELDS

def same_settlement(a,b):
    return all(a.get(k)==b.get(k) for k in ('order','trifecta_payout_yen','exacta_payout_yen'))

def with_popularity(row,other):
    if not same_settlement(row,other) or not all(k in other for k in POPULARITY_FIELDS):return row
    if all(k in row for k in POPULARITY_FIELDS) and datetime.fromisoformat(row['popularity_observed_at_jst'])>=datetime.fromisoformat(other['popularity_observed_at_jst']):return row
    return {**row,**{k:other[k] for k in POPULARITY_FIELDS}}

def check_popularity(row,day):
    if not any(k in row for k in POPULARITY_FIELDS):return
    if not all(k in row for k in POPULARITY_FIELDS) or row['popularity_source_ref']!=official_url(day,row) or 'exacta_payout_yen' not in row:
        raise ValueError('Invalid popularity source or settlement')
    for key,maximum in [('trifecta_popularity',120),('exacta_popularity',30)]:
        value=row[key]
        if value is not None and (type(value)!=int or not 1<=value<=maximum):raise ValueError('Invalid payout popularity')
    t=datetime.fromisoformat(row['popularity_observed_at_jst'])
    if t.tzinfo is None:raise ValueError('Popularity observation missing zone')


def check_api_snapshot(r, day):
    if 'api_result' not in r:
        return  # compatible with historical schema 1.0 rows
    raw=r['api_result']
    if not isinstance(raw,dict) or raw.get('date')!=day or raw.get('stadium_number')!=r['venue_code'] or raw.get('race_number')!=r['race_no']:
        raise ValueError('API result snapshot identity mismatch')
    racers=raw.get('racers')
    if not isinstance(racers,dict) or set(racers)!=set('123456'):
        raise ValueError('API result snapshot missing racer identities')
    for n in range(1,7):
        racer=racers[str(n)]
        if not isinstance(racer,dict) or racer.get('entry_number')!=n or type(racer.get('number')) is not int or not 1000<=racer['number']<=9999:
            raise ValueError('Invalid API result snapshot racer identity')
    podium={n:racers[str(n)].get('place_number') for n in range(1,7)}
    for rank,boat in enumerate(r['order'],1):
        if podium[boat]!=rank or list(podium.values()).count(rank)!=1:
            raise ValueError('API result snapshot podium mismatch')
    payouts=raw.get('payouts')
    tf=payouts.get('trifecta') if isinstance(payouts,dict) else None
    if not isinstance(tf,list) or len(tf)!=1 or not isinstance(tf[0],dict) or tf[0].get('combination')!='-'.join(map(str,r['order'])) or tf[0].get('amount')!=r['trifecta_payout_yen']:
        raise ValueError('API result snapshot payout mismatch')

def checked(payload):
    if not isinstance(payload,dict) or payload.get('schema_version')!='1.0':
        raise ValueError('Invalid public results format')
    day=payload.get('date')
    if not isinstance(day,str) or not DATE_RE.fullmatch(day) or not isinstance(payload.get('races'),list):
        raise ValueError('Missing date or races')
    rows={}
    for r in payload['races']:
        if not isinstance(r,dict):raise ValueError('Invalid race row')
        venue,no=r.get('venue_code'),r.get('race_no')
        if type(venue)!=int or not 1<=venue<=24 or type(no)!=int or not 1<=no<=12:
            raise ValueError('Invalid race identity')
        order=r.get('order')
        if not isinstance(order,list) or len(order)!=3 or any(type(n)!=int or not 1<=n<=6 for n in order) or len(set(order))!=3:
            raise ValueError('Invalid race order')
        if r.get('method') is not None and not isinstance(r.get('method'),str):
            raise ValueError('Invalid result method')
        if type(r.get('trifecta_payout_yen'))!=int or r['trifecta_payout_yen']<100:
            raise ValueError('Invalid payout')
        if 'exacta_payout_yen' in r and (type(r['exacta_payout_yen']) is not int or r['exacta_payout_yen']<100):
            raise ValueError('Invalid exacta payout')
        if 'refund_boats' in r:
            boats=r['refund_boats']
            if not isinstance(boats,list) or any(type(boat) is not int or not 1<=boat<=6 for boat in boats) or set(boats).intersection(order):
                raise ValueError('Invalid refund boats')
        if r.get('official_confirmed') is True:
            if r.get('official_confirmation_kind') is not None or r.get('official_list_evidence') is not None:
                validate_list_evidence(r,day)
            elif not r.get('method') or not SOURCE_RE.match(str(r.get('official_result_source_ref',''))):
                raise ValueError('Official row missing original evidence')
        elif r.get('official_confirmed') is False:
            if r.get('result_status')!='API_REPORTED' or not API_RE.fullmatch(str(r.get('result_source_ref',''))):
                raise ValueError('Unverified API row missing source/status')
            if not r.get('source_observed_at_jst'):
                raise ValueError('API observation time missing')
            t=datetime.fromisoformat(r['source_observed_at_jst'])
            if t.tzinfo is None:raise ValueError('API timestamp missing time zone')
        else:
            raise ValueError('Unknown official confirmation state')
        check_api_snapshot(r, day)
        check_popularity(r,day)
        key=(venue,no)
        if key in rows:raise ValueError('Duplicate race key')
        rows[key]=r
    validated_cancellations(payload)
    return day,rows

def merge(current, proposed):
    new_day,new_rows=checked(proposed)
    if current is None:
        cancellations=validated_cancellations(proposed)
        if not set(cancellations).intersection(new_rows):return proposed
        return {**proposed,'cancellations':[v for k,v in sorted(cancellations.items()) if k not in new_rows]}
    old_day,old_rows=checked(current)
    if old_day!=new_day:raise ValueError('Cross-date results merge forbidden')
    joined=dict(old_rows)
    changes=0
    for key,new in new_rows.items():
        old=joined.get(key)
        if old is None:
            joined[key]=new;changes+=1
            continue
        if old['official_confirmed'] is True:
            if new['official_confirmed'] is True and any(old.get(x)!=new.get(x) for x in CORE):
                raise ValueError('Conflicting confirmed race result: '+str(key))
            enriched=with_popularity(old,new)
            if enriched!=old:joined[key]=enriched;changes+=1
            continue  # official legacy evidence is never downgraded by new API
        if new['official_confirmed'] is True:
            joined[key]=with_popularity(new,old);changes+=1
            continue
        if old['order']==new['order']:
            new={**{field:old[field] for field in OPTIONAL_SETTLEMENT if field in old},**new}
        # A legacy caller with no snapshot must not erase a matching saved snapshot.
        if ('api_result' not in new and all(old.get(x)==new.get(x) for x in CORE+OPTIONAL_SETTLEMENT)) or all(old.get(x)==new.get(x) for x in BASE_RESULT_FIELDS):
            enriched=with_popularity(old,new)
            if enriched!=old:joined[key]=enriched;changes+=1
            continue  # unchanged content should not trigger extra Git commits
        old_at=datetime.fromisoformat(old['source_observed_at_jst'])
        new_at=datetime.fromisoformat(new['source_observed_at_jst'])
        if new_at>old_at:
            joined[key]=with_popularity(new,old);changes+=1
        elif new_at==old_at:
            raise ValueError('Inconsistent API correction timestamps: '+str(key))
        else:
            enriched=with_popularity(old,new)
            if enriched!=old:joined[key]=enriched;changes+=1
    old_c=validated_cancellations(current)
    new_c=validated_cancellations(proposed)
    cancellations={**new_c,**old_c}
    cancellations={k:v for k,v in cancellations.items() if k not in joined}
    if not changes and cancellations==old_c:return current
    out=dict(proposed)
    out['races']=[joined[k] for k in sorted(joined)]
    if any(r.get('official_confirmation_kind') == KIND for r in out['races']):
        out['source_policy']='Unified third-party API plus official venue-list reader verification; formal BC is separate.'
    if cancellations or 'cancellations' in current or 'cancellations' in proposed:
        out['cancellations']=[cancellations[k] for k in sorted(cancellations)]
    return out

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--current',required=True,type=Path)
    parser.add_argument('--incoming',required=True,type=Path)
    parser.add_argument('--output',required=True,type=Path)
    args=parser.parse_args()
    old=json.loads(args.current.read_text(encoding='utf-8')) if args.current.exists() else None
    new=json.loads(args.incoming.read_text(encoding='utf-8'))
    merged=merge(old,new)
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(merged,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print('RECONCILED_PUBLIC_RESULTS',args.output,'rows',len(merged['races']))

if __name__=='__main__': main()
