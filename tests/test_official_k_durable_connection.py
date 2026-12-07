import copy
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import official_k_durable_connection as d

class Memory:
    def __init__(self):
        self.rev=0
        self.raw=d.envelope(d.initial_state())
    def read(self):
        return self.rev,d.decode(self.raw)
    def cas(self,expected,state):
        if expected!=self.rev: raise ValueError("conflict")
        self.raw=d.envelope(state)
        self.rev+=1
        return self.rev

class Store:
    def __init__(self,role):
        self.principal=role
        self.folder=d.SEED_DRIVE["primary" if role=="a" else "standby"][0]
        self.objects={}
        self.fail=False
        self.creates=0
    def seed(self): return b"zip"
    def read(self,name): return self.objects.get(name)
    def create(self,name,raw):
        self.creates+=1
        if self.fail: raise OSError("interrupted")
        self.objects[name]=raw

class Tests(unittest.TestCase):
    def setUp(self):
        self.b=Memory()
        self.q=d.DurableQueue(self.b,"worker-a")
        self.q.acquire()
        self.day=d.PILOT[0]
        self.a,self.z=Store("a"),Store("z")
        with patch.object(d,"seed_from_zips",return_value=(b"seed",{})):
            self.q.pin_seed(self.a,self.z)
    def stage(self):
        self.q.intent(self.day)
        self.q.stage(self.day,200,d.BY_KEY[self.day].url,b"sample")
    def test_seed_never_fetched(self):
        with self.assertRaises(ValueError): self.q.intent(d.SEED)
    def test_other_day_rejected(self):
        with self.assertRaises(ValueError): self.q.intent("2026-06-10")
    def test_cross_worker_lock(self):
        with self.assertRaises(ValueError): d.DurableQueue(self.b,"b").acquire()
    def test_release_resume(self):
        self.stage()
        self.q.release()
        q=d.DurableQueue(self.b,"b")
        q.acquire()
        q.resume_storage(self.day,self.a,self.z,lambda *_:None)
        self.assertEqual(self.b.read()[1]["days"][self.day]["phase"],"preserved")
    def test_intent_before_fetch(self):
        def fetch(t):
            self.assertEqual(self.b.read()[1]["days"][self.day]["phase"],"intent")
            raise OSError("lost response")
        with self.assertRaises(OSError): d.acquire_one(self.q,self.day,fetch,approved=True)
        with self.assertRaises(ValueError): d.acquire_one(self.q,self.day,fetch,approved=True)
    def test_no_unapproved_fetch(self):
        with self.assertRaises(ValueError):
            d.acquire_one(self.q,self.day,lambda _:self.fail())
    def test_bad_response(self):
        self.q.intent(self.day)
        with self.assertRaises(ValueError): self.q.stage(self.day,200,"wrong",b"raw")
    def test_state_digest(self):
        raw=self.b.raw.replace(b"worker-a",b"worker-b")
        with self.assertRaises(ValueError): d.decode(raw)
    def test_staged_digest(self):
        self.stage()
        _,s=self.b.read()
        s["days"][self.day]["raw"]="YmFk"
        with self.assertRaises(ValueError): d.decode(d.envelope(s))
    def test_storage_resume_visible(self):
        self.stage()
        self.z.fail=True
        with self.assertRaises(OSError):
            self.q.resume_storage(self.day,self.a,self.z,lambda *_:None)
        self.assertEqual(self.b.read()[1]["days"][self.day]["phase"],"primary_saved")
        name=self.day+"_"+d.digest(b"sample")+".lzh"
        self.z.objects[name]=b"sample"
        self.q.resume_storage(self.day,self.a,self.z,lambda *_:None)
        self.assertEqual((self.a.creates,self.z.creates),(1,1))
    def test_ambiguous_create_never_repeats(self):
        self.stage()
        self.z.fail=True
        with self.assertRaises(OSError):
            self.q.resume_storage(self.day,self.a,self.z,lambda *_:None)
        with self.assertRaises(ValueError):
            self.q.resume_storage(self.day,self.a,self.z,lambda *_:None)
        self.assertEqual(self.z.creates,1)
    def test_principal_rejected(self):
        self.stage()
        self.z.principal=self.a.principal
        with self.assertRaises(ValueError):
            self.q.resume_storage(self.day,self.a,self.z,lambda *_:None)
    def test_same_token(self):
        env={"HIYORI_GOOGLE_CLIENT_ID":"a","HIYORI_GOOGLE_CLIENT_SECRET":"b",
             "HIYORI_GOOGLE_REFRESH_TOKEN":"c","GDRIVE_OAUTH_TOKEN_JSON":
             '{"client_id":"a","client_secret":"b","refresh_token":"c"}'}
        with self.assertRaises(ValueError):
            d.oauth_services(env,{"primary":"HIYORI","standby":"GDRIVE"},lambda _:self.fail())
    def test_explicit_mapping(self):
        with self.assertRaises(ValueError):
            d.oauth_services({},{"primary":"HIYORI","standby":"HIYORI"})
    def test_cas_stale(self):
        rev,state=self.b.read()
        self.q.release()
        with self.assertRaises(ValueError): self.b.cas(rev,state)
    def test_public_backend_rejected(self):
        with self.assertRaises(ValueError):
            d.GitCAS(lambda *_:{"full_name":d.REPO,"private":False})
    def test_git_ref_conflict_before_write(self):
        calls=[]
        def api(method,path,body=None):
            calls.append(method)
            if path=="/repos/"+d.REPO:
                return {"full_name":d.REPO,"private":True,"default_branch":"main"}
            return {"ref":"refs/"+d.REF,"object":{"sha":"a"*40}}
        g=d.GitCAS(api)
        with self.assertRaises(ValueError): g.cas("b"*40,d.initial_state())
        self.assertEqual(calls,["GET","GET"])
    def test_principal_rebinding_rejected(self):
        self.stage()
        self.z.principal="new"
        with self.assertRaises(ValueError):
            self.q.resume_storage(self.day,self.a,self.z,lambda *_:None)
    def test_unresolved_intent_blocks_other_day(self):
        self.q.intent(self.day)
        with self.assertRaises(ValueError): self.q.intent(d.PILOT[1])
    def test_durable_interval(self):
        self.stage()
        self.q.resume_storage(self.day,self.a,self.z,lambda *_:None)
        self.q.release()
        q=d.DurableQueue(self.b,"new-job")
        q.acquire()
        with self.assertRaises(ValueError): q.intent(d.PILOT[1])
    def test_preflight_reads_no_state_writes(self):
        before=self.b.rev
        self.q.release()
        before=self.b.rev
        with patch.object(d,"seed_from_zips",return_value=(b"seed",{})):
            report=d.read_only_preflight(self.b,{"primary":self.a,"standby":self.z},
                     lambda svc,*_:svc)
        self.assertTrue(report["dual_seed_readback"])
        self.assertFalse(report["write_verified"])
        self.assertEqual(self.b.rev,before)
    def test_s02_never_promoted(self):
        _,s=self.b.read()
        s["independent_authentication"]="PASS"
        with self.assertRaises(ValueError): d.decode(d.envelope(s))

if __name__=="__main__": unittest.main()
