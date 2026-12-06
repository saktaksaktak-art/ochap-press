"""K05 offline manifest gate; fake archives exercise admission, not official parsing."""
from datetime import date,timedelta
from pathlib import Path
import json,sys,tempfile,unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import prepare_saved_national_course_baseline as prep

ISSUE=date(2026,12,6)
START=prep.first_day(ISSUE);END=ISSUE-timedelta(days=1)

class SavedBaselineTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        self.doc={"schema":prep.SCHEMA,"as_of_date":str(ISSUE),"scope":"national","venue_count":24,
                  "period_start":str(START),"period_end":str(END),"archives":{},"schedules":{}}
        for d in prep.days(START,END):
            f=str(d)+".lzh";raw=("fixture:"+f).encode()
            (self.root/f).write_bytes(raw)
            self.doc["archives"][str(d)]={"filename":f,"source":"official_results","sha256":prep.digest(raw)}
        for g,cl in (("sg","SGa"),("g1","G1b")):
            key=f"2026-{g}";f=key+".html"
            raw=(f'<tr><td class="is-p10-0 is-{cl}"></td><td class="td_date">07/01-07/02</td><img src="text_place1_01.png"></tr>' if g=="sg" else
                 f'<tr><td class="is-p10-0 is-{cl}"></td><td class="td_date">07/03-07/04</td><img src="text_place1_01.png"></tr>').encode()
            (self.root/f).write_bytes(raw)
            self.doc["schedules"][key]={"filename":f,"source":"official_grade_schedule","sha256":prep.digest(raw)}
    def call(self,expected=None):
        raw=json.dumps(self.doc).encode()
        return prep.candidate(self.root,raw,expected or prep.digest(raw),ISSUE)
    def fake_build(self,root,schedule,issue):
        self.assertEqual(len(list(root.glob("*.lzh"))),len(self.doc["archives"]))
        self.assertEqual(set(schedule.values()),{"SG","G1"})
        return {"as_of_date":str(issue),"groups":{scope:{"6":{"status":"verified","source":"official_results",
            "scope":"national","race_class":scope,"period_months":6,"period_start":str(START),"period_end":str(END),
            "venue_count":24,"courses":[{"course":i,"sample_count":i} for i in range(1,7)]}} for scope in ("all","sg_g1")},
            "evidence":{}}
    def test_complete_pinned_inventory(self):
        with patch.object(prep,"build",side_effect=self.fake_build):
            out=self.call()
        self.assertEqual(out["evidence"]["saved_archive_day_count"],len(self.doc["archives"]))
        self.assertEqual(len(out["evidence"]["saved_source_manifest_sha256"]),64)
    def test_independent_manifest_pin(self):
        with self.assertRaisesRegex(ValueError,"manifest SHA"):self.call("0"*64)
    def test_missing_day(self):
        self.doc["archives"].pop(str(START))
        with self.assertRaisesRegex(ValueError,"archive days"):self.call()
    def test_source_corruption(self):
        (self.root/(str(START)+".lzh")).write_bytes(b"wrong")
        with self.assertRaisesRegex(ValueError,"source SHA"):self.call()
    def test_missing_saved_bytes(self):
        (self.root/(str(START)+".lzh")).unlink()
        with self.assertRaisesRegex(ValueError,"unavailable"):self.call()
    def test_wrong_population(self):
        self.doc["scope"]="today_roster"
        with self.assertRaisesRegex(ValueError,"scope"):self.call()
    def test_wrong_window(self):
        self.doc["period_end"]=str(ISSUE)
        with self.assertRaisesRegex(ValueError,"period"):self.call()
    def test_missing_grade_schedule(self):
        self.doc["schedules"].pop("2026-sg")
        with self.assertRaisesRegex(ValueError,"schedule years"):self.call()
    def test_unverified_archive_source(self):
        self.doc["archives"][str(START)]["source"]="player_registry"
        with self.assertRaisesRegex(ValueError,"source classification"):self.call()
    def test_builder_error_never_accepted(self):
        with patch.object(prep,"build",side_effect=ValueError("Unresolved venue days")):
            with self.assertRaisesRegex(ValueError,"Unresolved venue"):self.call()
if __name__=="__main__":unittest.main()
