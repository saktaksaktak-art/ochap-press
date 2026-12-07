#!/usr/bin/env python3
"""Read-only public aggregate export; run with the private BC scripts on PYTHONPATH.
No formal state writes, new scoring or raw forecasts in output.
"""
import argparse
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
import bc_state as storage
import score_backcheck_reference as bc

JST = timezone(timedelta(hours=9))
GROUPS = ("main", "reverse", "navi", "main_exacta_projection")
FIELDS = ("accuracy_races", "hits", "financial_races", "financial_pending_races",
          "settled_investment_yen", "settled_payout_yen", "settled_refund_yen")

def integer(value, nullable=False):
    if value is None and nullable:
        return None
    if type(value) is not int or value < 0:
        raise ValueError("invalid aggregate integer")
    return value

def project(summary):
    marks = summary["main_hit"]
    head = {k: integer(marks[k]) for k in ("hits", "denominator")}
    if head["hits"] > head["denominator"]:
        raise ValueError("invalid head denominator")
    tickets = {}
    for group in GROUPS:
        source = summary["tickets"][group]
        row = {k: integer(source[k], nullable=k.startswith("settled_")) for k in FIELDS}
        if row["hits"] > row["accuracy_races"]:
            raise ValueError("invalid ticket denominator")
        if row["financial_races"] and any(row[k] is None for k in FIELDS if k.startswith("settled_")):
            raise ValueError("settled money unavailable")
        tickets[group] = row
    return {"scored_races": integer(summary["scored_races"]), "main_hit": head, "tickets": tickets}

def build(state, now):
    days = []
    end = now.date() - timedelta(days=1)
    start = end - timedelta(days=364)
    for day, ref in sorted(state["reports"].items()):
        date = bc.dated(day)
        if not start <= date <= end:
            continue
        report = bc.read_json(storage.unpack(ref))
        if report["race_date_jst"] != day or report["schema"] != bc.SCHEMA:
            raise ValueError("daily report identity mismatch")
        reporters = {}
        for author in ("ocha", "gemi"):
            summary = report["reporters"].get(author + "_M0")
            if summary is not None:
                reporters[author] = project(summary)
        days.append({"date": day, "reporters": reporters})
    return {"schema": "ochap.press.reporter-performance.v1",
            "generated_at_jst": now.isoformat(), "days": days}

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--state", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    args = p.parse_args()
    source = args.state.resolve()
    output = args.output.resolve()
    if output.is_relative_to(source.parent):
        raise ValueError("output must be outside the private state checkout")
    state = storage.decode(source.read_bytes(), root=source.parent)
    result = build(state, datetime.now(JST))
    output.parent.mkdir(parents=True, exist_ok=True)
    storage.atomic(output, (json.dumps(result, ensure_ascii=False, indent=2) + "\n").encode())

if __name__ == "__main__":
    main()
