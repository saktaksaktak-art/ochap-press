"""Isolated durable queue connection candidate; no automatic live entrypoint.
The state ref must be separately provisioned in the private evidence repository.
The caller supplies existing credentials; never infer role from credential order.
A lost response before durable staging is an unresolved intent, not a retry.
"""
import base64
import copy
import json
import re
import urllib.request
from datetime import datetime, timezone
from tempfile import TemporaryDirectory
from pathlib import Path
from official_k_initial_queue import (BY_KEY, SEED, SEED_SHA, SEED_ZIP_SHA,
    MAX_BYTES, MIN_INTERVAL, SEED_DRIVE, digest, require, seed_from_zips)
from official_k_live_adapters import DriveStore, NoRedirect

REPO = "saktaksaktak-art/ochap-hiyori"
REF = "heads/official-k-queue-v1"
PATH = "official_k_queue_v1.json"
SCHEMA = "ochap.official-k-durable.v1"
PILOT = ("2026-06-07", "2026-06-08", "2026-06-09")
HEX = re.compile(r"[0-9a-f]{40}")
MAX_STATE = 8_000_000

def canonical(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()

def envelope(state):
    raw = canonical(state)
    result = canonical({"state": state, "sha256": digest(raw)})
    require(len(result) <= MAX_STATE, "state capacity exceeded")
    return result

def initial_state():
    return {"schema": SCHEMA, "lock": None, "seed": None, "days": {},
            "independent_authentication": "HOLD"}

def decode(raw):
    require(len(raw) <= MAX_STATE, "state too large")
    obj = json.loads(raw)
    state = obj["state"]
    require(obj["sha256"] == digest(canonical(state)), "state digest mismatch")
    require(state["schema"] == SCHEMA and state["independent_authentication"] == "HOLD",
            "invalid state schema or trust status")
    require(set(state["days"]) <= set(PILOT), "unexpected day")
    seed = state["seed"]
    if seed is not None:
        require(seed["date"] == SEED and seed["sha256"] == SEED_SHA
                and seed["zip_sha256"] == SEED_ZIP_SHA
                and set(seed["principals"]) == {"primary","standby"}
                and all(re.fullmatch(r"[0-9a-f]{64}", p) for p in seed["principals"].values())
                and len(set(seed["principals"].values())) == 2, "seed mismatch")
    for day, row in state["days"].items():
        require(row["phase"] in ("intent", "staged", "primary_saved", "preserved"),
                "invalid phase")
        require(row["intent"]["day"] == day and row["intent"]["url"] == BY_KEY[day].url,
                "intent mismatch")
        if row["phase"] != "intent":
            require(row["receipt"]["sha256"] == row["sha256"]
                    and row["receipt"]["day"] == day
                    and row["receipt"]["url"] == BY_KEY[day].url
                    and row["receipt"]["status"] == 200, "receipt mismatch")
            if row["phase"] != "preserved":
                staged_bytes(row)
            else:
                require("raw" not in row and row["primary"] == row["standby"] == row["sha256"],
                        "invalid preservation evidence")
    require(state["lock"] is None or isinstance(state["lock"], str), "invalid lock")
    return state

def staged_bytes(row):
    raw = base64.b64decode(row["raw"], validate=True)
    require(0 < len(raw) <= MAX_BYTES and digest(raw) == row["sha256"]
            and len(raw) == row["receipt"]["bytes"], "staged digest mismatch")
    return raw

def github_api(token):
    """Use an existing, caller-supplied credential only; no redirect or token logging."""
    require(isinstance(token,str) and token.strip(), "GitHub credential unavailable")
    opener = urllib.request.build_opener(NoRedirect())
    def api(method, path, body=None):
        require(path == "/repos/"+REPO or path.startswith("/repos/"+REPO+"/git/"),
                "API path outside private state repository")
        require(method in ("GET","POST","PATCH"), "invalid API method")
        request = urllib.request.Request("https://api.github.com"+path,
            data=canonical(body) if body is not None else None, method=method,
            headers={"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json",
                     "Content-Type":"application/json","X-GitHub-Api-Version":"2022-11-28"})
        try:
            with opener.open(request,timeout=30) as response:
                raw = response.read(16_000_001)
                require(len(raw)<=16_000_000,"API response too large")
                return json.loads(raw)
        except Exception:
            raise ValueError("private queue API unavailable or conflict; HOLD") from None
    return api

def identities(primary, standby):
    require(primary.folder == SEED_DRIVE["primary"][0]
            and standby.folder == SEED_DRIVE["standby"][0]
            and isinstance(primary.principal,str) and primary.principal
            and isinstance(standby.principal,str) and standby.principal
            and primary.principal != standby.principal, "principal or fixed folder conflict")
    return {"primary":digest(primary.principal.encode()),
            "standby":digest(standby.principal.encode())}

class GitCAS:
    """GitHub Git Data API, existing authenticated request callable only.
    api(method, path, body=None) returns decoded JSON or raises.
    No provisioning, no force push, no default branch access.
    """
    def __init__(self, api):
        self.api = api
        self.prefix = "/repos/" + REPO
        m = self.api("GET", self.prefix)
        require(m.get("full_name") == REPO and m.get("private") is True,
                "private evidence repository not confirmed")
        require(m.get("default_branch") != REF.removeprefix("heads/"), "state ref is default")

    def call(self, method, path, body=None):
        return self.api(method, self.prefix + path, body)

    def head(self):
        r = self.call("GET", "/git/ref/" + REF)
        h = r["object"]["sha"]
        require(r["ref"] == "refs/" + REF and HEX.fullmatch(h), "invalid state ref")
        return h

    def read(self):
        h = self.head()
        c = self.call("GET", "/git/commits/" + h)
        require(c["sha"] == h, "commit mismatch")
        t = c["tree"]["sha"]
        tree = self.call("GET", "/git/trees/" + t)
        require(tree["sha"] == t and tree.get("truncated") is False, "tree mismatch")
        entries = tree["tree"]
        require(len(entries) == 1 and entries[0]["path"] == PATH
                and entries[0]["type"] == "blob" and entries[0]["mode"] == "100644",
                "state branch not isolated")
        blob = self.call("GET", "/git/blobs/" + entries[0]["sha"])
        require(blob["sha"] == entries[0]["sha"] and blob["encoding"] == "base64",
                "blob mismatch")
        raw = base64.b64decode("".join(blob["content"].splitlines()), validate=True)
        require(len(raw) == blob["size"], "blob size mismatch")
        return h, decode(raw)

    def cas(self, expected, state):
        require(self.head() == expected, "state conflict")
        raw = envelope(state)
        decode(raw)
        b = self.call("POST", "/git/blobs", {"content":base64.b64encode(raw).decode(),
                                           "encoding":"base64"})["sha"]
        t = self.call("POST", "/git/trees", {"tree":[{"path":PATH,"mode":"100644",
                                                      "type":"blob","sha":b}]})["sha"]
        c = self.call("POST", "/git/commits", {"message":"Official K queue checkpoint",
                                             "tree":t,"parents":[expected]})["sha"]
        # Concurrent sibling commit is not a fast-forward and must be rejected.
        self.call("PATCH", "/git/refs/" + REF, {"sha":c,"force":False})
        h, restored = self.read()
        require(h == c and envelope(restored) == raw, "state readback conflict")
        return h

def oauth_services(env, roles, factory=None):
    """Explicit assignment of already-existing candidate labels; no fallback."""
    labels = {"HIYORI": ("HIYORI_GOOGLE_CLIENT_ID","HIYORI_GOOGLE_CLIENT_SECRET",
                         "HIYORI_GOOGLE_REFRESH_TOKEN"), "GDRIVE": None}
    require(set(roles) == {"primary","standby"} and set(roles.values()) == set(labels),
            "explicit distinct credential sources required")
    if factory is None:
        from google.oauth2.credentials import Credentials
        from googleapiclient.discovery import build
        def factory(c):
            return build("drive", "v3", credentials=Credentials(token=None,
                token_uri="https://oauth2.googleapis.com/token",
                client_id=c["client_id"], client_secret=c["client_secret"],
                refresh_token=c["refresh_token"]), cache_discovery=False)
    configs = {}
    try:
        for role, label in roles.items():
            keys = labels[label]
            c = dict(zip(("client_id","client_secret","refresh_token"),
                         (env.get(k) for k in keys))) if keys else json.loads(
                         env.get("GDRIVE_OAUTH_TOKEN_JSON",""))
            configs[role] = {k:c[k] for k in ("client_id","client_secret","refresh_token")}
            require(all(isinstance(v,str) and v.strip() for v in configs[role].values()),
                    "credential missing")
        require(configs["primary"]["refresh_token"] != configs["standby"]["refresh_token"],
                "same refresh token")
        return {role:factory(c) for role,c in configs.items()}
    except Exception:
        raise ValueError("credential connection unavailable; HOLD") from None

def read_only_preflight(backend, services, store_factory=DriveStore):
    """Read only remotely. Temporary local receipts are not durable proof."""
    h, state = backend.read()
    with TemporaryDirectory() as tmp:
        a = store_factory(services["primary"], "primary", Path(tmp))
        b = store_factory(services["standby"], "standby", Path(tmp))
        principal_pins = identities(a,b)
        seed_from_zips(a.seed(), b.seed())
        require(state["seed"] is None or state["seed"]["principals"] == principal_pins,
                "persisted principal mismatch")
    return {"revision":h,"locked":state["lock"] is not None,
            "dual_seed_readback":True,"principal_separation":True,
            "independent_authentication":"HOLD","write_verified":False}

class DurableQueue:
    def __init__(self, backend, worker):
        require(isinstance(worker,str) and bool(worker), "worker required")
        self.backend, self.worker = backend, worker

    def change(self, fn, *, acquiring=False):
        rev, state = self.backend.read()
        require(state["lock"] is None if acquiring else state["lock"] == self.worker,
                "exclusive owner conflict")
        candidate = copy.deepcopy(state)
        fn(candidate)
        decode(envelope(candidate))
        return self.backend.cas(rev, candidate)

    def acquire(self):
        return self.change(lambda s:s.update(lock=self.worker), acquiring=True)

    def release(self):
        return self.change(lambda s:s.update(lock=None))

    def pin_seed(self, primary, standby):
        pins = identities(primary,standby)
        seed_from_zips(primary.seed(), standby.seed())
        seed = {"date":SEED,"sha256":SEED_SHA,"zip_sha256":SEED_ZIP_SHA,"principals":pins}
        def apply(s):
            require(s["seed"] is None or s["seed"] == seed, "seed or principal change refused")
            s["seed"] = seed
        return self.change(apply)

    def intent(self, day):
        def apply(s):
            require(day in PILOT and s["seed"] is not None, "day or seed not approved")
            require(day not in s["days"], "prior intent: no automatic repeat")
            require(not any(r["phase"] != "preserved" for r in s["days"].values()),
                    "unresolved intent or staged day requires recovery")
            now = datetime.now(timezone.utc)
            for r in s["days"].values():
                last = datetime.fromisoformat(r["receipt"]["received_at"])
                require((now-last).total_seconds() >= MIN_INTERVAL,
                        "durable minimum acquisition interval not met")
            s["days"][day] = {"phase":"intent","intent":{"day":day,"url":BY_KEY[day].url,
                                "started_at":now.isoformat()}}
        return self.change(apply)

    def stage(self, day, status, url, raw):
        require(day in PILOT and status == 200 and url == BY_KEY[day].url
                and isinstance(raw,bytes) and 0 < len(raw) <= MAX_BYTES, "invalid response")
        def apply(s):
            r = s["days"][day]
            require(r["phase"] == "intent", "stage conflict")
            h = digest(raw)
            r.update(phase="staged", sha256=h, raw=base64.b64encode(raw).decode(),
                     receipt={"day":day,"url":url,"status":status,"sha256":h,
                              "bytes":len(raw),"received_at":datetime.now(timezone.utc).isoformat()})
        return self.change(apply)

    def resume_storage(self, day, primary, standby, validator):
        """No fetch path. Ambiguous create response must be reviewed before retry."""
        _, s = self.backend.read()
        require(s["lock"] == self.worker and day in PILOT, "exclusive owner required")
        require(s["seed"] is not None and s["seed"]["principals"] == identities(primary,standby),
                "persisted principal mismatch")
        r = s["days"][day]
        require(r["phase"] in ("staged","primary_saved"), "no durable raw; HOLD")
        raw = staged_bytes(r)
        validator(BY_KEY[day],raw)
        h = r["sha256"]
        name = day + "_" + h + ".lzh"
        for role, store in (("primary",primary),("standby",standby)):
            # Persist an attempt before create; if a create response is lost and
            # no object is visible, HOLD rather than risk an eventually visible duplicate.
            _, current = self.backend.read()
            require(current["lock"] == self.worker, "exclusive owner lost")
            row = current["days"][day]
            got = store.read(name)
            if got is None:
                require(not row.get(role+"_attempt") and not row.get(role),
                        "ambiguous prior create; HOLD")
                self.change(lambda st:st["days"][day].update({role+"_attempt":True}))
                store.create(name,raw)
            require(store.read(name) == raw, "remote readback mismatch")
            def mark(st):
                x = st["days"][day]
                require(x["sha256"] == h and x["phase"] in ("staged","primary_saved"),
                        "storage revision conflict")
                x[role] = h
                if role == "primary":
                    x["phase"] = "primary_saved"
                else:
                    require(x.get("primary") == h, "primary not verified")
                    x["phase"] = "preserved"
                    del x["raw"]
            self.change(mark)

def preflight_from_existing(env, roles, github_token):
    """Read-only entrypoint; explicitly injected existing authentication only."""
    backend = GitCAS(github_api(github_token))
    services = oauth_services(env,roles)
    return read_only_preflight(backend,services)

def acquire_one(queue, day, fetch, *, approved=False):
    """Future pilot only; current workflow never invokes live transport."""
    require(approved is True, "live acquisition not approved")
    queue.intent(day)  # durable CAS and exact readback before the HTTP request
    status, url, raw = fetch(BY_KEY[day])
    queue.stage(day,status,url,raw)  # persist raw before parsing or Drive writes
