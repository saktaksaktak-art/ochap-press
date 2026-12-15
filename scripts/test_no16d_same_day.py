"""No16-D: same-day predeadline supplement; real history and proof exclusion."""
from datetime import datetime
from pathlib import Path
import json, shutil, subprocess, tempfile
from build_missing_consensus import build, ROOT, OWNER, SAME_DAY, sha

day = "2026-12-15"
index = json.loads((ROOT/"data/issue-index.json").read_text())
issue = next(i for i in index["issues"] if i["date"] == day)
assert issue["edition_status"] == SAME_DAY
assert issue["races"] == 156
with tempfile.TemporaryDirectory() as td:
    root = Path(td)
    for name in ("data/issue-index.json", issue["path"], issue["gemi_json"]):
        dst = root/name; dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT/name, dst)
    path = root/"data/consensus"/(day+".json")
    path.parent.mkdir(parents=True, exist_ok=True)
    # Keep the real archive history in the checkout, not a synthetic timestamp.
    from build_missing_consensus import published_before
    def proof_reader(_, archive, current, deadlines):
        return published_before(ROOT, archive, current, deadlines)
    report = build(day, root, proof_reader)
    print("NO16D_SAME_DAY", json.dumps(report, ensure_ascii=False))
    doc = json.loads(path.read_text())
    assert doc["builder"] == OWNER and doc["reference_only"] is True and doc["formal_pair_verified"] is False
    assert doc["coverage"]["expected_races"] == 156 and len(doc["races"]) == 156
    assert doc["public_source_hashes"]["newspaper_archive_sha256"] == sha((ROOT/issue["path"]).read_bytes())
    assert report["ocha_publication_proven"] >= 116 and report["paired"] >= 116, report
    for row in doc["races"]:
        evidence = row["ocha_publication_evidence"]
        if "ocha" in row["reporters"]:
            assert evidence and datetime.fromisoformat(evidence["published_at"]) < datetime.fromisoformat(row["deadline"])
        else:
            assert not row["exacta"] and not row["trifecta"]
        if len(row["reporters"]) == 2 and not row["comparison_error"]:
            for kind, key in (("2","exacta"),("3","trifecta")):
                assert set(row[key]) == set(row["reporters"]["ocha"][kind]) & set(row["reporters"]["gemi"][kind])
    assert build(day, root, proof_reader)["status"] == "unchanged"
    # Omit one known eligible proof, keep all other timing and data unchanged.
    rid = next(r["race_id"] for r in doc["races"] if "ocha" in r["reporters"])
    def partial(_, archive, current, deadlines):
        proofs = proof_reader(_, archive, current, deadlines)
        proofs.pop(rid, None)
        return proofs
    report2 = build(day, root, partial)
    row = next(r for r in json.loads(path.read_text())["races"] if r["race_id"] == rid)
    assert "ocha" not in row["reporters"] and not row["exacta"] and not row["trifecta"]
    assert row["ocha_exclusion_reason"] == "missing_predeadline_publication_evidence"
    assert report2["ocha_publication_proven"] == report["ocha_publication_proven"] - 1
print("PASS No16-D same-day supplement, immutable actual source, per-race strict proof and idempotence")
