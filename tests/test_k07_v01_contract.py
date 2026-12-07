"""K07-V01 regression: fixed real public issue, mutations in memory only."""
import copy
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from gemi_v8_contract import check_v8, check_addition, version_main_count
from validate_gemi_press_issue import validate_gemi_issue
from build_and_verify_shared_m0_input import compute_canonical_payload_sha256

ROOT = Path(__file__).resolve().parents[1]

class V01(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.actual = json.loads((ROOT / "data/gemi/2026-12-07.json").read_bytes())
        cls.ids = list(cls.actual["races"])
        cls.one = copy.deepcopy(cls.actual)
        cls.one["races"] = {cls.ids[0]:cls.one["races"][cls.ids[0]]}

    def test_actual_132(self):
        self.assertEqual(check_v8(self.actual, self.ids),132)

    def test_v7_and_legacy_counts(self):
        self.assertEqual(version_main_count({"schema_version":"1.3-v7","instructions":{"version":"ochap.prediction.approved.v7"}}),4)
        self.assertEqual(version_main_count({"schema_version":"1.1"}),3)
        with self.assertRaises(ValueError):
            version_main_count({"schema_version":"1.1","instructions":{"version":"ochap.prediction.approved.v8"}})

    def test_partial(self):
        self.assertEqual(check_v8(self.one,self.ids),1)

    def test_add_and_preserve(self):
        self.assertEqual(check_addition(self.one,self.actual),131)
        self.assertEqual(check_addition(self.actual,self.actual),0)

    def test_reject_frozen_mutation(self):
        bad=copy.deepcopy(self.actual)
        bad["races"][self.ids[0]]["reason"]+=" changed"
        with self.assertRaises(ValueError): check_addition(self.one,bad)

    def test_reject_frozen_removal(self):
        bad=copy.deepcopy(self.actual)
        del bad["races"][self.ids[0]]
        with self.assertRaises(ValueError): check_addition(self.one,bad)

    def test_reject_input_version_change(self):
        bad=copy.deepcopy(self.actual)
        bad["shared_input"]["sha256"]="0"*64
        with self.assertRaises(ValueError): check_addition(self.one,bad)

    def test_reject_bad_records(self):
        mutations=[
            lambda r:r["bets"]["main"].pop(),
            lambda r:r["bets"]["main"].__setitem__(1,r["bets"]["main"][0]),
            lambda r:r["bets"]["reverse"].__setitem__(0,r["bets"]["main"][0]),
            lambda r:r["diagrams"]["slit_courses"].pop(),
            lambda r:r["diagrams"].__setitem__("pause_1m_turn_svg",False),
            lambda r:r["main_rank_reasons"][0].__setitem__("rank",2),
            lambda r:r.__setitem__("input_sha256","0"*64),
            lambda r:r.__setitem__("freeze_at","2026-12-06T05:00:00+09:00"),
            lambda r:r["marks"].__setitem__("second",r["marks"]["main"]),
        ]
        for i, mutate in enumerate(mutations):
            with self.subTest(case=i):
                bad=copy.deepcopy(self.one)
                mutate(bad["races"][self.ids[0]])
                with self.assertRaises(ValueError): check_v8(bad,self.ids)

    def test_reject_extra_race(self):
        bad=copy.deepcopy(self.one)
        bad["races"]["v99-r1"]=bad["races"][self.ids[0]]
        with self.assertRaises(ValueError): check_v8(bad,self.ids)

    def test_v8_byte_pin_hold_not_authorized(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp=Path(tmp)
            shared=tmp/"input.json"; issue=tmp/"gemi.json"
            shared.write_text(json.dumps({"date":self.actual["date"],"article_ids_order":self.ids}))
            sha=hashlib.sha256(shared.read_bytes()).hexdigest()
            doc=copy.deepcopy(self.one)
            doc["shared_input"]["sha256"]=sha
            doc["shared_input"]["gate0_full_sha256"]=sha
            for rec in doc["races"].values():
                rec["input_sha256"]=rec["gate0_shared_input_sha256"]=sha
            issue.write_text(json.dumps(doc,ensure_ascii=False))
            result=validate_gemi_issue(issue,shared)
            self.assertTrue(result["structure_passed"],result)
            self.assertFalse(result["passed"])
            self.assertFalse(result["publication_authorized"])
            self.assertEqual(result["status"],"UNVERIFIED_HOLD")
            shared.write_text(shared.read_text()+" ")
            result=validate_gemi_issue(issue,shared)
            self.assertFalse(result["structure_passed"])
            self.assertEqual(result["status"],"REJECTED")

    def test_legacy_positive_and_negative(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp=Path(tmp); shared=tmp/"input.json"; issue=tmp/"gemi.json"
            s={"date":"2026-11-01","snapshot_id":"legacy","article_ids_order":["v1-r1"]}
            s["sha256"]=compute_canonical_payload_sha256(s)
            shared.write_text(json.dumps(s))
            r=copy.deepcopy(self.one["races"][self.ids[0]])
            r["input_sha256"]=s["sha256"]; r["bets"]["main"]=r["bets"]["main"][:3]
            r["diagram_spec"]={"chatgpt_diagram_reused":False}
            d={"schema_version":"1.1","reporter":"gemi","date":s["date"],"shared_input":{"snapshot_id":"legacy","sha256":s["sha256"]},"races":{"v1-r1":r}}
            issue.write_text(json.dumps(d,ensure_ascii=False))
            result=validate_gemi_issue(issue,shared)
            self.assertTrue(result["passed"],result)
            d["races"]["v1-r1"]["bets"]["main"].append("6-5-4")
            issue.write_text(json.dumps(d,ensure_ascii=False))
            self.assertFalse(validate_gemi_issue(issue,shared)["passed"])

if __name__=="__main__":
    unittest.main()
