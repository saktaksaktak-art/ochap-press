#!/usr/bin/env python3
"""No.05-B: actual archived reader, isolated HTTP, no publication writes."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
KEY="ochap.reader.last-race.v1"
with ThreadingHTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory=str(ROOT))) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever,daemon=True).start()
    base=f"http://127.0.0.1:{server.server_port}/"
    browser=pw.chromium.launch(channel="chrome",args=["--no-sandbox"])
    for width in (390,820,1280):
        context=browser.new_context(viewport={"width":width,"height":850})
        p=context.new_page()
        errors=[]
        p.on("pageerror",lambda e:errors.append(str(e)))
        url=base+"?date=2026-12-06"
        p.goto(url)
        expect(p.locator("#venue")).to_be_visible()
        expect(p.locator("#v23-r7 .ochap-report-tabs button")).to_have_count(2)
        p.locator("#venue").select_option("23")
        p.locator("#race").select_option("7")
        a=p.locator("#v23-r7")
        expect(a).to_be_visible()
        a.locator(".ochap-report-tabs button").nth(1).click()
        p.wait_for_function("(key)=>JSON.parse(localStorage.getItem(key)||'null')?.reporter==='gemi'",arg=KEY)
        p.reload()
        expect(p.locator("#venue")).to_have_value("23")
        expect(p.locator("#race")).to_have_value("7")
        expect(a).to_have_attribute("data-ochap-reporter-active","gemi")
        assert a.evaluate("(a)=>a.getBoundingClientRect().bottom>0 && a.getBoundingClientRect().top<innerHeight")
        p.close()
        p=context.new_page()
        p.on("pageerror",lambda e:errors.append(str(e)))
        p.goto(url)
        expect(p.locator("#venue")).to_have_value("23")
        expect(p.locator("#race")).to_have_value("7")
        expect(p.locator("#v23-r7")).to_have_attribute("data-ochap-reporter-active","gemi")
        p.goto(url+"#v15-r6")
        expect(p.locator("#v15-r6")).to_be_visible()
        expect(p.locator("#venue")).to_have_value("15")
        p.locator("#venue").select_option("23")
        p.locator("#race").select_option("8")
        assert not p.url.endswith("#v15-r6")
        p.reload()
        expect(p.locator("#race")).to_have_value("8")
        expect(p.locator("#v23-r8")).to_be_visible()
        p.goto(base+"?date=2026-12-05")
        expect(p.locator("#ochap-issue-date")).to_have_value("2026-12-05")
        expect(p.locator("#venue")).to_have_value("all")
        p.add_init_script("localStorage.setItem('ochap.reader.last-race.v1','{broken')")
        p.reload()
        expect(p.locator("#venue")).to_have_value("all")
        assert not errors, errors
        context.close()
    browser.close()
print("PASS: No.05-B archive reader restoration, reporter, reopen, explicit race, stale hash, date isolation, corrupt state; widths 390/820/1280")
