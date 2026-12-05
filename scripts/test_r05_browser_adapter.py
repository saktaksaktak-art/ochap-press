"""Delta browser tests reuse the former R05 fixture, not its old expectations."""
import base64,gzip,hashlib,json,os,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
old=subprocess.check_output(['git','show','d79397c8a9711d8e6cffa809d7b9d137646b50ea:scripts/test_r05_input_status_browser.py'],text=True)
ns={'__file__':__file__};exec(old.split('with sync_playwright() as pw:')[0],ns)
DATE=ns['DATE'];HTML=ns['HTML'];fixture=ns['fixture']
candidate=Path(os.environ['RUNNER_TEMP'])/'r05-browser-candidate.js'
cases=['legacy_mismatch','unpinned','integrity_plain','integrity_gzip','duplicate','missing','late','wrong_date','match_gzip','actual']
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',args=['--no-sandbox'])
    for mode in cases:
        raw,projection,issue=fixture('match')
        meta=json.loads(raw);rec=meta['races']['v1-r1'];rid='v1-r1';html=HTML;expected='Gemi独立予想 fixture'
        if mode=='legacy_mismatch':
            for x in (issue,meta):x.pop('comparison_policy',None)
            meta['shared_input']['sha256']='a'*64;rec['input_sha256']='b'*64;issue['reporter_input_versions_differ']=True
        if mode=='duplicate':meta['races']['v01-r01']=rec
        if mode=='missing':meta['races']={}
        if mode=='late':rec['freeze_at']=rec['closing_at']
        if mode=='wrong_date':meta['date']='2026-12-04'
        if mode=='actual':
            raw=(ROOT/f'data/gemi/{DATE}.json').read_bytes();meta=json.loads(raw)
            issue=next(x for x in json.loads((ROOT/'data/issue-index.json').read_bytes())['issues'] if x['date']==DATE)
            projection=json.loads((ROOT/f'data/consensus/{DATE}.json').read_bytes())
            rid=next(iter(meta['races']));html=HTML.replace('v1-r1',rid);expected=meta['races'][rid]['reason']
        else:
            raw=(json.dumps(meta,ensure_ascii=False,separators=(',',':'))+'\n').encode()
            issue['gemi_public_payload_sha256']=hashlib.sha256(raw).hexdigest()
            if mode in ('integrity_plain','integrity_gzip'):issue['gemi_public_payload_sha256']='0'*64
            if mode=='unpinned':issue.pop('gemi_public_payload_sha256')
        gz=base64.b64encode(gzip.compress(raw)).decode();calls=[]
        page=browser.new_page(viewport={'width':390,'height':844})
        def route(req):
            path=req.request.url.split('https://r05.test')[-1];calls.append(path)
            if path=='/':req.fulfill(status=200,content_type='text/html; charset=utf-8',body=html)
            elif path==f'/data/gemi/{DATE}.json' and mode not in ('match_gzip','integrity_gzip','missing'):req.fulfill(status=200,content_type='application/json',body=raw)
            elif path==f'/data/gemi/{DATE}.json.gz.b64.txt' and mode!='missing':req.fulfill(status=200,body=gz)
            elif path==f'/data/consensus/{DATE}.json':req.fulfill(status=200,content_type='application/json',body=json.dumps(projection))
            else:req.fulfill(status=404,body='')
        page.route('**/*',route);page.goto('https://r05.test/')
        roster=page.locator('article > section.section').first.locator('tbody td:nth-child(2)')
        original=roster.evaluate_all('(nodes)=>nodes.map(n=>n.innerHTML)')
        digest=page.locator('#digest tbody td').evaluate_all('(nodes)=>nodes.map(n=>n.innerHTML)')
        page.evaluate('(issue)=>{window.__OCHAP_ISSUE_INDEX__={issues:[issue]};window.__OCHAP_SELECTED_DATE__=issue.date}',issue)
        page.add_script_tag(content=(ROOT/'assets/consensus.js').read_text())
        page.add_script_tag(content=candidate.read_text())
        page.locator('#ochap-global-reporter-switch').wait_for(state='attached')
        page.locator('article .ochap-report-tabs button').nth(1).click()
        pane=page.locator('.ochap-gemi-pane').inner_text()
        visible=mode not in ('integrity_plain','integrity_gzip','duplicate','missing','wrong_date')
        if visible:
            assert expected in pane,(mode,pane[:400])
            assert '未発行（予想なし）' not in page.locator('#digest').inner_text()
        else:
            assert expected not in pane,(mode,pane[:400])
            assert not page.locator('#digest .ticket').count(),mode
        if mode=='integrity_plain':assert f'/data/gemi/{DATE}.json.gz.b64.txt' not in calls
        if mode!='match_gzip':assert not any('◎' in x or '○' in x for x in roster.all_inner_texts()),mode
        for forbidden in ('正式BC対象外','参考比較のみ','実効入力SHA','共通入力SHA','証跡未確認'):
            assert forbidden not in pane and forbidden not in page.locator('#digest').inner_text(),(mode,forbidden)
        page.locator('article .ochap-report-tabs button').nth(0).click()
        assert 'OCHA_ORIGINAL_1-2-3' in page.locator('#ocha-original').inner_text()
        assert roster.evaluate_all('(nodes)=>nodes.map(n=>n.innerHTML)')==original,mode
        assert page.locator('#digest tbody td').evaluate_all('(nodes)=>nodes.map(n=>n.innerHTML)')==digest,mode
        assert all(x.startswith('/') for x in calls)
        print('R05_BROWSER_DELTA '+mode+' PASS',flush=True);page.close()
    browser.close()
print('R05_BROWSER_DELTA 10/10 PASS; no external network or formal writes',flush=True)
