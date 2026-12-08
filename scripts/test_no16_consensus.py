import json
from pathlib import Path
from build_missing_consensus import build, pair, reporter, categories
from enrich_consensus_categories import NewspaperBets
ROOT=Path(__file__).resolve().parents[1]
x=reporter(categories({'main':['1-2-3','1-2-4'],'reverse':['2-1-3'],'navi':['1-2-3','1-2-5']}))
y=reporter(categories({'main':['1-2-5'],'reverse':['2-1-3'],'navi':['1-2-3']}))
assert pair(x,y)=={'2':['1-2'],'3':['1-2-3','1-2-5','2-1-3']}
try:
    categories({'main':['1-2-3']})
    raise AssertionError('missing categories accepted')
except ValueError:
    pass
p=NewspaperBets()
p.feed('<article id="v1-r1"><div class="copy"><h3>本線4点</h3><div class="tickets"><b class="ticket"><small>1位</small><span class="bnum">1</span>-<span class="bnum">2</span>-<span class="bnum">3</span><small class="ticket-reason">理由</small></b></div></div></article>')
assert p.rows['v1-r1']['main']==['1-2-3'] and not p.invalid_rows
report=build('2026-12-08')
print('NO16_ACTUAL '+json.dumps(report, ensure_ascii=False))
assert report['expected']==report['paired']==132 and report['errors']==report['waiting']==0
assert report['exacta_races']>0 and report['trifecta_races']>0
data=json.loads((ROOT/'data/consensus/2026-12-08.json').read_text())
assert len({r['race_id'] for r in data['races']})==132
for r in data['races']:
    a,b=r['reporters']['ocha'],r['reporters']['gemi']
    assert set(r['exacta'])==set(a['2']).intersection(b['2'])
    assert set(r['trifecta'])==set(a['3']).intersection(b['3'])
assert build('2026-12-08')['status']=='unchanged'
assert build('2026-12-07')['status']=='preserved_existing'
print('PASS: exact intersections, full coverage, idempotence, historical preservation')
