import copy
import sys
import unittest
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from official_list_confirmation import parse_list,promote,list_url,validate_list_evidence,MAX_VENUES
from reconcile_public_results import checked,merge
from results_flash import fingerprint

DAY='2026-12-06'
NOW=DAY+'T21:30:00+09:00'
CLOCK=lambda:datetime.fromisoformat(NOW)
def fixture(venue=7, race=1, refund=False):
    link=f'<a href="/owpc/pc/race/raceresult?rno={race}&amp;jcd={venue:02d}&amp;hd=20261206">{race}R</a>'
    note='返還艇あり' if refund else ''
    tail='Ｆ' if refund else '６着'
    return (f'<table><thead><tr><th>レース</th><th>3連勝単式</th><th>2連勝単式</th><th>備考</th></tr>'
      f'<tr><th>組合わせ</th><th>払戻金</th><th>組合わせ</th><th>払戻金</th></tr></thead>'
      f'<tbody><tr><td>{link}</td><td><span>1</span> - <span>2</span> - <span>3</span></td>'
      f'<td>¥900</td><td>1 - 2</td><td>￥400</td><td>{note}</td></tr></tbody></table>'
      f'<table><thead><tr><th>レース</th><th>種別</th><th>着順</th><th>決まり手</th><th>備考</th></tr></thead>'
      f'<tbody><tr><td rowspan="2">{link}</td><td rowspan="2">予選</td><td>１着</td><td>２着</td><td>３着</td>'
      f'<td>４着</td><td>５着</td><td>{tail}</td><td>逃げ</td><td>{note}</td></tr>'
      f'<tr>{"".join(f"<td><span>{i}</span><span>選手</span></td>" for i in range(1,7))}</tr></tbody></table>').encode()
def row(venue=7,refund=False):
    return dict(venue='蒲郡',venue_code=venue,race_no=1,order=[1,2,3],method='逃げ',
      trifecta_payout_yen=900,exacta_payout_yen=400,refund_boats=[6] if refund else [],
      official_confirmed=False,result_status='API_REPORTED',
      result_source_ref='https://boatraceopenapi.github.io/api/v1/2026/20261206.json',source_observed_at_jst=NOW)
def feed(*rows):
    return dict(date=DAY,schema_version='1.0',checked_at_jst=NOW,races=list(rows),not_formal_bc=True,not_formal_m0=True)
def run(payload,fetch=lambda u:fixture(),limit=MAX_VENUES):
    return promote(payload,fetcher=fetch,clock=CLOCK,sleeper=lambda x:None,limit=limit)
class OfficialListTests(unittest.TestCase):
    def test_match_two_tables_and_refund(self):
        for refund in (False,True):
            with self.subTest(refund=refund):
                expected=row(refund=refund)
                proof=parse_list(fixture(refund=refund),DAY,7)[1]
                self.assertEqual(proof['refund_boats'],expected['refund_boats'])
                result,stats=run(feed(expected),lambda u:fixture(refund=refund))
                self.assertEqual(stats['promoted'],1)
                self.assertEqual(stats['requests'],1)
                verified=result['races'][0]
                self.assertEqual(verified['official_result_source_ref'],list_url(DAY,7))
                self.assertEqual(verified['result_status'],'CONFIRMED_OFFICIAL_PUBLIC')
                self.assertEqual(len(verified['official_html_sha256']),64)
                self.assertEqual(checked(result)[0],DAY)
                validate_list_evidence(verified,DAY)
    def test_mismatch_and_invalid_are_not_promoted(self):
        for raw in (fixture().replace(b'900',b'901'),fixture().replace(b'20261206',b'20261205'),
                    fixture().replace(b'jcd=07',b'jcd=22'),fixture(refund=True),
                    fixture().replace('逃げ'.encode(),'差し'.encode()),b'<html>blocked</html>'):
            with self.subTest(raw=raw[:70]):
                incoming=feed(row())
                before=copy.deepcopy(incoming)
                result,stats=run(incoming,lambda u:raw)
                self.assertEqual(stats['promoted'],0)
                self.assertEqual(result,before)
    def test_unavailable_keeps_result_and_stops(self):
        def fail(url):raise OSError('unavailable')
        incoming=feed(row(),row(22))
        before=copy.deepcopy(incoming)
        result,stats=run(incoming,fail)
        self.assertEqual(stats['requests'],1)
        self.assertEqual(stats['issues'],{'official_fetch_unavailable':1})
        self.assertEqual(result,before)
    def test_merge_no_downgrade_and_fingerprint(self):
        old=feed(row())
        confirmed,stats=run(copy.deepcopy(old))
        self.assertNotEqual(fingerprint(old),fingerprint(confirmed))
        self.assertEqual(merge(confirmed,old),confirmed)
        self.assertTrue(merge(old,confirmed)['races'][0]['official_confirmed'])
        _,again=run(confirmed,lambda url:self.fail('confirmed row refetched'))
        self.assertEqual(again['requests'],0)
        for key,value in [('official_html_sha256','fake'),('official_result_source_ref',list_url(DAY,22)),
                          ('official_list_evidence',{}),('source_confirmed_at_jst',DAY+'T00:00:00')]:
            broken=copy.deepcopy(confirmed);broken['races'][0][key]=value
            with self.assertRaises(ValueError):checked(broken)
    def test_budget_and_rotation(self):
        pending=feed(*(row(v) for v in range(1,9)))
        calls=[]
        def get(url):
            calls.append(url)
            return fixture(int(url[-2:]))
        _,stats=run(pending,get)
        self.assertEqual(len(calls),MAX_VENUES)
        self.assertEqual(len(set(calls)),MAX_VENUES)
        self.assertEqual(stats['promoted'],MAX_VENUES)
        self.assertEqual(stats['pending'],4)
    def test_no_promotion_without_explicit_refund_and_exacta(self):
        for field in ('refund_boats','exacta_payout_yen'):
            candidate=row();del candidate[field]
            result,stats=run(feed(candidate))
            self.assertFalse(result['races'][0]['official_confirmed'])
            self.assertEqual(stats['promoted'],0)
    def test_duplicate_or_cancelled_never_promoted(self):
        raw=fixture()
        duplicated=raw.replace(b'</tbody></table>',b'</tbody>'+raw.split(b'<tbody>',1)[1].split(b'</table>',1)[0]+b'</table>',1)
        # A cancellation lacks numeric combinations and ranking status.
        self.assertEqual(parse_list(raw.replace(b'900',b'---'),DAY,7),{})
        with self.assertRaises(ValueError):parse_list(duplicated,DAY,7)
if __name__=='__main__':unittest.main()
