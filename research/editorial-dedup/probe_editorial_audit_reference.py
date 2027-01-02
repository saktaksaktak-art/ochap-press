#!/usr/bin/env python3
"""Offline proof of editorial sidecar deduplication; not wired to production.

The immutable Git archive retains the complete reader payload. A candidate
metadata-only sidecar binds that archive and reproduces the exact legacy audit
JSON, including its forecast pin. Never overwrite existing artifacts.
"""
import argparse
import base64
import gzip
import hashlib
import json
import re
from pathlib import Path

READER_SCHEMA = "ochap.editorial-fragments.v2"
REFERENCE_SCHEMA = "ochap.editorial-audit-reference.v1"
PAYLOAD = re.compile(rb'<script id="ochap-rich-payload"[^>]*>([A-Za-z0-9+/=\s]+)</script>')
HEX = re.compile(r"[0-9a-f]{64}\Z")
RACE_KEY = re.compile(r"v(?:[1-9]|1[0-9]|2[0-4])-r(?:[1-9]|1[0-2]):(?:program|course|st|notes)\Z")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def git_blob(raw):
    return hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()


def unique_object(pairs):
    obj = {}
    for key, value in pairs:
        require(key not in obj, "duplicate JSON key")
        obj[key] = value
    return obj


def decode_json(raw):
    return json.loads(raw, object_pairs_hook=unique_object)


def dump(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()


def unpack(raw):
    return gzip.decompress(base64.b64decode(re.sub(rb"\s+", b"", raw), validate=True))


def pack(raw):
    return base64.b64encode(gzip.compress(raw, mtime=0))


def reader_archive(archive):
    html = unpack(archive)
    matches = PAYLOAD.findall(html)
    require(len(matches) == 1, "exactly one embedded reader payload required")
    raw = unpack(matches[0])
    reader = decode_json(raw)
    require(set(reader) == {"schema", "date", "fragments"} and reader["schema"] == READER_SCHEMA,
            "not a clean v2 reader payload")
    require(isinstance(reader["date"], str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", reader["date"]),
            "invalid reader date")
    require(isinstance(reader["fragments"], dict) and reader["fragments"] and all(
        RACE_KEY.fullmatch(k) and isinstance(v, str) for k, v in reader["fragments"].items()
    ), "invalid reader fragments")
    return html, raw, reader


def rebuild(archive, reference):
    fields = {"schema", "date", "audit_metadata", "archive_blob_sha1", "archive_sha256",
              "html_sha256", "reader_json_sha256", "audit_json_sha256", "fragment_count"}
    require(set(reference) == fields and reference["schema"] == REFERENCE_SCHEMA,
            "invalid reference schema")
    for key in ("archive_sha256", "html_sha256", "reader_json_sha256", "audit_json_sha256"):
        require(isinstance(reference[key], str) and HEX.fullmatch(reference[key]), "invalid digest: " + key)
    require(sha(archive) == reference["archive_sha256"] and git_blob(archive) == reference["archive_blob_sha1"],
            "immutable archive mismatch")
    html, raw, reader = reader_archive(archive)
    require(sha(html) == reference["html_sha256"] and sha(raw) == reference["reader_json_sha256"],
            "reader payload mismatch")
    require(reader["date"] == reference["date"] and len(reader["fragments"]) == reference["fragment_count"],
            "date/fragment count mismatch")
    # Preserve the legacy renderer's JSON field and fragment insertion order.
    metadata = reference["audit_metadata"]
    require(isinstance(metadata, dict) and set(metadata) in (
        {"schema", "date", "forecast_sha256"},
        {"schema", "date", "forecast_sha256", "forecast_segments"}
    ) and metadata["schema"] == READER_SCHEMA and metadata["date"] == reader["date"]
        and isinstance(metadata["forecast_sha256"], str) and HEX.fullmatch(metadata["forecast_sha256"]),
        "invalid audit metadata")
    if "forecast_segments" in metadata:
        require(isinstance(metadata["forecast_segments"], list), "invalid forecast segments")
    audit = dump({**metadata, "fragments": reader["fragments"]})
    require(sha(audit) == reference["audit_json_sha256"], "legacy audit digest mismatch")
    return audit


def candidate(archive, legacy_sidecar):
    html, raw, reader = reader_archive(archive)
    original = unpack(legacy_sidecar)
    audit = decode_json(original)
    require(set(audit) in ({"schema", "date", "forecast_sha256", "fragments"},
                           {"schema", "date", "forecast_sha256", "forecast_segments", "fragments"})
            and audit["schema"] == READER_SCHEMA,
            "not a legacy v2 audit sidecar")
    require(audit["date"] == reader["date"] and audit["fragments"] == reader["fragments"],
            "reader/audit fragments diverge")
    reference = {"schema": REFERENCE_SCHEMA, "date": reader["date"],
                 "audit_metadata": {key: value for key, value in audit.items() if key != "fragments"},
                 "archive_blob_sha1": git_blob(archive), "archive_sha256": sha(archive),
                 "html_sha256": sha(html), "reader_json_sha256": sha(raw),
                 "audit_json_sha256": sha(original), "fragment_count": len(reader["fragments"])}
    require(rebuild(archive, reference) == original, "legacy audit bytes not exactly reproducible")
    return reference


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", required=True, type=Path)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--legacy-audit", type=Path)
    group.add_argument("--reference", type=Path)
    parser.add_argument("--output", type=Path, help="optional create-only candidate reference (or reconstructed audit)")
    args = parser.parse_args()
    archive = args.archive.read_bytes()
    if args.legacy_audit:
        old = args.legacy_audit.read_bytes()
        ref = candidate(archive, old)
        out = pack(dump(ref))
        report = {"status": "PROOF_ONLY", "date": ref["date"], "fragments": ref["fragment_count"],
                  "legacy_sidecar_bytes": len(old), "candidate_sidecar_bytes": len(out),
                  "saved_bytes": len(old)-len(out), "archive_unchanged": True,
                  "audit_sha256": ref["audit_json_sha256"], "archive_blob_sha1": ref["archive_blob_sha1"]}
    else:
        ref = decode_json(unpack(args.reference.read_bytes()))
        audit = rebuild(archive, ref)
        out = pack(audit)
        report = {"status": "VERIFIED", "audit_sha256": sha(audit), "audit_json_bytes": len(audit)}
    if args.output:
        with args.output.open("xb") as file:
            file.write(out)
    print(json.dumps(report, ensure_ascii=False))


if __name__ == "__main__":
    main()
