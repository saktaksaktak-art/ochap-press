"""No.06-B: offline selection fairness; no official network calls."""
import copy
import sys
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from urllib.error import HTTPError
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from popularity_enrichment import enrich, FIELDS, MAX_REQUESTS
from test_public_popularity import row, HTML, DAY

START = datetime.fromisoformat('2026-12-06T22:28:24+09:00')

def fixture(n=24):
    return dict(schema_version='1.0', date=DAY, races=[
        {**row(), 'venue_code': 2+i//12, 'race_no': 1+i%12}
        for i in range(n)
    ])

def key(url):
    q = parse_qs(urlsplit(url).query)
    return (int(q['jcd'][0]), int(q['rno'][0]))

def run(payload, when, behavior, limit=MAX_REQUESTS):
    calls, sleeps = [], []
    def fetch(url):
        calls.append(key(url))
        return behavior(url)
    result, added, requests = enrich(payload, fetch, sleeps.append, limit, clock=lambda: when)
    return result, added, requests, calls, sleeps

def timeout(_):
    raise TimeoutError('offline fixture')

class RotationTests(unittest.TestCase):
    def test_observed_20_minute_cadence_does_not_stick(self):
        payload = fixture()
        before = copy.deepcopy(payload)
        first = []
        for minutes in (0,20,40):
            _, added, requests, calls, sleeps = run(payload, START+timedelta(minutes=minutes), timeout)
            self.assertEqual((added,requests,len(calls),sleeps),(0,1,1,[]))
            first.extend(calls)
        self.assertEqual(len(set(first)),3)
        self.assertEqual(payload,before)

    def test_fixed_pending_cycle_even_and_odd(self):
        for n in (2,3,12,24,139):
            payload = fixture(n)
            selected = [run(payload, START+timedelta(minutes=20*i), timeout)[3][0] for i in range(n)]
            self.assertEqual(len(set(selected)),n)

    def test_same_bucket_reproducible_and_10_minute_progress(self):
        payload = fixture()
        a = run(payload, START, timeout)[3]
        self.assertEqual(a,run(payload,START+timedelta(minutes=10),timeout)[3])
        self.assertNotEqual(a,run(payload,START+timedelta(minutes=20),timeout)[3])

    def test_success_budget_and_sleep_unchanged(self):
        payload = fixture()
        _, added, requests, calls, sleeps = run(payload, START, lambda _:HTML)
        self.assertEqual((added,requests,len(set(calls))),(12,12,12))
        self.assertEqual(sleeps,[1.0]*11)

    def test_one_failed_race_does_not_block_next_run(self):
        payload = fixture()
        blocked = run(copy.deepcopy(payload), START, timeout)[3][0]
        def selective(url):
            if key(url)==blocked:
                raise TimeoutError('offline fixture')
            return HTML
        self.assertEqual(run(payload,START,selective)[1:3],(0,1))
        _, added, requests, calls, _ = run(payload,START+timedelta(minutes=20),selective)
        self.assertGreater(added,0)
        self.assertLessEqual(requests,12)
        self.assertNotEqual(calls[0],blocked)

    def test_completed_rows_and_failure_preserve_existing_values(self):
        payload = fixture()
        settled = payload['races'][0]
        settled.update(dict(trifecta_popularity=58,exacta_popularity=20,
            popularity_source_ref='https://www.boatrace.jp/owpc/pc/race/raceresult?hd=20261206&jcd=02&rno=1',
            popularity_observed_at_jst=START.isoformat()))
        before = copy.deepcopy(payload)
        _, added, requests, calls, _ = run(payload,START,timeout)
        self.assertEqual((added,requests),(0,1))
        self.assertNotIn((2,1),calls)
        self.assertEqual(payload,before)

    def test_http_error_and_parse_cutoff_unchanged(self):
        def blocked(url):
            raise HTTPError(url,429,'offline fixture',{},None)
        self.assertEqual(run(fixture(),START,blocked)[1:3],(0,1))
        _,added,requests,calls,sleeps=run(fixture(),START,lambda _:'bad')
        self.assertEqual((added,requests,len(calls),sleeps),(0,3,3,[1.0,1.0]))

    def test_empty_zero_and_single(self):
        self.assertEqual(run(fixture(0),START,timeout)[1:3],(0,0))
        self.assertEqual(run(fixture(),START,timeout,0)[1:3],(0,0))
        self.assertEqual(run(fixture(1),START,lambda _:HTML)[1:3],(1,1))

if __name__ == '__main__':
    unittest.main()
