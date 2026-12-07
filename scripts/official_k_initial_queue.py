"""R04-C initial acquisition planner and resumable offline-tested engine.

No live transport or Drive credentials are wired here. Adapter implementations
and network/remote writes require separate approval. Never emit a trusted
manifest or publish a newspaper from this module.
"""
from dataclasses import dataclass
from datetime import date, timedelta
from hashlib import sha256
from pathlib import Path
import io
import json
import os
import re
import time
import zipfile

START, END = date(2026, 6, 7), date(2026, 12, 6)
SEED = "2026-12-06"
SEED_SHA = "58e1131433b002a3f330289d9a8b424c34134179c1d2ee1f56c857afc6f7ed1a"
SEED_ZIP_SHA = "b0c8a820a8017fff7e22518eb4e611b847c019d7901054387193f6a9427d9c23"
SEED_DRIVE = {
    "primary": ("1YOGc9n1Zi0LYDVHc0lC92_XZYuWOaNT6", "12dGJyBRNt0VV2AfALIN_0tvonAzJtulx"),
    "standby": ("1OtKFX-X2zDIymnO5VZYSXDSxQDUNENLX", "13lWdU4PvgaWofd-2BkZMhVOVWemOVguW"),
}
MIN_INTERVAL = 3.0  # provisional; live policy requires separate approval
MAX_BATCH = 3  # pilot ceiling, not a production rate authorization
MAX_BYTES = 4_000_000


def digest(raw):
    return sha256(raw).hexdigest()


@dataclass(frozen=True)
class Target:
    key: str
    filename: str
    url: str
    source: str


def targets():
    result = []
    for i in range((END-START).days+1):
        d = START + timedelta(days=i)
        result.append(Target(str(d), str(d)+".lzh",
            f"https://www1.mbrace.or.jp/od2/K/{d:%Y%m}/k{d:%y%m%d}.lzh",
            "official_results"))
    for key, hcd in (("sg","01"), ("g1","02")):
        result.append(Target("2026-"+key, "2026-"+key+".html",
            f"https://www.boatrace.jp/owpc/pc/race/gradesch?hcd={hcd}",
            "official_grade_schedule"))
    return result


BY_KEY = {t.key:t for t in targets()}


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def seed_from_zips(primary, standby, *, zip_pin=SEED_ZIP_SHA, raw_pin=SEED_SHA):
    """Both inputs must be independently read from the specified saved IDs."""
    require(primary == standby and digest(primary) == zip_pin, "seed ZIP mismatch")
    with zipfile.ZipFile(io.BytesIO(primary)) as z:
        require(sorted(z.namelist()) == [SEED+".lzh", "receipt.json"], "unexpected ZIP members")
        require(z.testzip() is None, "seed CRC mismatch")
        raw = z.read(SEED+".lzh")
        rec = json.loads(z.read("receipt.json"))
    require(digest(raw) == raw_pin and rec.get("sha256") == raw_pin
            and rec.get("date") == SEED and rec.get("result") == "PASS"
            and rec.get("bytes") == len(raw), "seed evidence mismatch")
    return raw, rec


def atomic_new(path, raw):
    """Exclusive local candidate storage; never overwrite a different object."""
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        require(path.is_file() and not path.is_symlink() and path.read_bytes()==raw,
                "existing content conflict")
        return
    tmp = path.with_name(path.name+".pending")
    with tmp.open("xb") as f:
        f.write(raw)
        f.flush()
        os.fsync(f.fileno())
    try:
        os.link(tmp, path)
    finally:
        tmp.unlink()
    require(path.read_bytes()==raw, "local readback mismatch")


class Queue:
    """Append-only per-key receipts and content-addressed staging.

    One worker only; callers must enforce an external exclusive lock.
    No raw acquisition is performed by constructing or inspecting this queue.
    """
    def __init__(self, root):
        self.root = Path(root)

    def events(self, key):
        require(key in BY_KEY, "unknown key")
        p = self.root/"events"/key
        if not p.exists():
            return []
        rows = sorted(p.glob("*.json"))
        result = []
        for i, f in enumerate(rows, 1):
            require(f.name == f"{i:06}.json", "event sequence gap")
            doc = json.loads(f.read_bytes())
            require(doc.get("key")==key, "event key mismatch")
            result.append(doc)
        return result

    def append(self, key, state, **fields):
        rows = self.events(key)
        raw = (json.dumps({"key":key,"state":state,**fields},
            sort_keys=True,separators=(",",":"))+"\n").encode()
        atomic_new(self.root/"events"/key/f"{len(rows)+1:06}.json",raw)

    def stage(self, key, raw):
        h=digest(raw)
        atomic_new(self.root/"objects"/h,raw)
        self.append(key,"staged",sha256=h,bytes=len(raw))
        return h

    def seed(self, primary, standby, *, zip_pin=SEED_ZIP_SHA, raw_pin=SEED_SHA):
        raw, _ = seed_from_zips(primary, standby, zip_pin=zip_pin, raw_pin=raw_pin)
        rows = self.events(SEED)
        if rows:
            require(rows[-1]["state"]=="preserved" and rows[-1]["sha256"]==raw_pin,
                    "seed state conflict")
            return
        h=self.stage(SEED,raw)
        self.append(SEED,"preserved",sha256=h,bytes=len(raw),seed_zip_sha256=zip_pin,
                    storage_refs=SEED_DRIVE,independent_authentication="HOLD")

    def pending(self):
        return [t for t in targets() if not self.events(t.key)
                or self.events(t.key)[-1]["state"]!="preserved"]

    def candidate_inventory(self):
        rows={}
        for t in targets():
            e=self.events(t.key)
            if e and e[-1]["state"]=="preserved":
                row=e[-1]
                rows[t.key]={"filename":t.filename,"source":t.source,"sha256":row["sha256"]}
        return {"status":"untrusted_candidate_only","independent_authentication":"HOLD",
                "archives":{k:v for k,v in rows.items() if BY_KEY[k].source=="official_results"},
                "schedules":{k:v for k,v in rows.items() if BY_KEY[k].source=="official_grade_schedule"}}


def validate_saved(target, raw):
    """Reuse existing parsers. Only invoked by an explicitly supplied adapter run."""
    from build_national_course_baseline import parse_day, grades
    require(0 < len(raw) <= MAX_BYTES, "invalid source size")
    if target.source=="official_results":
        venues, missing, excluded = parse_day(raw,date.fromisoformat(target.key))
        require(not missing and sum(map(len,venues.values()))>0, "unresolved or empty day")
        return {"venue_count":len(venues),"races":sum(map(len,venues.values())),
                "excluded":dict(excluded)}
    html=raw.decode("utf-8")
    require(re.search(r"2026\s*年",html), "schedule year not confirmed")
    g=grades([(2026,html)])
    require(g and set(g.values())=={target.key.split("-")[-1].upper()},
            "wrong schedule class")
    return {"venue_days":len(g)}


def run_pilot(queue, *, fetch, primary, standby, validate, batch=MAX_BATCH,
              sleep=time.sleep, interval=MIN_INTERVAL):
    """Adapter contract: fetch(Target)->(status,final_url,raw); store.read(name)
    -> bytes or None; store.create(name,raw) must be create-only, no overwrite.
    A fetch adapter must enforce HTTPS, no redirects, bounded size/time and no retries.
    Only staged validated content is written; no live adapters are provided.
    A failed/unknown fetch is HOLD, never retried automatically.
    """
    require(1<=batch<=MAX_BATCH and interval>=MIN_INTERVAL,"pilot limits")
    require(primary is not standby,"storage adapters must differ")
    require(queue.events(SEED) and queue.events(SEED)[-1]["state"]=="preserved",
            "verified dual seed required before any acquisition")
    count=0
    eligible=[]
    for target in queue.pending():
        rows=queue.events(target.key)
        if not rows or rows[-1]["state"] in ("staged","storage_hold"):
            eligible.append(target)
    for target in eligible[:batch]:
        rows=queue.events(target.key)
        # A fetch HOLD is retained, but does not block unrelated days.
        try:
            if rows:
                staged=next(e for e in reversed(rows) if e["state"]=="staged")
                h=staged["sha256"]
                raw=(queue.root/"objects"/h).read_bytes()
                require(digest(raw)==h,"staged SHA mismatch")
                validate(target,raw)
            else:
                if count: sleep(interval)
                queue.append(target.key,"fetch_intent")
                count+=1
                status,url,raw=fetch(target)
                require(status==200 and url==target.url and isinstance(raw,bytes)
                        and 0<len(raw)<=MAX_BYTES,"source response invalid")
                validate(target,raw)
                h=queue.stage(target.key,raw)
            name=target.key+"_"+h+Path(target.filename).suffix
            for store in (primary,standby):
                got=store.read(name)
                if got is None:
                    store.create(name,raw)
                else:
                    require(got==raw,"remote content conflict")
                require(store.read(name)==raw,"remote readback mismatch")
            queue.append(target.key,"preserved",sha256=h,bytes=len(raw),
                         independent_authentication="HOLD")
        except Exception as exc:
            rows=queue.events(target.key)
            state="storage_hold" if any(e["state"]=="staged" for e in rows) else "fetch_hold"
            queue.append(target.key,state,error=type(exc).__name__+": "+str(exc)[:160])
    return {"fetches":count,"remaining":len(queue.pending()),
            "independent_authentication":"HOLD"}


def correction_candidate(queue,key,raw,validate):
    """Preserve a conflicting revision as a local candidate, not a current pointer."""
    require(key in BY_KEY and queue.events(key),"no existing reference")
    latest=queue.events(key)[-1]
    require(latest["state"]=="preserved","no preserved revision")
    validate(BY_KEY[key],raw)
    h=digest(raw)
    if latest["sha256"]==h:
        return "unchanged"
    atomic_new(queue.root/"corrections"/key/h,raw)
    return "HOLD"
