import json
import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import reporter_period as p

class Period(unittest.TestCase):
    def test_finance(self):
        r={"order":[1,2,3],"trifecta_payout_yen":1000,"refund_boats":[],"official_confirmed":True}
        ts=["1-2-3","1-2-4","1-3-4","2-1-3"]
        s=p.score_one(ts,"1",r,main=ts)
        self.assertEqual((s["stake"],s["gross"],s["hits"],s["head_hits"],s["two_hits"]),(400,1000,1,1,1))
        s=p.score_one(ts,None,{**r,"order":[6,5,4],"refund_boats":[1,2]},main=ts)
        self.assertEqual((s["stake"],s["gross"],s["refund"],s["n"],s["head_n"],s["all_refunded"]),(400,400,400,0,0,1))
        s=p.score_one(ts,"2",{**r,"refund_boats":None})
        self.assertEqual((s["pending_finance"],s["finance_n"],s["head_hits"]),(1,0,0))
        self.assertEqual(p.score_one(ts,"1",{**r,"trifecta_payout_yen":None})["pending_finance"],1)
        self.assertEqual(p.score_one(ts,"1",None,True)["cancelled"],1)
        self.assertEqual(p.score_one(ts,"1",None)["waiting"],1)
        self.assertEqual(p.score_one(ts+["1-2-3"],"1",r)["gross"],2000)
    def test_ticket_validation(self):
        self.assertEqual(p.tickets(["1-2-3","1-2-3"]),["1-2-3"])
        with self.assertRaises(ValueError): p.tickets(["1-1-3"])
    def test_real_single_day_readonly(self):
        root=Path(__file__).resolve().parents[1]
        result=json.loads((root/"data/public-results/2026-12-06.json").read_text())
        src=p.sources(root,result)
        d=p.summarize(result,src)
        data={"schema":p.SCHEMA,"days":{"2026-12-06":d}}
        for author in p.REPORTERS:
            self.assertGreater(d["published_counts"][author],0)
            self.assertGreater(d["reporters"][author]["main"]["n"],0)
            self.assertGreater(d["reporters"][author]["main"]["head_n"],0)
            self.assertEqual(d["reporters"][author]["main"]["stake"],100*d["reporters"][author]["main"]["purchased"])
        with tempfile.TemporaryDirectory() as tmp:
            target=Path(tmp)/p.PATH
            target.parent.mkdir()
            target.write_text(json.dumps(data))
            self.assertEqual(p.load_index(Path(tmp)),data)
        print("single-day source coverage",d["published_counts"])
    def test_delta_idempotence_and_hold(self):
        from unittest.mock import patch
        result={"date":"2026-12-06"}
        old={"schema":p.SCHEMA,"days":{"2026-12-05":{"date":"2026-12-05","keep":True}}}
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); target=root/p.PATH; target.parent.mkdir()
            target.write_text(json.dumps(old))
            src=({},None,None,{"hash":"one"},[])
            with patch.object(p,"sources",return_value=src),patch.object(p,"summarize",return_value={"date":result["date"],"source":src[3],"status":"REFERENCE"}) as calc:
                data=p.candidate(root,result)
                self.assertEqual(data["days"]["2026-12-05"],old["days"]["2026-12-05"])
                target.write_text(json.dumps(data))
                self.assertIsNone(p.candidate(root,result))
                self.assertEqual(calc.call_count,1)
            src=({},None,None,{"hash":"two"},[])
            with patch.object(p,"sources",return_value=src),patch.object(p,"summarize",side_effect=ValueError("broken source")):
                data=p.candidate(root,result)
                self.assertEqual(data["days"][result["date"]]["status"],"HOLD")
                self.assertEqual(data["days"]["2026-12-05"],old["days"]["2026-12-05"])

if __name__=="__main__": unittest.main()
