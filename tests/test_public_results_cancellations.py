import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from public_cancellations import parse_index,validated
from reconcile_public_results import merge
from results_flash import fingerprint
DAY='2026-12-06'
NOW=DAY+'T21:10:00+09:00'
HTML='<tbody><tr><td>12R以降中止</td><td><a href="/owpc/pc/race/raceindex?jcd=22&amp;hd=20261206">福岡</a></td></tr></tbody>'
def payload(rows=(),c=()):
    return dict(schema_version='1.0',date=DAY,races=list(rows),cancellations=list(c))
class CancellationTest(unittest.TestCase):
    def test_explicit_and_wrong_date(self):
        c=parse_index(HTML,DAY,NOW)
        self.assertEqual([(x['venue_code'],x['race_no']) for x in c],[(22,12)])
        self.assertEqual(parse_index(HTML.replace('20261206','20261205'),DAY,NOW),[])
        self.assertEqual(parse_index(HTML.replace('12R以降中止','発売終了'),DAY,NOW),[])
        self.assertEqual(len(parse_index(HTML.replace('12R','9R'),DAY,NOW)),4)
    def test_merge_preserves_and_fingerprint_changes(self):
        old=payload()
        new=payload(c=parse_index(HTML,DAY,NOW))
        self.assertNotEqual(fingerprint(old),fingerprint(new))
        self.assertEqual(merge(new,old),new)
        self.assertEqual(merge(old,new),new)
        bad=dict(new,cancellations=[{**new['cancellations'][0],'race_no':11}])
        with self.assertRaises(ValueError):validated(bad)
    def test_completed_result_has_priority(self):
        c=parse_index(HTML,DAY,NOW)
        row=dict(venue_code=22,race_no=12,order=[1,2,3],method='逃げ',trifecta_payout_yen=100,
                 official_confirmed=False,result_status='API_REPORTED',
                 result_source_ref='https://boatraceopenapi.github.io/api/v1/2026/20261206.json',source_observed_at_jst=NOW)
        self.assertEqual(merge(payload(c=c),payload(rows=[row]))['cancellations'],[])
