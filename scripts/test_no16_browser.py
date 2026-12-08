import functools, http.server, json, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
with sync_playwright() as p:
    browser=p.chromium.launch()
    page=browser.new_page(viewport={'width':393,'height':852})
    page.goto(base+'/?date=2026-12-08',wait_until='domcontentloaded')
    chooser=page.locator('#ochap-issue-date')
    chooser.wait_for(timeout=30000)
    for w,h in [(393,852),(852,393),(820,1180),(1180,820)]:
        page.set_viewport_size({'width':w,'height':h})
        box=chooser.bounding_box()
        assert chooser.locator('option:checked').inner_text()=='2026/12/08'
        result=page.evaluate("""() => {const s=document.querySelector('#ochap-issue-date'),b=document.querySelector('#ochap-issue-datebar'),c=getComputedStyle(s),x=document.createElement('canvas').getContext('2d');x.font=c.font;return {width:s.getBoundingClientRect().width,needed:x.measureText(s.selectedOptions[0].text).width+parseFloat(c.paddingLeft)+parseFloat(c.paddingRight)+24,overflow:b.scrollWidth>b.clientWidth+1,documentOverflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+1}}""")
        assert box['x']>=0 and box['x']+box['width']<=w+1 and result['width']>=result['needed'] and not result['overflow'] and not result['documentOverflow'],(w,result,box)
        print('NO16_LAYOUT',w,h,result)
    link=page.get_by_role('link',name='成績ヒートマップ',exact=True)
    assert link.get_attribute('href')=='./bc-heatmap.html'
    link.click()
    page.wait_for_url('**/bc-heatmap.html')
    page.go_back(wait_until='domcontentloaded')
    chooser.wait_for(timeout=30000)
    assert chooser.locator('option:checked').inner_text()=='2026/12/08'
    page.get_by_role('button',name='買い目一致',exact=True).click()
    panel=page.locator('#ochap-consensus-view')
    panel.locator('.consensus-race').first.wait_for(timeout=30000)
    expected=json.loads((root/'data/consensus/2026-12-08.json').read_text())
    for n,k in [(2,'exacta'),(3,'trifecta')]:
        panel.get_by_role('button',name=str(n)+'連単',exact=True).click()
        first=next(r for r in expected['races'] if r[k])
        assert panel.locator('.consensus-race').first.locator('h3').inner_text()==f"{first['venue']} {first['race_no']}R"
        assert panel.locator('.consensus-race').first.get_by_text(f"共通 {len(first[k])}点",exact=True).count()==1
    first=next(r for r in expected['races'] if r['trifecta'])
    panel.locator('.consensus-race').first.get_by_role('button',name='予想詳報へ').click()
    page.wait_for_function("(rid) => location.hash==='#'+rid",arg=first['race_id'])
    print('PASS: Chromium date widths, heatmap href, actual common list and detail jump')
    browser.close()
server.shutdown()
