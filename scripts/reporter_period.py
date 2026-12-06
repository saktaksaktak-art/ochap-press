"""Deterministic newspaper-only daily summary. No network or formal BC.
Replace one date when its published inputs change; never scan historical results.
Unsupported/absent source formats remain unscored. No inferred main marks.
"""
import base64
import gzip
import hashlib
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

PATH=Path("data/reporter-period-daily.json")
SCHEMA="ochap.press.reporter-daily.v1"
GROUPS=("main","reverse","navi")
REPORTERS=("ocha","gemi")
JST=timezone(timedelta(hours=9))
ARTICLE=re.compile(r"<article\b([^>]*)>(.*?)</article>",re.S)
ATTR=re.compile(r'([\w-]+)="([^"]*)"')
BADGE=re.compile(r'<span class="bnum b[1-6]">([1-6])</span>')
CATS=re.compile(r'<h3>(本線|逆張り|舟券ナビ).*?</h3>\s*<div class="tickets(?: reverse)?">(.*?)</div>',re.S)

def digest(b):
    return hashlib.sha256(b).hexdigest()

def parse_time(v):
    try:
        t=datetime.fromisoformat(v)
        return t if t.tzinfo is not None else None
    except (TypeError,ValueError):
        return None

def before(close,*times):
    return close is not None and all(t is not None and t<close for t in times)

def mark(v):
    return str(v) if str(v) in tuple("123456") else None

def sha(v):
    return isinstance(v,str) and re.fullmatch(r"[a-f0-9]{64}",v) is not None

def tickets(v):
    if not isinstance(v,list) or any(not isinstance(t,str) or not re.fullmatch(r"[1-6]-[1-6]-[1-6]",t) or len(set(t.split("-")))!=3 for t in v):
        raise ValueError("invalid published ticket")
    return list(dict.fromkeys(v))

def unpack(path):
    raw=path.read_bytes()
    if path.name.endswith(".gz.b64.txt"):
        return gzip.decompress(base64.b64decode(b"".join(raw.split()),validate=True))
    return gzip.decompress(raw) if path.suffix==".gz" else raw

def local(root,value):
    if not isinstance(value,str) or not re.fullmatch(r"[\w./-]+",value) or value.startswith("/") or ".." in Path(value).parts:
        return None
    p=root/value
    return p if p.is_file() else None

def sources(root,result):
    day=result["date"]
    index=json.loads((root/"data/issue-index.json").read_text())
    issue=next((x for x in index["issues"] if x["date"]==day),None)
    if issue is None:
        return None
    archive=local(root,issue.get("reader_path") or issue.get("path"))
    gemi=local(root,issue.get("gemi_json"))
    # Hash only the scoring fields, not observations that merely change timestamps.
    relevant=[{k:r.get(k) for k in ("venue_code","race_no","order","official_confirmed","result_status","trifecta_payout_yen","exacta_payout_yen","refund_boats")} for r in result["races"]]
    relevant.sort(key=lambda r:(r["venue_code"],r["race_no"]))
    from public_cancellations import validated
    cancelled=sorted(validated(result))
    timing_fields=("date","edition","mode","edition_status","path","reader_path","gemi_json","forecast_sha256","forecast_frozen_at_jst","publication_timing_checked_at","reporters","post_deadline_reference_races","gemi_first_publication_confirmed_at_jst","gemi_publication_timing_checked_at","gemi_original_sha256","gemi_public_sha256","gemi_publication_pending","gemi_status","official_target_races","races")
    evidence={"logic":"v1.1","issue":digest(json.dumps({k:issue.get(k) for k in timing_fields},sort_keys=True,ensure_ascii=False).encode()),
              "ocha_public_file":digest(archive.read_bytes()) if archive else None,
              "gemi_public_file":digest(gemi.read_bytes()) if gemi else None,
              "results":digest(json.dumps([relevant,cancelled],sort_keys=True).encode())}
    return issue,archive,gemi,evidence,cancelled

def ocha_cards(issue,archive):
    out,deadlines={},{}
    if not archive or issue.get("mode","M0")!="M0" or issue.get("edition","M0")!="M0":
        return out,deadlines
    late=set(issue.get("post_deadline_reference_races",[]))
    for attrs,article in ARTICLE.findall(unpack(archive).decode("utf-8")):
        a=dict(ATTR.findall(attrs))
        rid=a.get("id","")
        if not re.fullmatch(r"v(?:[1-9]|1[0-9]|2[0-4])-r(?:[1-9]|1[0-2])",rid):
            continue
        if rid in deadlines:
            raise ValueError("duplicate archive race")
        close=parse_time(a.get("data-deadline"))
        if close is None or close.astimezone(JST).date().isoformat()!=issue["date"]:
            continue
        deadlines[rid]=close
        if rid in late or a.get("data-postdeadline-reference")=="true":
            continue
        frozen=issue.get("reporters",{}).get("ocha",{}).get("frozen_at_jst") or issue.get("forecast_frozen_at_jst")
        if not sha(issue.get("forecast_sha256")) or not before(close,parse_time(issue.get("publication_timing_checked_at")),parse_time(frozen)):
            continue
        copy=article.split('<div class="copy">',1)
        if len(copy)!=2:
            continue
        content=copy[1].split('<div class="branches">',1)[0]
        groups={}
        for name,body in CATS.findall(content):
            key={"本線":"main","逆張り":"reverse","舟券ナビ":"navi"}[name]
            if key in groups:
                raise ValueError("duplicate published category")
            parsed=[]
            for chunk in re.findall(r'<b class="ticket"[^>]*>(.*?)</b>',body,re.S):
                boats=BADGE.findall(chunk)
                if len(boats)!=3:
                    raise ValueError("unsupported published ticket markup")
                parsed.append("-".join(boats))
            groups[key]=tickets(parsed)
        if set(groups)!=set(GROUPS) or len(groups["main"]) not in (3,4):
            continue
        lead=re.search(r'<p class="lead">(.*?)</p>',content,re.S)
        m=re.search(r'◎\s*<span class="bnum b[1-6]">([1-6])</span>',lead[1]) if lead else None
        out[rid]={"groups":groups,"mark":m[1] if m else None}
    return out,deadlines

def gemi_cards(issue,path,deadlines):
    out={}
    if not path:
        return out
    raw=unpack(path)
    doc=json.loads(raw)
    if doc.get("date")!=issue["date"] or doc.get("reporter")!="gemi" or doc.get("mode","M0")!="M0" or not isinstance(doc.get("races"),dict):
        return out
    obs=issue.get("gemi_first_publication_confirmed_at_jst") or issue.get("gemi_publication_timing_checked_at")
    observation=parse_time(obs)
    obs_valid=observation is not None and observation.astimezone(JST).date().isoformat()==issue["date"]
    recorded=parse_time(issue.get("reporters",{}).get("gemi",{}).get("recorded_freeze_at_jst"))
    original=issue.get("gemi_original_sha256")
    public=issue.get("gemi_public_sha256")
    source=sha(original) or (original is None and sha(public) and obs_valid and digest(raw)==public)
    for rid,r in doc["races"].items():
        close=deadlines.get(rid)
        freeze=parse_time(r.get("freeze_at"))
        if close is None or parse_time(r.get("closing_at"))!=close or rid in issue.get("post_deadline_reference_races",[]):
            continue
        if r.get("mode","M0")!="M0" or r.get("status")!="published" or r.get("retrospective") is True or r.get("frozen_before_race_closing") is False or str(r.get("m0_status","")).startswith("POST_DEADLINE"):
            continue
        if obs and (not obs_valid or not before(close,observation)):
            continue
        strict=source and (not issue.get("gemi_publication_pending") or obs_valid) and before(close,observation if obs else parse_time(issue.get("publication_timing_checked_at")),recorded,freeze)
        legacy=issue.get("gemi_status")=="live_m0_pre_deadline" and issue.get("gemi_publication_pending") is not True and original is None and public is None and not obs and recorded is None and before(close,freeze) and freeze.astimezone(JST).date().isoformat()==issue["date"]
        if not (strict or legacy):
            continue
        bets=r.get("bets")
        if not isinstance(bets,dict) or any(k not in bets for k in GROUPS):
            continue
        groups={k:tickets(bets[k]) for k in GROUPS}
        if len(groups["main"]) not in (3,4):
            continue
        out[rid]={"groups":groups,"mark":mark(r.get("marks",{}).get("main"))}
    return out

FIELDS=("n","hits","head_n","head_hits","two_n","two_hits","purchased","stake","gross","refund","finance_n","pending_finance","api_n","cancelled","waiting","all_refunded")
def zero():
    return dict.fromkeys(FIELDS,0)

def score_one(ts,main_mark,r,cancelled=False,main=None):
    s=zero()
    if not ts:
        return s
    if r is None:
        s["cancelled" if cancelled else "waiting"]=1
        # Official cancellation announcement alone is not ticket settlement evidence.
        return s
    s["purchased"]=len(ts)
    s["stake"]=100*len(ts)
    order=r["order"]
    actual="-".join(map(str,order))
    refund=r.get("refund_boats")
    known=isinstance(refund,list) and all(type(n) is int and 1<=n<=6 for n in refund) and not set(refund).intersection(order)
    refunded=[t for t in ts if known and any(int(b) in refund for b in t.split("-"))]
    all_refunded=known and len(refunded)==len(ts)
    s["all_refunded"]=int(all_refunded)
    s["api_n"]=int(r.get("official_confirmed") is not True)
    if main_mark is not None:
        s["head_n"]=1
        s["head_hits"]=int(main_mark==str(order[0]))
    if not all_refunded:
        s["n"]=1
        s["hits"]=int(actual in ts)
    prefixes=set(t[:3] for t in (main or []))
    if prefixes and (not known or any(not any(int(b) in refund for b in t.split("-")) for t in prefixes)):
        s["two_n"]=1
        s["two_hits"]=int(actual[:3] in prefixes)
    hit=ts.count(actual)
    amount=r.get("trifecta_payout_yen")
    if not known or (hit and (type(amount) is not int or amount<100)):
        s["pending_finance"]=1
        return s
    s["finance_n"]=1
    s["refund"]=100*len(refunded)
    s["gross"]=s["refund"]+(hit*amount if hit else 0)
    return s

def add(target,source):
    for k in FIELDS:
        target[k]+=source[k]

def summarize(result,src):
    issue,archive,gemi,evidence,cancelled=src
    from reconcile_public_results import checked
    day,rows=checked(result)
    ocha,deadlines=ocha_cards(issue,archive)
    authors={"ocha":ocha,"gemi":gemi_cards(issue,gemi,deadlines)}
    output={a:{g:zero() for g in ("all",*GROUPS)} for a in REPORTERS}
    for a,forecasts in authors.items():
        for rid,f in forecasts.items():
            v,n=map(int,re.fullmatch(r"v(\d+)-r(\d+)",rid).groups())
            r=rows.get((v,n))
            for group in ("all",*GROUPS):
                ts=[t for k in GROUPS for t in f["groups"][k]] if group=="all" else f["groups"][group]
                add(output[a][group],score_one(ts,f["mark"],r,(v,n) in cancelled,f["groups"]["main"] if group in ("all","main") else None))
    return {"date":day,"source":evidence,"status":"REFERENCE","published_counts":{a:len(f) for a,f in authors.items()},
            "expected_races":issue.get("official_target_races",issue.get("races")),
            "reporters":output}

def load_index(root):
    path=root/PATH
    if not path.exists():
        return {"schema":SCHEMA,"days":{}}
    data=json.loads(path.read_text())
    if data.get("schema")!=SCHEMA or not isinstance(data.get("days"),dict):
        raise ValueError("invalid existing reporter period index")
    return data

def candidate(root,result):
    src=sources(root,result)
    if src is None:
        return None
    data=load_index(root)
    old=data["days"].get(result["date"])
    if old is not None and old.get("source")==src[3]:
        return None
    try:
        entry=summarize(result,src)
    except (ValueError,KeyError,TypeError,OSError,UnicodeError) as exc:
        # A changed input must never leave the preceding day version looking current.
        print("REPORTER_PERIOD_HOLD:",type(exc).__name__,str(exc))
        entry={"date":result["date"],"source":src[3],"status":"HOLD","reason":type(exc).__name__,"published_counts":{},"reporters":{}}
    data["days"][result["date"]]=entry
    return data

def needs_update(root,result):
    src=sources(root,result)
    return src is not None and load_index(root)["days"].get(result["date"],{}).get("source")!=src[3]
