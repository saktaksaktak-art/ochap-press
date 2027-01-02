#!/usr/bin/env python3
"""Export Gemi兄 public aggregate counts (bc-heatmap-gemi.json) from Gemi forecast JSONs and results JSONs.

Produces the exact same `ochap.public.bc_heatmap.v1` schema expected by `bc-heatmap-gemi.html`,
while keeping Gemi兄 reference stats strictly separate from OchaP's formal BC ledger (`bc-heatmap.json`).
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import re
from typing import Any, Dict, List, Optional, Tuple

NAMES = "桐生 戸田 江戸川 平和島 多摩川 浜名湖 蒲郡 常滑 津 三国 びわこ 住之江 尼崎 鳴門 丸亀 児島 宮島 徳山 下関 若松 芦屋 福岡 唐津 大村".split()
KEYS = ("n", "accuracy_n", "head_hits", "main_hits", "exacta_hits", "stake_yen", "return_yen")


def _parse_race_id(race_id: str) -> Optional[Tuple[int, int]]:
    m = re.fullmatch(r"v0*(\d+)-r0*(\d+)", str(race_id).strip(), re.I)
    if not m:
        return None
    v, r = int(m.group(1)), int(m.group(2))
    if 1 <= v <= 24 and 1 <= r <= 12:
        return v, r
    return None


def _load_results_map(results_path: Path) -> Dict[str, Dict[str, Any]]:
    data = json.loads(results_path.read_text(encoding="utf-8"))
    # Newspaper public-results is a list of independently confirmed race rows.
    if isinstance(data, dict) and isinstance(data.get("races"), list):
        rows = {}
        for res in data["races"]:
            if not isinstance(res, dict) or res.get("official_confirmed") is not True:
                continue
            parsed = _parse_race_id(f'v{res.get("venue_code")}-r{res.get("race_no")}')
            if parsed:
                rows[f"v{parsed[0]}-r{parsed[1]}"] = res
        return rows
    if isinstance(data, dict) and isinstance(data.get("results"), dict):
        return data["results"]
    if isinstance(data, dict):
        return data
    return {}


def _extract_combo(res: Dict[str, Any]) -> Optional[str]:
    combo = res.get("combo") or res.get("trifecta") or res.get("result") or res.get("order")
    if isinstance(combo, str) and re.fullmatch(r"[1-6]-[1-6]-[1-6]", combo.strip()):
        return combo.strip()
    if isinstance(combo, list) and len(combo) == 3 and all(str(x) in "123456" for x in combo):
        return "-".join(str(x) for x in combo)
    return None


def _extract_payout(res: Dict[str, Any]) -> int:
    for k in ("trifecta_payout_yen", "payout_yen", "payout", "trifecta_payout", "dividend"):
        v = res.get(k)
        if isinstance(v, (int, float)) and v >= 0:
            return int(v)
    return 0


def _is_excluded(res: Dict[str, Any]) -> bool:
    if res.get("official_accuracy_excluded") is True:
        return True
    method = str(res.get("method") or res.get("winning_method") or "")
    return "恵まれ" in method or "不成立" in method or "中止" in method


def export_gemi_heatmap(gemi_dir: Path, results_dir: Path, revision: int = 1) -> Dict[str, Any]:
    venues = [
        {"name": name, "venue_code": i + 1, "races": [{"race": j + 1, **dict.fromkeys(KEYS, 0)} for j in range(12)]}
        for i, name in enumerate(NAMES)
    ]
    dates: List[str] = []

    for gemi_file in sorted(gemi_dir.glob("20??-??-??.json")):
        date_str = gemi_file.stem
        results_file = results_dir / f"{date_str}.json"
        if not results_file.is_file():
            continue
        gemi_doc = json.loads(gemi_file.read_text(encoding="utf-8"))
        if gemi_doc.get("reporter") != "gemi" or not isinstance(gemi_doc.get("races"), dict):
            continue
        results_map = _load_results_map(results_file)
        day_counted = False

        for race_id, rec in gemi_doc["races"].items():
            if not isinstance(rec, dict) or rec.get("status") != "published":
                continue
            parsed = _parse_race_id(race_id)
            if not parsed:
                continue
            res = results_map.get(race_id)
            if not res:
                norm_id = f"v{parsed[0]}-r{parsed[1]}"
                res = results_map.get(norm_id)
            if not isinstance(res, dict):
                continue

            combo = _extract_combo(res)
            if not combo:
                continue

            bets_main = [str(t).strip() for t in (rec.get("bets", {}).get("main") or []) if isinstance(t, str)]
            if not bets_main:
                continue

            venue_code, race_num = parsed
            cell = venues[venue_code - 1]["races"][race_num - 1]
            cell["n"] += 1
            day_counted = True

            stake = len(bets_main) * 100
            cell["stake_yen"] += stake

            excluded = _is_excluded(res)
            head_mark = str(rec.get("marks", {}).get("main") or "")
            exacta_res = "-".join(combo.split("-")[:2])
            exacta_picks = {"-".join(t.split("-")[:2]) for t in bets_main if "-" in t}

            main_hit = combo in bets_main
            if not excluded:
                cell["accuracy_n"] += 1
                if head_mark and combo.startswith(head_mark + "-"):
                    cell["head_hits"] += 1
                if main_hit:
                    cell["main_hits"] += 1
                if exacta_res in exacta_picks:
                    cell["exacta_hits"] += 1

            # One 100-yen refund per purchased ticket containing a refunded boat.
            if isinstance(res.get("refund_boats"), list):
                refund_boats = {str(b) for b in res["refund_boats"]}
                refund = 100 * sum(bool(refund_boats.intersection(t.split("-"))) for t in bets_main)
            else:
                refund = int(res.get("refund_yen") or 0)
            payout = _extract_payout(res) if main_hit else 0
            cell["return_yen"] += payout + refund

        if day_counted:
            dates.append(date_str)

    totals = {k: sum(c[k] for v in venues for c in v["races"]) for k in KEYS}
    now_iso = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    period_start = min(dates) if dates else "2026-11-08"
    period_end = max(dates) if dates else period_start

    return {
        "schema": "ochap.public.bc_heatmap.v1",
        "source_revision": revision,
        "period_start": period_start,
        "period_end": period_end,
        "scope": "gemi_independent_reference",
        "totals": totals,
        "venues": venues,
        "updated_at": now_iso,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Export Gemi兄 public heatmap JSON.")
    parser.add_argument("--gemi-dir", type=Path, default=Path("data/gemi"))
    parser.add_argument("--results-dir", type=Path, default=Path("data/public-results"))
    parser.add_argument("--output", type=Path, default=Path("data/bc-heatmap-gemi.json"))
    parser.add_argument("--revision", type=int, default=1)
    args = parser.parse_args()

    result = export_gemi_heatmap(args.gemi_dir, args.results_dir, revision=args.revision)
    if not result["totals"]["n"]:
        parser.error("No matched results; refusing to replace heatmap")
    if args.output.exists():
        previous = json.loads(args.output.read_text(encoding="utf-8"))
        if previous.get("scope") != result["scope"]:
            parser.error("Refusing to replace a different heatmap scope")
        # Preserve revision/date and avoid a needless commit when data is unchanged.
        ignored = {"source_revision", "updated_at"}
        if {k: v for k, v in previous.items() if k not in ignored} == {
            k: v for k, v in result.items() if k not in ignored
        }:
            print("Gemi heatmap unchanged")
            return 0
        result["source_revision"] = int(previous["source_revision"]) + 1
    args.output.parent.mkdir(parents=True, exist_ok=True)
    tmp = args.output.with_suffix(args.output.suffix + ".tmp")
    tmp.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    tmp.replace(args.output)
    print(json.dumps({"output": str(args.output), "period": [result["period_start"], result["period_end"]], "totals": result["totals"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
