"""K05 isolated browser test of the modern footer-only mount (synthetic data)."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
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
        url=f"http://127.0.0.1:{server.server_port}/k05-fixture.html"
        json_path="**/data/course-national/"+DAY+".json"
        # Reproduce the original HTTP fixture byte-for-byte, including the
        # absent encoding declaration, before applying the test-only correction.
        probe=browser.new_page()
        probe.route("**/k05-fixture.html",lambda r:r.fulfill(content_type="text/html",body=HTML))
        probe.route(json_path,lambda r:r.fulfill(json=PAYLOAD))
        with probe.expect_response(json_path) as response:
            probe.goto(url,wait_until="networkidle")
        assert response.value.status==200 and response.value.json()==PAYLOAD
        prior=probe.evaluate("""() => ({
          charset:document.characterSet,
          summary:document.querySelector('summary').textContent,
          recognized:/^02\\s.*決まり手/.test(document.querySelector('summary').textContent),
          caption:document.querySelector('.ochap-method-section > p.small').textContent,
          rows:document.querySelector('article').querySelectorAll('tfoot [data-ochap-baseline-course]').length
        })""")
        print("K05b ORIGINAL_FIXTURE "+json.dumps(prior,ensure_ascii=False),flush=True)
        probe.close()
        fixed_html=HTML.replace("<html>","<!doctype html><html lang=\"ja\"><head><meta charset=\"utf-8\"></head>",1)
        for valid in (True,False):
            page=browser.new_page()
            errors=[]
            page.on("pageerror",lambda error:errors.append(str(error)))
            page.route("**/k05-fixture.html",lambda r:r.fulfill(content_type="text/html; charset=utf-8",body=fixed_html))
            page.route(json_path,lambda r:r.fulfill(json=PAYLOAD) if valid else r.fulfill(status=404,body="missing"))
            with page.expect_response(json_path) as response:
                page.goto(url,wait_until="networkidle")
            assert response.value.status==(200 if valid else 404)
            if valid: assert response.value.json()==PAYLOAD
            assert page.evaluate("document.characterSet")=="UTF-8"
            assert page.locator("article summary").all_text_contents()==["02 コースデータ・決まり手"]*3
            for i in range(1,4):
                a=page.locator(f'article[data-venue="{i}"]')
                expect(a.locator(".rich-course tbody")).to_have_text(f"original course {i}")
                expect(a.locator(".ochap-method-table tbody")).to_have_text(f"original player {i}")
                expect(a.locator("tfoot [data-ochap-baseline-course]")).to_have_count(6 if valid and i<3 else 0)
                expect(a.locator("[data-ochap-baseline-picker]")).to_have_count(1 if valid and i<3 else 0)
                if not valid or i==3:expect(a.locator("tfoot")).to_have_text("未取得")
                else:
                    expect(a.locator("tfoot [data-ochap-baseline-course='1']")).to_contain_text("101")
                    expect(a.locator("tfoot [data-ochap-baseline-course='1']")).to_contain_text("53%")
            assert not errors,errors
            print("K05b UTF8_FIXTURE "+json.dumps({"valid":valid,"charset":page.evaluate("document.characterSet"),
                "http":response.value.status,"rows":[page.locator(f'article[data-venue="{i}"] tfoot [data-ochap-baseline-course]').count() for i in range(1,4)]}),flush=True)
            page.close()
        browser.close()
print("K05 modern footer-only browser checks PASS")


# Actual archived Dec15 issue; only Ocha's view may receive the recovery.
with ThreadingHTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory=str(ROOT))) as server:
    Thread(target=server.serve_forever,daemon=True).start()
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="chrome",args=["--no-sandbox"])
        page=browser.new_page(viewport={"width":390,"height":844})
        page.goto(f"http://127.0.0.1:{server.server_port}/?date=2026-12-15",wait_until="domcontentloaded")
        recovery=".ochap-course-recovery-20261215"
        expect(page.locator(recovery)).to_have_count(12,timeout=30000)
        race=page.locator("#v24-r11")
        expect(race.locator(recovery+" table")).to_have_count(3)
        expect(race.locator(recovery+" table").nth(0).locator("tbody tr").nth(3).locator("td").nth(1)).to_have_text("未取得")
        expect(race.locator(recovery+" table").nth(2).locator("tbody tr").nth(3).locator("td").nth(1)).to_have_text("29")
        expect(race.locator(recovery)).to_contain_text("集計期間／級区分境界未確定")
        expect(page.locator('article[data-venue]:not([data-venue="24"]) '+recovery)).to_have_count(0)
        page.locator("#venue").select_option("24")
        page.locator("#race").select_option("11")
        expect(race).to_be_visible()
        race.locator(":scope > .ochap-report-tabs button",has_text="Gemi兄").click()
        expect(race.locator(recovery)).to_have_count(0)
        race.locator(":scope > .ochap-report-tabs button",has_text="お茶P").click()
        expect(race.locator(recovery)).to_have_count(1)
        browser.close()
print("Dec15 actual archive display-only recovery browser checks PASS")
