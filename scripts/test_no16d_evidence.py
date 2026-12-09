"""No16-D: dated real sources, per-race proof exclusion, normal edition compatibility."""
import json, tempfile, shutil, subprocess, os
from pathlib import Path
from build_missing_consensus import build, ROOT
date='2026-12-09'
report=build(date)
print('NO16D_ACTUAL '+json.dumps(report,ensure_ascii=False))
assert report['expected']==report['paired']==120 and report['errors']==report['waiting']==0,report
assert report['ocha_publication_proven']==120 and report['ocha_excluded']==0
assert report['exacta_races']>0 and report['trifecta_races']>0
data=json.loads((ROOT/'data/consensus'/f'{date}.json').read_text())
assert data['reference_only'] is True and data['formal_pair_verified'] is False
for r in data['races']:
    assert r['ocha_publication_evidence']['commit']
    assert r['ocha_exclusion_reason'] is None
    a,b=r['reporters']['ocha'],r['reporters']['gemi']
    assert set(r['exacta'])==set(a['2']) & set(b['2'])
    assert set(r['trifecta'])==set(a['3']) & set(b['3'])
assert build(date)['status']=='unchanged'
with tempfile.TemporaryDirectory() as td:
    root=Path(td)
    for name in ('data/issue-index.json',f'archives/{date}.html.gz.b64.txt',f'data/gemi/{date}.json.gz.b64.txt'):
        dst=root/name;dst.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(ROOT/name,dst)
    first,second=data['races'][:2]
    index=json.loads((root/'data/issue-index.json').read_text())
    issue=next(x for x in index['issues'] if x['date']==date)
    issue['post_deadline_reference_races']=[first['race_id']]
    (root/'data/issue-index.json').write_text(json.dumps(index))
    def partial_proof(root,path,current,deadlines):
        assert first['race_id'] not in current
        return {rid:{'commit':'synthetic','published_at':'2026-12-09T07:15:00+09:00'} for rid in current if rid!=second['race_id']}
    report=build(date,root,partial_proof)
    assert report['paired']==118 and report['ocha_excluded']==2,report
    rows={x['race_id']:x for x in json.loads((root/'data/consensus'/f'{date}.json').read_text())['races']}
    for r,reason in [(first,'postdeadline_reference'),(second,'missing_predeadline_publication_evidence')]:
        v=rows[r['race_id']]
        assert v['ocha_exclusion_reason']==reason and not v['exacta'] and not v['trifecta'] and 'ocha' not in v['reporters']
    issue['edition_status']='unknown'
    (root/'data/issue-index.json').write_text(json.dumps(index))
    assert build(date,root)['status']=='unsupported_edition'
print('PASS No16-D 120 actual pairs; no late/unproven pair; idempotence; unknown edition fails closed')
