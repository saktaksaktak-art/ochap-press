#!/usr/bin/env python3
"""Export public aggregate counts only from a read-only formal BC state snapshot."""
import argparse
import base64
import gzip
import hashlib
import json
import re
from pathlib import Path

NAMES = "桐生 戸田 江戸川 平和島 多摩川 浜名湖 蒲郡 常滑 津 三国 びわこ 住之江 尼崎 鳴門 丸亀 児島 宮島 徳山 下関 若松 芦屋 福岡 唐津 大村".split()
KEYS = ("n", "accuracy_n", "head_hits", "main_hits", "exacta_hits", "stake_yen", "return_yen")

def unpack(obj):
    raw = gzip.decompress(base64.b64decode(obj["gzip_base64"], validate=True))
    if len(raw) != obj["size"] or hashlib.sha256(raw).hexdigest() != obj["sha256"]:
        raise ValueError("packed payload integrity mismatch")
    return json.loads(raw)

def flag(value):
    if type(value) is not bool:
        raise ValueError("missing boolean score")
    return int(value)

def count(value):
    if type(value) is not int or value < 0:
        raise ValueError("invalid count")
    return value

def hit(ticket):
    if "hit" in ticket:
        return flag(ticket["hit"])
    value = count(ticket["hits_accuracy_denom"])
    if value > 1:
        raise ValueError("invalid race hit count")
    return value

def export(raw):
    wrapper = json.loads(raw)
    if wrapper["schema"] != "ochap.bc.deterministic_state.v1":
        raise ValueError("unknown state schema")
    state = unpack(wrapper["payload"])
    ledger = unpack(state["formal_ledger"])
    if ledger["schema"] != "ochap.formal_bc_counter_ledger.v1" or ledger["period_ordinal"] != 2:
        raise ValueError("unexpected ledger schema or period; review required")
    baseline, added = ledger["already_certified_baseline_rows"], ledger["added"]["rows"]
    if set(baseline) & set(added):
        raise ValueError("duplicate formal keys")
    rows = baseline | added
    keys = ledger["all_counted_race_keys"]
    if len(rows) != len(keys) or len(keys) != ledger["cumulative"] or set(rows) != set(keys) or not rows:
        raise ValueError("formal key/counter mismatch")
    venues = [{"name": name, "venue_code": i+1,
               "races": [{"race": j+1, **dict.fromkeys(KEYS, 0)} for j in range(12)]}
              for i, name in enumerate(NAMES)]
    for key, row in rows.items():
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}-\d{2}-\d{2}", key):
            raise ValueError("invalid formal key")
        venue, race = map(int, key.split("-")[-2:])
        if not (1 <= venue <= 24 and 1 <= race <= 12) or row.get("race_key", key) != key:
            raise ValueError("invalid venue/race")
        if row.get("counts_toward_formal_bc_1000r") is not True or row.get("prediction_stage") != "M0":
            raise ValueError("unexpected formal row scope")
        p = row["predictions"]
        if "tickets" in p:
            main, exacta = p["tickets"]["main"], p["tickets"]["main_exacta_projection"]
            excluded, head = flag(row["official_accuracy_excluded"]), flag(p["main_hit"])
        elif "categories" in p:
            main, exacta = p["categories"]["main_trifecta"], p["categories"]["main_exacta_proj"]
            denominator = count(main["accuracy_denominator_races"])
            if denominator not in (0,1) or exacta["accuracy_denominator_races"] != denominator:
                raise ValueError("inconsistent legacy accuracy denominator")
            excluded, head = 1-denominator, flag(p["honmei_hit"])
        else:
            raise ValueError("unknown score format")
        x = venues[venue-1]["races"][race-1]
        x["n"] += 1
        if not excluded:
            x["accuracy_n"] += 1
            x["head_hits"] += head
            x["main_hits"] += hit(main)
            x["exacta_hits"] += hit(exacta)
        x["stake_yen"] += count(main["investment_yen"])
        x["return_yen"] += count(main["payout_yen"]) + count(main["refund_yen"])
    totals = {k: sum(c[k] for v in venues for c in v["races"]) for k in KEYS}
    git_blob = hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()
    return {"schema": "ochap.public.bc_heatmap.v1", "source_revision": state["revision"],
            "source_blob_sha": git_blob, "ledger_sha256": state["formal_ledger"]["sha256"],
            "period_start": min(rows)[:10], "period_end": max(rows)[:10],
            "scope": "ocha_M0_formal_period2", "totals": totals, "venues": venues}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--state", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.state.resolve() == args.output.resolve():
        raise ValueError("must not overwrite BC state")
    raw = args.state.read_bytes()
    result = export(raw)
    if args.state.read_bytes() != raw:
        raise ValueError("state changed during export")
    if args.output.exists():
        old = json.loads(args.output.read_bytes())
        if old.get("source_revision", -1) > result["source_revision"]:
            raise ValueError("refusing older revision")
        if old.get("source_revision") == result["source_revision"] and old != result:
            raise ValueError("same revision, divergent snapshot; review required")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    tmp = args.output.with_suffix(args.output.suffix + ".tmp")
    tmp.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    tmp.replace(args.output)
    print(json.dumps(result["totals"], ensure_ascii=False))

if __name__ == "__main__":
    main()
