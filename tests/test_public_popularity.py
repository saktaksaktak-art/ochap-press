import copy,sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from popularity_enrichment import parse_popularity,enrich,official_url
from reconcile_public_results import merge,checked
DAY='2026-12-06'
HTML="""<table><thead><tr><th>勝式</th><th>組番</th><th>払戻金</th><th>人気</th></tr></thead><tbody>
<tr><td rowspan="2">3連単</td><td><span>6</span>-<span>3</span>-<span>2</span></td><td><span>¥14,570</span></td><td>58</td></tr><tr><td></td><td></td><td></td></tr>
<tr><td>2連単</td><td>6-3</td><td>¥7,240</td><td>20</td></tr></tbody></table>"""
def row():
    return dict(venue='鳴門',venue_code=14,race_no=1,order=[6,3,2],method='まくり差し',
      trifecta_payout_yen=14570,exacta_payout_yen=7240,official_confirmed=False,result_status='API_REPORTED',
      result_source_ref='https://boatraceopenapi.github.io/api/v1/2026/20261206.json',
      source_observed_at_jst='2026-12-06T09:00:00+09:00')
def feed(r):return dict(schema_version='1.0',date=DAY,races=[r])
class PopularityTests(unittest.TestCase):
    def test_parse_and_mismatch(self):
        self.assertEqual(parse_popularity(HTML,row()),dict(trifecta_popularity=58,exacta_popularity=20))
        self.assertIsNone(parse_popularity(HTML.replace('7,240','7,241'),row()))
        self.assertIsNone(parse_popularity(HTML.replace('6-3','3-6'),row()))
        self.assertIsNone(parse_popularity(HTML.replace('>58<','>121<'),row()))
        self.assertIsNone(parse_popularity(HTML+HTML,row()))
    def test_enrich_once_preserve_and_correct(self):
        old=feed(row()); fresh,n,requests=enrich(copy.deepcopy(old),lambda url:HTML,lambda _:None)
        self.assertEqual((n,requests),(1,1));checked(fresh)
        self.assertIs(fresh['races'][0]['official_confirmed'],False)
        self.assertEqual(enrich(fresh,lambda url:self.fail('repeat request'))[1:],(0,0))
        self.assertEqual(merge(old,fresh),fresh)
        self.assertEqual(merge(fresh,old),fresh)
        later=copy.deepcopy(old);later['races'][0]['source_observed_at_jst']='2026-12-06T09:10:00+09:00'
        self.assertEqual(merge(fresh,later)['races'][0]['trifecta_popularity'],58)
        later['races'][0]['trifecta_payout_yen']=14600
        self.assertNotIn('trifecta_popularity',merge(fresh,later)['races'][0])
        invalid=copy.deepcopy(fresh);invalid['races'][0]['popularity_source_ref']='https://example.com'
        with self.assertRaises(ValueError):checked(invalid)
    def test_budget_and_failure(self):
        payload=feed(row())
        self.assertEqual(enrich(payload,lambda _: 'bad',lambda _:None)[1:],(0,1))
        self.assertEqual(payload,feed(row()))
        many=dict(schema_version='1.0',date=DAY,races=[{**row(),'race_no':n,'venue_code':v} for v in (14,15) for n in range(1,13)])
        self.assertEqual(enrich(many,lambda _: HTML,lambda _:None)[1:],(12,12))
if __name__=='__main__':unittest.main()
