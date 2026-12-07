#!/usr/bin/env python3
"""Real local Git receive tests, no remote network or production credentials."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
CANDIDATE = '26724c28397d02953530dfbd1eb9f40ed3689b56'
BASE = 'bf00c04201fc491ff667c31607f4424acbc959c9'
REGRESSION = 'd6242a739b285fad538b0732e158f97a418a602d'
ASSET = 'assets/gemi-reporter.js'
NORMAL = '6c0299263c3633b3e3c84381c836d0296a27f692'
BAD = 'e4aa1344c19d8ed2b364908caa2c1acefd40d551'
CSS = 'assets/gemi-reporter.css'
IDX = 'data/issue-index.json'
DATA = 'data/gemi/2099-01-02.json'
def run(cwd, *args, check=True):
    return subprocess.run(['git', *args], cwd=cwd, capture_output=True, check=check)
def original(commit, path):
    return run(ROOT,'show',commit+':'+path).stdout
def blob_id(data):
    return hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
class ReceiverTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.work = Path(self.tmp.name)/'work'
        self.bare = Path(self.tmp.name)/'receiver.git'
        run(ROOT,'init','-q',str(self.work))
        run(ROOT,'init','-q','--bare',str(self.bare))
        run(self.work,'config','user.name','K07 fixture')
        run(self.work,'config','user.email','fixture@example.invalid')
        self.write(ASSET,original(BASE,ASSET))
        self.write(CSS,original(BASE,CSS))
        self.write(IDX,b'{"issues":[]}\n')
        self.write('data/gemi/2099-01-01.json',b'{"frozen":true}\n')
        self.commit()
        run(self.work,'remote','add','receiver',str(self.bare))
        run(self.work,'push','receiver','HEAD:refs/heads/daily')
        self.before = self.head()
        hook=self.bare/'hooks'/'pre-receive'
        shutil.copyfile(ROOT/'scripts/k07_isolated_receive_gate.py',hook)
        hook.chmod(0o755)
    def write(self,path,content):
        dest=self.work/path
        dest.parent.mkdir(parents=True,exist_ok=True)
        dest.write_bytes(content)
    def commit(self):
        run(self.work,'add','-A')
        run(self.work,'commit','-qm','fixture')
    def head(self):
        return run(self.bare,'rev-parse','refs/heads/daily').stdout.strip()
    def push(self, *args):
        return run(self.work,'push',*args,'receiver','HEAD:refs/heads/daily',check=False)
    def check_rejected(self):
        self.commit()
        r=self.push()
        self.assertNotEqual(r.returncode,0)
        self.assertIn(b'K07_RECEIVER_REJECTED',r.stderr)
        self.assertEqual(self.head(),self.before)
        self.assertEqual(blob_id(run(self.bare,'show','refs/heads/daily:'+ASSET).stdout),NORMAL)
    def test_direct_legacy_push_with_data_is_rejected(self):
        bad=original(REGRESSION,ASSET)
        self.assertEqual(blob_id(bad),BAD)
        self.assertEqual(hashlib.sha256(bad).hexdigest(),'f81ee6d2f612d462deb0eb95551483ae0e68faf48411bd926e76f41726498426')
        self.write(ASSET,bad)
        self.write(DATA,b'{"synthetic":true}\n')
        self.check_rejected()
    def test_data_only_push_without_gas_guard_is_accepted(self):
        self.write(DATA,b'{"synthetic":true}\n')
        self.write(IDX,b'{"issues":[{"date":"2099-01-02"}]}\n')
        self.commit()
        self.assertEqual(self.push().returncode,0)
        self.assertNotEqual(self.head(),self.before)
        self.assertEqual(run(self.bare,'show','refs/heads/daily:'+DATA).stdout,b'{"synthetic":true}\n')
        self.assertEqual(blob_id(run(self.bare,'show','refs/heads/daily:'+ASSET).stdout),NORMAL)
    def test_css_change_rejected(self):
        self.write(CSS,b'/* unapproved */\n')
        self.check_rejected()
    def test_existing_frozen_artifact_change_rejected(self):
        self.write('data/gemi/2099-01-01.json',b'{"frozen":false}\n')
        self.check_rejected()
    def test_multiple_commits_rejected_even_if_data_only(self):
        self.write(DATA,b'{"synthetic":true}\n')
        self.commit()
        self.write(IDX,b'{"issues":[{"date":"2099-01-02"}]}\n')
        self.check_rejected()
class IdentityTest(unittest.TestCase):
    def test_candidate_source_identity_from_prior_ci_receipt(self):
        source=original(CANDIDATE,'gas/PressPublisher.gs')
        self.assertEqual(blob_id(source),'190ec5eb3f01eaac292ee00104987fd48c61a94a')
        self.assertEqual(hashlib.sha256(source).hexdigest(),'78f947b5d7b8ad487db4425af89c6bfe0613aedc9de78c7957ed2730add0be8f')
        self.assertIn(b"OCHAP_PRESS_K07_POLICY_VERSION = 'K07-data-only-v1'",source)
        self.assertEqual(run(ROOT,'rev-parse',CANDIDATE+'^').stdout.decode().strip(),BASE)
        self.assertEqual(blob_id(original(BASE,'gas/PressPublisher.gs')),'121248c7cf5df6e301a1ba6d8d6de532897a300b')
        self.assertNotEqual(blob_id(source+b'\n'),'190ec5eb3f01eaac292ee00104987fd48c61a94a')
if __name__ == '__main__':
    unittest.main(verbosity=2)
