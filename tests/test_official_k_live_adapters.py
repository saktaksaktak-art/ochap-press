from pathlib import Path
import io
import sys
import tempfile
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import official_k_live_adapters as m

class Clock:
    def __init__(self): self.t=100.0
    def now(self): return self.t
    def sleep(self,n): self.t+=n

class Response:
    status=200
    headers={}
    def __init__(self,url,raw=b"sample"): self.url,self.raw=url,raw
    def geturl(self): return self.url
    def read(self,n): return self.raw[:n]
    def __enter__(self): return self
    def __exit__(self,*args): pass

class Opener:
    def __init__(self): self.calls=[];self.redirect=False;self.fail=False
    def open(self,req,timeout):
        self.calls.append(req.full_url)
        if self.fail: raise OSError("mock failure")
        return Response("https://invalid.example/" if self.redirect else req.full_url)

class Req:
    def __init__(self,value): self.value=value
    def execute(self,num_retries): 
        assert num_retries==0
        return self.value

class Drive:
    def __init__(self,role):
        self.role=role;self.folder,self.seed=m.SEED_DRIVE[role]
        self.rows={};self.writes=0;self.principal=role;self.corrupt=False
    def about(self): return self
    def files(self): return self
    def get(self,**kw):
        if "fileId" not in kw: return Req({"user":{"permissionId":self.principal}})
        id=kw["fileId"]
        if id==self.folder:
            return Req({"mimeType":"application/vnd.google-apps.folder","ownedByMe":True,
                        "shared":False,"trashed":False,"capabilities":{"canAddChildren":True}})
        name,raw=self.rows[id]
        return Req({"id":id,"name":name,"parents":[self.folder],"ownedByMe":True,
                    "shared":False,"trashed":False,"size":str(len(raw)),"sha256Checksum":m.digest(raw)})
    def get_media(self,**kw):
        return Req(b"corrupt" if self.corrupt else self.rows[kw["fileId"]][1])
    def list(self,**kw):
        return Req({"files":[{"id":id} for id,(n,r) in self.rows.items() if "name='"+n+"'" in kw["q"]]})
    def create(self,**kw):
        self.writes+=1;id="file"+str(self.writes)
        self.rows[id]=(kw["body"]["name"],kw["media_body"].read())
        return Req({"id":id})

class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name);self.clock=Clock();self.op=Opener()
        self.a=m.BY_KEY["2026-06-07"];self.b=m.BY_KEY["2026-06-08"]
        self.raw=b"mock";self.name=self.a.key+"_"+m.digest(self.raw)+".lzh"
    def transport(self):
        return m.OfficialHTTPS(self.root,opener=self.op,clock=self.clock.now,sleep=self.clock.sleep)
    def store(self,role="primary"):
        d=Drive(role)
        return d,m.DriveStore(d,role,self.root,media_factory=lambda f,**k:f)
    def test_approval_gate(self):
        with self.assertRaises(ValueError): m.isolated_pilot(self.root,primary_service=None,standby_service=None,batch=1)
    def test_lock(self):
        with m.exclusive(self.root):
            with self.assertRaises(ValueError):
                with m.exclusive(self.root): pass
    def test_cross_run_interval(self):
        self.transport()(self.a)
        self.transport()(self.b)
        self.assertEqual(self.clock.t,103)
        self.assertEqual(len(self.op.calls),2)
    def test_fetch_intent_no_repeat(self):
        self.transport()(self.a)
        with self.assertRaises(ValueError): self.transport()(self.a)
        self.assertEqual(len(self.op.calls),1)
    def test_failure_no_repeat(self):
        self.op.fail=True
        with self.assertRaises(OSError): self.transport()(self.a)
        with self.assertRaises(ValueError): self.transport()(self.a)
        self.assertEqual(len(self.op.calls),1)
    def test_redirect(self):
        self.op.redirect=True
        with self.assertRaises(ValueError): self.transport()(self.a)
    def test_seed_no_fetch(self):
        with self.assertRaises(ValueError): self.transport()(m.BY_KEY[m.SEED])
        self.assertEqual(self.op.calls,[])
    def test_clock_reversal(self):
        self.transport()(self.a)
        self.clock.t=99
        with self.assertRaises(ValueError): self.transport()(self.b)
    def test_create_readback(self):
        d,s=self.store()
        s.create(self.name,self.raw)
        self.assertEqual(s.read(self.name),self.raw)
        self.assertEqual(d.writes,1)
    def test_existing_no_overwrite(self):
        d,s=self.store()
        s.create(self.name,self.raw)
        with self.assertRaises(ValueError): s.create(self.name,self.raw)
        self.assertEqual(d.writes,1)
    def test_remote_corruption(self):
        d,s=self.store()
        s.create(self.name,self.raw)
        d.corrupt=True
        with self.assertRaises(ValueError): s.read(self.name)
    def test_ambiguous(self):
        d,s=self.store()
        d.rows={"x":(self.name,self.raw),"y":(self.name,self.raw)}
        with self.assertRaises(ValueError): s.read(self.name)
    def test_wrong_address(self):
        d,s=self.store()
        with self.assertRaises(ValueError): s.create(self.name,b"wrong")
        self.assertEqual(d.writes,0)
    def test_same_principal(self):
        a,b=Drive("primary"),Drive("standby")
        b.principal=a.principal
        with self.assertRaises(ValueError):
            m.isolated_pilot(self.root,primary_service=a,standby_service=b,batch=1,approved=True)
        self.assertEqual(a.writes+b.writes,0)
    def test_no_folder_access(self):
        d=Drive("primary")
        d.folder="wrong"
        with self.assertRaises(Exception): m.DriveStore(d,"primary",self.root)
    def test_batch_limit(self):
        with self.assertRaises(ValueError):
            m.isolated_pilot(self.root,primary_service=None,standby_service=None,batch=4,approved=True)

if __name__=="__main__": unittest.main()
