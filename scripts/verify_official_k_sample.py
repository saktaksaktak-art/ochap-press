#!/usr/bin/env python3
"""One-shot isolated K archive inspection. No baseline generation or publication."""
from datetime import date, datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import urllib.request

DAY = date(2026, 12, 6)
URL = "https://www1.mbrace.or.jp/od2/K/202612/k261206.lzh"
EXPECTED_SIZE = 37273
EXPECTED_SHA = "58e1131433b002a3f330289d9a8b424c34134179c1d2ee1f56c857afc6f7ed1a"
PINS = {
    "scripts/read_official_lzh.py": "4638ed8a39ade35ab47df66428e544976099ea4f",
    "scripts/build_national_course_baseline.py": "a335ac1f65c5899a91ef107d556289b0551681b8",
}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError("Unexpected redirect; no second request")

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def main():
    output = Path(sys.argv[1])
    output.mkdir(parents=True, exist_ok=False)
    report = {"date": str(DAY), "source_url": URL, "expected_sha256": EXPECTED_SHA,
              "expected_bytes": EXPECTED_SIZE, "run_id": os.environ.get("GITHUB_RUN_ID"),
              "run_attempt": os.environ.get("GITHUB_RUN_ATTEMPT"),
              "commit": os.environ.get("GITHUB_SHA"), "independent_authentication": "HOLD",
              "permanent_storage": "not_performed", "baseline_generation": "not_performed"}
    try:
        require(os.environ.get("GITHUB_REF") == "refs/heads/no14-r04c-k-sample-20261208",
                "Unexpected branch")
        require(os.environ.get("GITHUB_RUN_ATTEMPT") == "1", "Repeat attempt forbidden")
        root = Path(__file__).resolve().parents[1]
        for path, expected in PINS.items():
            actual = subprocess.check_output(["git", "hash-object", str(root / path)], text=True).strip()
            require(actual == expected, "Parser blob mismatch: " + path)
        report["parser_blobs"] = PINS
        from read_official_lzh import unpack
        from build_national_course_baseline import parse_day
        report["libarchive"] = "loaded"
        t = time.monotonic()
        request = urllib.request.Request(URL, headers={"User-Agent": "OchaP-K-sample/1.0",
                                                       "Accept-Encoding": "identity"})
        with urllib.request.build_opener(NoRedirect()).open(request, timeout=30) as response:
            report.update(http_status=response.status, final_url=response.url,
                          content_type=response.headers.get("Content-Type"),
                          last_modified=response.headers.get("Last-Modified"))
            require(response.status == 200 and response.url == URL, "Unexpected HTTP response")
            raw = response.read(EXPECTED_SIZE + 1)
        report.update(fetched_at_utc=datetime.now(timezone.utc).isoformat(), bytes=len(raw),
                      sha256=sha256(raw).hexdigest(), fetch_seconds=round(time.monotonic()-t, 5))
        require(len(raw) == EXPECTED_SIZE and report["sha256"] == EXPECTED_SHA,
                "Original changed or incomplete: do not adopt")
        p = output / "2026-12-06.lzh"
        with p.open("xb") as f:
            f.write(raw)
        require(p.read_bytes() == raw, "Local readback mismatch")
        report["local_readback_sha256"] = sha256(p.read_bytes()).hexdigest()
        t = time.monotonic()
        member, decoded = unpack(raw)
        report.update(member=member, decoded_cp932_bytes=len(decoded.encode("cp932")),
                      start_end_ok=decoded.startswith("STARTK") and decoded.strip().endswith("FINALK"))
        require(member.upper() == "K261206.TXT" and report["start_end_ok"], "Archive identity mismatch")
        venues, missing, excluded = parse_day(raw, DAY)
        report.update(venue_count=len(venues), venue_codes=sorted(venues),
                      missing_venue_codes=missing, valid_race_count=sum(map(len, venues.values())),
                      valid_races_by_venue={str(v):len(races) for v,races in sorted(venues.items())},
                      excluded=dict(excluded), parse_seconds=round(time.monotonic()-t, 5))
        require(not missing and report["valid_race_count"] > 0, "Unresolved venue day or empty race list")
        report["result"] = "PASS"
    except Exception as exc:
        report.update(result="HOLD", error=type(exc).__name__ + ": " + str(exc))
    finally:
        payload = json.dumps(report, ensure_ascii=False, sort_keys=True, indent=2) + "\n"
        (output / "receipt.json").write_text(payload, encoding="utf-8")
        print(payload, flush=True)
    return 0 if report["result"] == "PASS" else 1

if __name__ == "__main__":
    sys.exit(main())
