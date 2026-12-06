#!/usr/bin/env python3
"""Offline, opt-in publication candidate from independently pinned saved K archives.

No network, no production writes, no prediction inputs, no BC. The manifest SHA
must come from an independently verified source receipt; a local self-hash is
not evidence of official origin. Missing archives never produce a baseline.
"""
import argparse
from datetime import date, timedelta
from hashlib import sha256
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory

from build_national_course_baseline import build, days, first_day, grades

SCHEMA = "ochap.saved-official-course-baseline-input.v1"


def digest(raw):
    return sha256(raw).hexdigest()


def unique_pairs(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            raise ValueError("Duplicate manifest key")
        out[key] = value
    return out


def require(condition, message):
    if not condition:
        raise ValueError(message)


def stage(root, entry, filename, destination):
    require(isinstance(entry, dict) and entry.get("filename") == filename,
            "Unexpected saved source filename: " + filename)
    require(re.fullmatch(r"[a-f0-9]{64}", str(entry.get("sha256", ""))),
            "Missing source SHA: " + filename)
    require(entry.get("source") == "official_results" if filename.endswith(".lzh")
            else entry.get("source") == "official_grade_schedule", "Wrong source classification")
    path = root / filename
    require(path.is_file() and not path.is_symlink(), "Saved source unavailable: " + filename)
    raw = path.read_bytes()
    require(digest(raw) == entry["sha256"], "Saved source SHA mismatch: " + filename)
    (destination / filename).write_bytes(raw)
    return raw


def candidate(root, manifest_raw, expected_manifest_sha, issue):
    require(digest(manifest_raw) == expected_manifest_sha, "Independent manifest SHA mismatch")
    doc = json.loads(manifest_raw, object_pairs_hook=unique_pairs)
    require(doc.get("schema") == SCHEMA and doc.get("as_of_date") == str(issue)
            and doc.get("scope") == "national" and doc.get("venue_count") == 24,
            "Manifest date/scope mismatch")
    start, end = first_day(issue), issue - timedelta(days=1)
    required = {str(d) for d in days(start, end)}
    require(doc.get("period_start") == str(start) and doc.get("period_end") == str(end),
            "Manifest period mismatch")
    require(isinstance(doc.get("archives"), dict) and set(doc["archives"]) == required,
            "Incomplete or extra saved archive days")
    years = set(range(start.year, issue.year+1))
    require(isinstance(doc.get("schedules"), dict)
            and set(doc["schedules"]) == {f"{year}-{grade}" for year in years for grade in ("sg","g1")},
            "Incomplete saved grade schedule years")
    with TemporaryDirectory() as directory:
        dest = Path(directory)
        for day in sorted(required):
            stage(root, doc["archives"][day], day+".lzh", dest)
        schedule_sources = []
        for year in sorted(years):
            for grade in ("sg","g1"):
                key = f"{year}-{grade}"
                raw = stage(root, doc["schedules"][key], key+".html", dest)
                parsed = grades([(year, raw.decode("utf-8"))])
                require(any(v == grade.upper() for v in parsed.values()), "Empty or wrong grade schedule: "+key)
                require(all(v == grade.upper() for v in parsed.values()), "Mixed grade schedule: "+key)
                schedule_sources.append((year,raw.decode("utf-8")))
        data = build(dest, grades(schedule_sources), issue)
    require(data["as_of_date"] == str(issue), "Builder returned wrong date")
    for scope in ("all","sg_g1"):
        g=data["groups"][scope]["6"]
        require(g["status"] == "verified" and g["source"] == "official_results"
                and g["scope"] == "national" and g["race_class"] == scope
                and g["period_months"] == 6 and g["period_start"] == str(start)
                and g["period_end"] == str(end) and g["venue_count"] == 24,
                "Builder returned wrong population or period")
        require([r["course"] for r in g["courses"]] == list(range(1,7))
                and all(type(r["sample_count"]) is int and r["sample_count"] > 0 for r in g["courses"]),
                "Invalid denominators")
    data["evidence"]["saved_source_manifest_sha256"] = expected_manifest_sha
    data["evidence"]["saved_archive_day_count"] = len(required)
    data["evidence"]["saved_grade_schedule_sha256"] = {k:v["sha256"] for k,v in doc["schedules"].items()}
    return data


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("saved_directory", type=Path)
    p.add_argument("manifest", type=Path)
    p.add_argument("expected_manifest_sha256")
    p.add_argument("issue", type=date.fromisoformat)
    p.add_argument("output_directory", type=Path)
    a=p.parse_args()
    # No overwrite; operator must separately approve any publication.
    output = a.output_directory / (str(a.issue)+".json")
    if output.exists():
        p.error("Refuse to replace existing baseline")
    data = candidate(a.saved_directory, a.manifest.read_bytes(), a.expected_manifest_sha256, a.issue)
    raw = (json.dumps(data,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n").encode()
    with output.open("xb") as f:
        f.write(raw)
    if output.read_bytes() != raw:
        raise ValueError("Candidate readback mismatch")
    print(json.dumps({"status":"offline_candidate_verified","date":str(a.issue),
                      "sha256":digest(raw),"path":str(output),"publication":"not_performed"}))


if __name__=="__main__":
    main()
