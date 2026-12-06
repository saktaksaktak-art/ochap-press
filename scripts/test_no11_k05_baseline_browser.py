"""K05 isolated browser test of the modern footer-only mount (synthetic data)."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
DAY="2026-12-06"
def group(scope):
    return {"status":"verified","source":"official_results","scope":"national","race_class":scope,
            "period_months":6,"period_start":"2026-06-06","period_end":"2026-12-05","venue_count":24,
            "grades":"all" if scope=="all" else ["SG","G1"],"nigashi_definition_verified":False,
            "courses":[{"course":i,"sample_count":100+i,"win_rates_pct":{"nige":53,"sashi":3,"makuri":2,"makurisashi":1},
                       "loss_rates_pct":{"sasare":10,"makurare":12,"makuraresashi":8},"nigashi_rate_pct":None} for i in range(1,7)]}
PAYLOAD={"schema":"ochap.course-national-benchmark.v1","as_of_date":DAY,
         "sg_g1_venues":[1,2,3],"groups":{scope:{"6":group(scope)} for scope in ("all","sg_g1")}}
def article(i,caption):
    return f'<article data-venue="{i}"><details><summary>02 コースデータ・決まり手</summary><table class="rich-course"><tbody><tr><td>original course {i}</td></tr></tbody></table><div class="ochap-method-section"><table class="ochap-method-table"><tbody><tr><td>original player {i}</td></tr></tbody><tfoot><tr><td>未取得</td></tr></tfoot></table><p class="small">{caption}</p></div></details></article>'
HTML='<html><body><main id="cards">'+article(1,"全国・全レース区分・直近6か月")+article(2,"全国SG・G1のみ・直近6か月")+article(3,"全国SG・G1のみ・直近1年")+'</main><script>window.__OCHAP_SELECTED_DATE__="'+DAY+'"</script><script type="module" src="/assets/reader-course-baseline.mjs"></script></body></html>'
with ThreadingHTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory=str(ROOT))) as server:
    Thread(target=server.serve_forever,daemon=True).start()
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="chrome",args=["--no-sandbox"])
        for valid in (True,False):
            page=browser.new_page()
            page.route("**/k05-fixture.html",lambda r:r.fulfill(content_type="text/html",body=HTML))
            page.route("**/data/course-national/"+DAY+".json",lambda r:r.fulfill(json=PAYLOAD) if valid else r.fulfill(status=404,body="missing"))
            page.goto(f"http://127.0.0.1:{server.server_port}/k05-fixture.html",wait_until="networkidle")
            for i in range(1,4):
                a=page.locator(f'article[data-venue="{i}"]')
                expect(a.locator(".rich-course tbody")).to_have_text(f"original course {i}")
                expect(a.locator(".ochap-method-table tbody")).to_have_text(f"original player {i}")
                expect(a.locator("tfoot [data-ochap-baseline-course]")).to_have_count(6 if valid and i<3 else 0)
                expect(a.locator("[data-ochap-baseline-picker]")).to_have_count(1 if valid and i<3 else 0)
                if not valid or i==3:expect(a.locator("tfoot")).to_have_text("未取得")
            page.close()
        browser.close()
print("K05 modern footer-only browser checks PASS")
