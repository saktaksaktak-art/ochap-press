"""R05 browser integration on synthetic isolated payloads, no production requests."""
import base64,gzip,hashlib,json
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
DATE='2026-12-05';POLICY='ochap.strict-pair.v1';RID='v1-r1'
deadline=DATE+'T12:00:00+09:00'
def h(c):return c*64
cats={'main':['1-2-3','1-2-4','1-3-2','1-3-4'],'reverse':['2-1-3'],'navi':['1-2-5']}
pins={'ocha':h('1'),'gemi':h('2')}
def fixture(mode):
    rec={'status':'published','freeze_at':DATE+'T06:00:00+09:00','closing_at':deadline,'source_ref':'fixture#v1-r1',
         'effective_input_sha256':h('a'),'input_read_receipt_sha256':h('6'),'input_handoff_sha256':h('b'),
         'marks':{'main':3,'second':1,'third':2,'fourth':4},'predicted_method':'差し','bets':cats,
         'reason':'Gemi独立予想 fixture','diagrams':{},'navi_details':{}}
    meta={'date':DATE,'reporter':'gemi','comparison_policy':POLICY,'shared_input':{'effective_input_sha256':h('a')},
          'instructions':{'version':'v8','sha256':h('c')},'races':{RID:rec}}
    v={'schema':POLICY,'status':'match','reference_only':False,'date':DATE,'edition':'M0','race_id':RID,
       'effective_input_sha256':h('a'),'handoff_sha256':h('b'),'instruction_sha256':h('c'),'instruction_version':'v8',
       'original_sha256':pins,'freeze_receipt_sha256':{'ocha':h('3'),'gemi':h('4')},
       'read_receipt_sha256':{'ocha':h('5'),'gemi':h('6')},'provider_observation_sha256':{'ocha':h('8'),'gemi':h('9')}}
    projection={'schema_version':'ochap.public.consensus.v1','date':DATE,'edition':'M0','comparison_policy':POLICY,'source_hashes':pins,
                'races':[{'race_id':RID,'deadline':deadline,'reference_only':False,'formal_pair_verified':True,'strict_pair_evidence':v,
                          'reporters':{'gemi':{'categories':cats}}}]}
    issue={'date':DATE,'comparison_policy':POLICY,'forecast_sha256':pins['ocha'],'gemi_original_sha256':pins['gemi']}
    if mode=='unverified':v.pop('provider_observation_sha256')
    if mode=='mismatch':rec['effective_input_sha256']=h('e')
    raw=(json.dumps(meta,ensure_ascii=False,separators=(',',':'))+'\n').encode()
    issue['gemi_public_payload_sha256']=hashlib.sha256(raw).hexdigest()
    if mode=='integrity':issue['gemi_public_payload_sha256']=h('0')
    return raw,projection,issue
HTML="""<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>2026-12-05</title></head><body>
<header id="top"><p>2026/12/05</p></header>
<table id="digest"><thead><tr><th>場</th><th>R</th><th>記者</th><th>本命</th><th>決まり手</th><th>本線</th></tr></thead><tbody><tr><td>桐生</td><td><a class="racejump" href="#v1-r1">1R</a></td><td>お茶P</td><td>◎1</td><td>逃げ</td><td><b class="ticket">1-2-3</b></td></tr></tbody></table>
<main><article id="v1-r1"><div class="race-head"><h2>桐生1R</h2></div>
<section class="section"><h3>01 出走表</h3><table><tbody><tr><td>1</td><td>◎ A</td></tr><tr><td>3</td><td> B</td></tr></tbody></table></section>
<section class="section"><h3>02 コースデータ</h3></section>
<section class="section" id="ocha-original"><h3>05 おちゃっぴー予想</h3><div class="picks">OCHA_ORIGINAL_1-2-3</div></section>
</article></main></body></html>"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',args=['--no-sandbox'])
    for mode,encoding in [('match','plain'),('match','gzip'),('mismatch','plain'),('unverified','plain'),('integrity','plain')]:
        raw,projection,issue=fixture(mode)
        page=browser.new_page(viewport={'width':390,'height':844})
        def route(req):
            path=req.request.url.split('https://r05.test')[-1]
            if path=='/':req.fulfill(status=200,content_type='text/html; charset=utf-8',body=HTML)
            elif path==f'/data/gemi/{DATE}.json' and encoding=='plain':req.fulfill(status=200,content_type='application/json',body=raw)
            elif path==f'/data/gemi/{DATE}.json.gz.b64.txt' and encoding=='gzip':req.fulfill(status=200,body=base64.b64encode(gzip.compress(raw)).decode())
            elif path==f'/data/consensus/{DATE}.json':req.fulfill(status=200,content_type='application/json',body=json.dumps(projection))
            else:req.fulfill(status=404,body='')
        page.route('**/*',route);page.goto('https://r05.test/')
        roster=page.locator('article > section.section').first.locator('tbody td:nth-child(2)')
        original=roster.evaluate_all('(nodes)=>nodes.map(n=>n.innerHTML)')
        original_digest=page.locator('#digest tbody td').evaluate_all('(nodes)=>nodes.map(n=>n.innerHTML)')
        assert original==['◎ A',' B'],original
        page.evaluate('(issue)=>{window.__OCHAP_ISSUE_INDEX__={issues:[issue]};window.__OCHAP_SELECTED_DATE__=issue.date}',issue)
        page.add_script_tag(content=(ROOT/'assets/consensus.js').read_text())
        page.add_script_tag(content=(ROOT/'assets/gemi-reporter.js').read_text())
        page.locator('#ochap-global-reporter-switch').wait_for(state='attached')
        page.locator('article .ochap-report-tabs button').nth(1).click()
        want='mismatch' if mode=='integrity' else mode
        assert page.locator('.ochap-gemi-banner-wrap .ochap-input-status').get_attribute('data-input-status')==want
        assert page.locator('#digest .ochap-input-status').get_attribute('data-input-status')==want
        if mode=='integrity':
            assert '表示停止' in page.locator('.ochap-gemi-banner-wrap').inner_text()
            assert 'Gemi独立予想 fixture' not in page.locator('.ochap-gemi-pane').inner_text()
        else:
            assert 'Gemi独立予想 fixture' in page.locator('.ochap-gemi-pane').inner_text()
            assert '1-2-3' in page.locator('#digest').inner_text()
        names=page.locator('article table tbody td:nth-child(2)').all_inner_texts()
        if mode=='match':assert '◎' in names[1] and '○' in names[0],names
        else:assert not any('◎' in x or '○' in x for x in names),names
        page.locator('article .ochap-report-tabs button').nth(0).click()
        assert 'OCHA_ORIGINAL_1-2-3' in page.locator('#ocha-original').inner_text()
        assert page.locator('article').get_attribute('data-ochap-reporter-active')=='ocha'
        restored=roster.evaluate_all('(nodes)=>nodes.map(n=>n.innerHTML)')
        assert restored==original,(mode,encoding,restored,original)
        assert page.locator('#digest tbody td').evaluate_all('(nodes)=>nodes.map(n=>n.innerHTML)')==original_digest
        print('R05_BROWSER_CASE '+mode+' '+encoding+' PASS',flush=True)
        page.close()
    browser.close()
print('R05_BROWSER 5/5 PASS (plain/gzip byte pins, three states, integrity failure, both reporter views)')
