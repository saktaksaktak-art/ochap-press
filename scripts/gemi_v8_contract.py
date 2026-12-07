"""Versioned public-shape checks. Never establishes independent provenance or BC eligibility."""
import re
from datetime import datetime

V8 = "1.3-v8"
POLICY = "ochap.paper.diagrams.slit-only.v1"
SHA = re.compile(r"[0-9a-f]{64}")
RACE = re.compile(r"v(?:[1-9]|1[0-9]|2[0-4])-r(?:[1-9]|1[0-2])")

def require(condition, message):
    if not condition:
        raise ValueError(message)

def valid_sha(value):
    return isinstance(value, str) and SHA.fullmatch(value) is not None

def tickets(value, count=None):
    return (isinstance(value, list) and (count is None or len(value) == count)
            and all(isinstance(t, str) and re.fullmatch(r"[1-6]-[1-6]-[1-6]", t)
                    and len(set(t.split("-"))) == 3 for t in value)
            and len(set(value)) == len(value))

def version_main_count(doc):
    version = doc.get("schema_version")
    instruction = doc.get("instructions", {}).get("version")
    if version == V8 or instruction == "ochap.prediction.approved.v8":
        require(version == V8 and instruction == "ochap.prediction.approved.v8",
                "inconsistent v8 schema/instruction")
        return 4
    return 4 if instruction == "ochap.prediction.approved.v7" else 3

def check_v8(doc, expected_ids):
    require(version_main_count(doc) == 4 and doc.get("schema_version") == V8, "not v8")
    require(doc.get("reporter") == "gemi", "wrong reporter")
    date = doc.get("date")
    require(isinstance(date, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", date), "invalid date")
    datetime.strptime(date, "%Y-%m-%d")
    shared = doc.get("shared_input", {})
    sha = shared.get("sha256")
    require(valid_sha(sha) and shared.get("gate0_full_sha256") == sha
            and valid_sha(shared.get("gate0_canonical_sha256")), "invalid Gate0 SHA claims")
    require(shared.get("snapshot_id") == "OCHAP_SHARED_INPUT_" + date.replace("-", "") + "_M0_v1",
            "snapshot/date mismatch")
    require(doc["instructions"].get("diagram_policy") == POLICY, "wrong diagram policy")
    ids = list(expected_ids)
    require(bool(ids) and len(ids) == len(set(ids)) and all(RACE.fullmatch(x) for x in ids), "invalid expected race keys")
    races = doc.get("races")
    require(isinstance(races, dict) and bool(races) and set(races) <= set(ids), "unknown/missing race map")
    for rid, rec in races.items():
        require(isinstance(rec, dict) and rec.get("status") == "published", rid+": status")
        require(rec.get("input_sha256") == sha and rec.get("gate0_shared_input_sha256") == sha, rid+": input SHA")
        require(isinstance(rec.get("source_ref"), str) and bool(rec["source_ref"].strip()), rid+": source")
        frozen = datetime.fromisoformat(rec["freeze_at"])
        require(frozen.tzinfo is not None and rec["freeze_at"][:10] == date, rid+": freeze date")
        marks = rec.get("marks", {})
        mv = [marks.get(k) for k in ("main","second","third","fourth")]
        require(all(x in ("1","2","3","4","5","6") for x in mv) and len(set(mv)) == 4, rid+": marks")
        bets = rec.get("bets", {})
        require(set(bets) == {"main","reverse","navi"}, rid+": bet categories")
        require(tickets(bets["main"], 4) and tickets(bets["reverse"]) and bool(bets["reverse"]), rid+": main/reverse")
        require(not set(bets["main"]) & set(bets["reverse"]), rid+": overlapping main/reverse")
        nd = rec.get("navi_details", {})
        if nd.get("status") == "recommended":
            require(tickets(bets["navi"],4) and len({x[:3] for x in bets["navi"]}) == 1, rid+": navi axis")
            require(all(nd.get(k) for k in ("complement_target","missed_outcome","axis_reason","third_spread_reason","invalid_conditions")), rid+": navi details")
        else:
            require(nd.get("status") == "not_recommended" and bets["navi"] == [], rid+": navi status")
        require(all(isinstance(rec.get(k),str) and rec[k].strip() for k in ("reason","st_comment","first_mark")), rid+": editorial")
        require(all(rec.get("scenarios",{}).get(k) for k in ("escape","collapse")), rid+": scenarios")
        ranks = rec.get("main_rank_reasons")
        require(isinstance(ranks,list) and len(ranks)==4, rid+": rank count")
        for i,(rank,ticket) in enumerate(zip(ranks,bets["main"]),1):
            require(rank.get("rank")==i and rank.get("ticket")==ticket and isinstance(rank.get("reason"),str) and rank["reason"].strip(), rid+": rank order")
        d = rec.get("diagrams",{})
        require(d.get("diagram_policy")==POLICY and d.get("pause_1m_turn_svg") is True and d.get("tactical_1m_diagram_paused") is True, rid+": slit-only")
        order=d.get("entry_order")
        require(isinstance(order,list) and sorted(order)==list(range(1,7)), rid+": entry")
        slit=d.get("slit_courses")
        require(isinstance(slit,list) and len(slit)==6, rid+": slit slots")
        require([x.get("course") for x in slit]==list(range(1,7)) and [x.get("boat") for x in slit]==order, rid+": slit identity")
        require(all(isinstance(x.get("offset_px"),(int,float)) and not isinstance(x.get("offset_px"),bool) for x in slit), rid+": slit offset")
    return len(races)

def check_addition(previous, current):
    """Caller must independently pin previous bytes; compare entire frozen race objects."""
    require(previous.get("date")==current.get("date") and previous.get("reporter")==current.get("reporter"), "different issue")
    require(previous.get("schema_version")==current.get("schema_version") and previous.get("shared_input")==current.get("shared_input") and previous.get("instructions")==current.get("instructions"), "issue identity changed")
    old,new=previous["races"],current["races"]
    require(set(old)<=set(new), "frozen race removed")
    require(all(new[k]==v for k,v in old.items()), "frozen race changed")
    return len(set(new)-set(old))
