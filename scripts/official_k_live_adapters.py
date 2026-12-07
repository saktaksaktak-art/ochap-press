"""Isolated transport adapters for initial K acquisition.

No executable entrypoint, credential discovery, or live invocation. The next
approved caller must supply two already-authenticated Drive services and a
persistent single-worker filesystem. No independent trust anchor is issued.
"""
from contextlib import contextmanager
from datetime import datetime, timezone
import fcntl
import io
import json
import math
import os
from pathlib import Path
import re
import ssl
import time
import urllib.request
from official_k_initial_queue import (BY_KEY, SEED_DRIVE, SEED, MAX_BYTES,
    MIN_INTERVAL, Queue, atomic_new, digest, require, run_pilot, validate_saved)

SAFE_NAME = re.compile(r"(?:2026-\d{2}-\d{2}|2026-(?:sg|g1))_[a-f0-9]{64}\.(?:lzh|html)")
MAX_DOWNLOAD = 4_100_000

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError("redirect rejected")


def utc(t):
    return datetime.fromtimestamp(t, timezone.utc).isoformat()


@contextmanager
def exclusive(root):
    root=Path(root)
    require(root.is_dir() and not root.is_symlink(), "persistent root required")
    fd=os.open(root/".worker.lock",os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
    try:
        try: fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError: raise ValueError("worker already active") from None
        yield
    finally:
        os.close(fd)


def record(path, doc):
    atomic_new(path,(json.dumps(doc,sort_keys=True,separators=(",",":"))+"\n").encode())
    fd=os.open(path.parent,os.O_RDONLY|os.O_DIRECTORY)
    try: os.fsync(fd)
    finally: os.close(fd)


class OfficialHTTPS:
    def __init__(self, root, *, opener=None, clock=time.time, sleep=time.sleep,
                 interval=MIN_INTERVAL):
        require(math.isfinite(interval) and interval>=MIN_INTERVAL,"interval below limit")
        self.root=Path(root)/"transport"
        self.root.mkdir(exist_ok=True)
        self.opener=opener or urllib.request.build_opener(
            NoRedirect(),urllib.request.HTTPSHandler(context=ssl.create_default_context()))
        self.clock,self.sleep,self.interval=clock,sleep,interval

    def __call__(self,target):
        require(BY_KEY.get(target.key)==target and target.key!=SEED,"target not approved")
        p=self.root/(target.key+".intent.json")
        require(not p.exists(),"prior fetch intent requires review")
        last=[]
        for f in self.root.glob("*.intent.json"):
            t=json.loads(f.read_bytes())["started_epoch"]
            require(isinstance(t,(int,float)) and math.isfinite(t),"invalid prior clock")
            last.append(t)
        for f in self.root.glob("*.response.json"):
            t=json.loads(f.read_bytes())["finished_epoch"]
            require(isinstance(t,(int,float)) and math.isfinite(t),"invalid prior clock")
            last.append(t)
        now=self.clock()
        require(not last or now>=max(last),"clock moved backwards")
        if last and now-max(last)<self.interval:
            self.sleep(self.interval-(now-max(last)))
        now=self.clock()
        require(not last or now-max(last)>=self.interval-0.000001,"interval not satisfied")
        record(p,{"target":target.key,"url":target.url,"started_epoch":now,
                  "started_at_utc":utc(now)})
        result={"target":target.key,"source_url":target.url,"status":"HOLD"}
        try:
            req=urllib.request.Request(target.url,headers={"User-Agent":"OchaP-official-K/1.0",
                                                             "Accept-Encoding":"identity"})
            with self.opener.open(req,timeout=30) as res:
                status,final=res.status,res.geturl()
                result.update(http_status=status,final_url=final,
                              last_modified=res.headers.get("Last-Modified"))
                require(status==200 and final==target.url,"unexpected response")
                raw=res.read(MAX_BYTES+1)
            require(0<len(raw)<=MAX_BYTES,"response size invalid")
            result.update(status="received_unverified",bytes=len(raw),sha256=digest(raw))
            return status,final,raw
        finally:
            t=self.clock()
            result.update(finished_epoch=t,finished_at_utc=utc(t))
            record(self.root/(target.key+".response.json"),result)


class DriveStore:
    """Private, fixed-folder, create-only adapter using existing authenticated service."""
    def __init__(self,service,role,receipt_root,*,media_factory=None):
        require(role in SEED_DRIVE,"invalid role")
        self.service,self.role=service,role
        self.folder,self.seed_id=SEED_DRIVE[role]
        self.receipt_root=Path(receipt_root)
        self.media_factory=media_factory
        u=service.about().get(fields="user(permissionId)").execute(num_retries=0)
        self.principal=u.get("user",{}).get("permissionId")
        require(isinstance(self.principal,str) and self.principal,"principal not established")
        m=self.metadata(self.folder)
        require(m.get("mimeType")=="application/vnd.google-apps.folder"
                and m.get("trashed") is False and m.get("ownedByMe") is True
                and m.get("shared") is False and m.get("capabilities",{}).get("canAddChildren") is True,
                "dedicated private folder unavailable")

    def metadata(self,id):
        return self.service.files().get(fileId=id,fields="id,name,mimeType,parents,size,sha256Checksum,trashed,ownedByMe,shared,capabilities(canAddChildren),createdTime,modifiedTime",supportsAllDrives=True).execute(num_retries=0)

    def raw(self,id,name):
        before=self.metadata(id)
        require(before.get("name")==name and before.get("parents")==[self.folder]
                and before.get("ownedByMe") is True and before.get("shared") is False
                and before.get("trashed") is False,"file identity mismatch")
        size=int(before["size"])
        require(0<size<=MAX_DOWNLOAD and re.fullmatch(r"[0-9a-f]{64}",before.get("sha256Checksum","")),
                "missing size or provider digest")
        raw=self.service.files().get_media(fileId=id,supportsAllDrives=True).execute(num_retries=0)
        after=self.metadata(id)
        require(before==after and isinstance(raw,bytes) and len(raw)==size
                and digest(raw)==before["sha256Checksum"],"remote readback mismatch")
        record(self.receipt_root/self.role/(id+"_"+digest(raw)+".json"),
               {"file_id":id,"folder_id":self.folder,"sha256":digest(raw),"bytes":size,
                "created_at":before.get("createdTime"),"modified_at":before.get("modifiedTime"),
                "independent_authentication":"HOLD"})
        return raw

    def seed(self):
        return self.raw(self.seed_id,"2026-12-06_K_sample_b0c8a820a8017fff.zip")

    def find(self,name):
        require(SAFE_NAME.fullmatch(name),"unsafe filename")
        r=self.service.files().list(q=f"'{self.folder}' in parents and trashed=false and name='{name}'",
             fields="nextPageToken,files(id)",pageSize=100,supportsAllDrives=True,
             includeItemsFromAllDrives=True).execute(num_retries=0)
        rows=r.get("files",[])
        require(not r.get("nextPageToken") and len(rows)<=1,"ambiguous existing file")
        return rows[0]["id"] if rows else None

    def read(self,name):
        id=self.find(name)
        return self.raw(id,name) if id else None

    def create(self,name,raw):
        require(SAFE_NAME.fullmatch(name) and digest(raw) in name and 0<len(raw)<=MAX_BYTES,
                "invalid content address")
        require(self.find(name) is None,"existing file; never overwrite")
        factory=self.media_factory
        if factory is None:
            from googleapiclient.http import MediaIoBaseUpload
            factory=MediaIoBaseUpload
        media=factory(io.BytesIO(raw),mimetype="application/octet-stream",resumable=False)
        r=self.service.files().create(body={"name":name,"parents":[self.folder]},
              media_body=media,fields="id",supportsAllDrives=True).execute(num_retries=0)
        require(r.get("id") and self.find(name)==r["id"],"create identity ambiguous")
        require(self.raw(r["id"],name)==raw,"create readback mismatch")


def isolated_pilot(root,*,primary_service,standby_service,batch,approved=False,
                   transport_factory=OfficialHTTPS,store_factory=DriveStore,
                   validator=validate_saved):
    """Only a future explicit approval can call this function.

    root must be persistent across invocations; runner temporary storage alone
    is not acceptable. No CLI or scheduled workflow calls this function.
    """
    require(approved is True,"live pilot not approved")
    require(type(batch) is int and 1<=batch<=3,"pilot batch limit")
    with exclusive(root):
        q=Queue(root)
        a=store_factory(primary_service,"primary",Path(root)/"storage_receipts")
        b=store_factory(standby_service,"standby",Path(root)/"storage_receipts")
        require(a.principal!=b.principal and a.folder!=b.folder,"same Drive principal or folder")
        q.seed(a.seed(),b.seed())
        fetch=transport_factory(root)
        return run_pilot(q,fetch=fetch,primary=a,standby=b,validate=validator,batch=batch)
