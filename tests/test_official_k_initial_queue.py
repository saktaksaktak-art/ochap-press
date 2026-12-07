import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import official_k_initial_queue as m

class Store:
    def __init__(self):
        self.data={}
        self.fail=False
        self.writes=0
    def read(self,key):
        return self.data.get(key)
    def create(self,key,raw):
        if self.fail: raise OSError("storage unavailable")
        if key in self.data: raise AssertionError("overwrite")
        self.data[key]=raw
        self.writes+=1

class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.q=m.Queue(self.tmp.name)
        self.a,self.b=Store(),Store()
        self.calls=[]
        self.sleeps=[]
        raw=b"fixture seed"
        buf=io.BytesIO()
        with zipfile.ZipFile(buf,"w") as z:
            z.writestr(m.SEED+".lzh",raw)
            z.writestr("receipt.json",json.dumps({"date":m.SEED,"sha256":m.digest(raw),
                        "bytes":len(raw),"result":"PASS"}))
        self.seed=buf.getvalue()
        self.pins={"zip_pin":m.digest(self.seed),"raw_pin":m.digest(raw)}
        self.q.seed(self.seed,self.seed,**self.pins)
    def fetch(self,t):
        self.calls.append(t.key)
        return 200,t.url,("fixture "+t.key).encode()
    def valid(self,t,raw):
        if not raw: raise ValueError("empty")
    def runq(self,**kw):
        return m.run_pilot(self.q,fetch=kw.pop("fetch",self.fetch),primary=self.a,
                          standby=self.b,validate=self.valid,sleep=self.sleeps.append,**kw)
    def test_target_set(self):
        self.assertEqual(len(m.targets()),185)
        self.assertEqual(sum(t.source=="official_results" for t in m.targets()),183)
        self.assertEqual(len(self.q.pending()),184)
        self.assertNotIn(m.SEED,[t.key for t in self.q.pending()])
    def test_seed_idempotent(self):
        self.q.seed(self.seed,self.seed,**self.pins)
        self.assertEqual(len(self.q.events(m.SEED)),2)
    def test_seed_mismatch(self):
        with self.assertRaises(ValueError): self.q.seed(self.seed,b"wrong",**self.pins)
    def test_three_and_interval(self):
        r=self.runq()
        self.assertEqual(r["fetches"],3)
        self.assertEqual(self.sleeps,[3,3])
        self.assertEqual(self.a.data,self.b.data)
        self.assertEqual(r["remaining"],181)
    def test_resume(self):
        self.runq(batch=1)
        self.runq(batch=1)
        self.assertEqual(self.calls,["2026-06-07","2026-06-08"])
    def test_storage_retry_no_fetch(self):
        self.b.fail=True
        self.runq(batch=1)
        self.b.fail=False
        self.runq(batch=1)
        self.assertEqual(len(self.calls),1)
        self.assertEqual(self.a.writes,1)
        self.assertEqual(self.b.writes,1)
    def test_http_hold_not_retried(self):
        self.runq(batch=1,fetch=lambda t:(404,t.url,b"x"))
        self.assertEqual(self.q.events("2026-06-07")[-1]["state"],"fetch_hold")
        self.runq(batch=1)
        self.assertEqual(self.calls,["2026-06-08"])
        self.assertEqual(self.q.events("2026-06-07")[-1]["state"],"fetch_hold")
    def test_redirect_rejected(self):
        self.runq(batch=1,fetch=lambda t:(200,"https://example.com/",b"x"))
        self.assertEqual(self.a.writes,0)
    def test_invalid_payload(self):
        self.runq(batch=1,fetch=lambda t:(200,t.url,b""))
        self.assertEqual(self.b.writes,0)
    def test_missing_seed(self):
        q=m.Queue(Path(self.tmp.name)/"unseeded")
        with self.assertRaises(ValueError):
            m.run_pilot(q,fetch=self.fetch,primary=self.a,standby=self.b,validate=self.valid)
    def test_staged_corruption(self):
        self.b.fail=True
        self.runq(batch=1)
        h=self.q.events("2026-06-07")[-2]["sha256"]
        (self.q.root/"objects"/h).write_bytes(b"corrupt")
        self.b.fail=False
        self.runq(batch=1)
        self.assertEqual(self.b.writes,0)
        self.assertEqual(len(self.calls),1)
    def test_remote_conflict(self):
        t=m.BY_KEY["2026-06-07"]
        name=t.key+"_"+m.digest(("fixture "+t.key).encode())+".lzh"
        self.a.data[name]=b"conflict"
        self.runq(batch=1)
        self.assertEqual(self.a.data[name],b"conflict")
        self.assertEqual(self.b.writes,0)
    def test_correction_preserved(self):
        self.runq(batch=1)
        key="2026-06-07"
        old=self.q.events(key)[-1]["sha256"]
        self.assertEqual(m.correction_candidate(self.q,key,b"new",self.valid),"HOLD")
        self.assertEqual(self.q.events(key)[-1]["sha256"],old)
    def test_no_trust_claim(self):
        self.runq(batch=1)
        d=self.q.candidate_inventory()
        self.assertEqual(d["independent_authentication"],"HOLD")
        self.assertNotIn("schema",d)
    def test_limits(self):
        with self.assertRaises(ValueError): self.runq(batch=4)
        with self.assertRaises(ValueError): self.runq(interval=0)
    def test_same_adapter_rejected(self):
        with self.assertRaises(ValueError):
            m.run_pilot(self.q,fetch=self.fetch,primary=self.a,standby=self.a,validate=self.valid)
    def test_schedule_targets(self):
        for g in ("sg","g1"):
            t=m.BY_KEY["2026-"+g]
            self.assertEqual(t.source,"official_grade_schedule")
            self.assertTrue(t.filename.endswith(".html"))

if __name__=="__main__":
    unittest.main()
