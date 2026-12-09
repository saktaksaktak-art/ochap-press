import functools,http.server,json,threading
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
date='2026-12-09'
data=json.loads((root/'data/consensus'/f'{date}.json').read_text())
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
    browser=p.chromium.launch()
    page=browser.new_page(viewport={'width':393,'height':852})
    page.goto(f'http://127.0.0.1:{server.server_port}/?date={date}',wait_until='domcontentloaded')
    page.locator('#ochap-issue-date').wait_for(timeout=30000)
    page.get_by_role('button',name='買い目一致',exact=True).click()
    panel=page.locator('#ochap-consensus-view')
    panel.locator('.consensus-race').first.wait_for(timeout=30000)
    for n,k in [(2,'exacta'),(3,'trifecta')]:
        panel.get_by_role('button',name=str(n)+'連単',exact=True).click()
        first=next(r for r in data['races'] if r[k])
        assert panel.locator('.consensus-race').first.locator('h3').inner_text()==f"{first['venue']} {first['race_no']}R"
    page.get_by_role('button',name='特選レース',exact=True).click()
    page.get_by_role('heading',name='特選レース',exact=True).wait_for(timeout=30000)
    page.wait_for_function("() => !document.body.innerText.includes('この号の一致予想を取得できませんでした。')")
    print('PASS No16-D actual dated browser common and special entry')
    browser.close()
server.shutdown()
