"""R04-B2 real archived edition, local HTTP only, read-only publication."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import hashlib,json
from playwright.sync_api import sync_playwright,expect

ROOT=Path(__file__).resolve().parents[1]
DAY="2026-12-07"
DATA=ROOT/"data/method-supplements"/(DAY+".json")
ARCH=ROOT/"archives"/(DAY+".html.gz.b64.txt")
raw=DATA.read_bytes()
payload=json.loads(raw)
assert hashlib.sha256(raw).hexdigest()=="605f377f47c5eb508a088cfa843d0b8fd675a47a47351db1d34fb314463829a6"
assert hashlib.sha256(ARCH.read_bytes()).hexdigest()==payload["archive_sha256"]
assert len(payload["races"])==108 and sum(len(r["rows"]) for r in payload["races"].values())==648
assert sum(x["status"]=="no_starts" for r in payload["races"].values() for x in r["rows"])==2
archive_before=ARCH.read_bytes()
with ThreadingHTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory=str(ROOT))) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever,daemon=True).start()
    base=f"http://127.0.0.1:{server.server_port}/"
    browser=pw.chromium.launch(channel="chrome",args=["--no-sandbox"])
    ctx=browser.new_context(viewport={"width":393,"height":850})
    ctx.route("**/*",lambda route:route.continue_() if route.request.url.startswith(base) else route.abort())
    page=ctx.new_page()
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    url=base+"?date="+DAY
    page.goto(url)
    # Verify the real compact reader moved both original sections before checking supplements.
    expect(page.locator("#v10-r1 > .copy > .compact-docket > details")).to_have_count(2,timeout=30000)
    expect(page.locator(".ochap-method-supplement")).to_have_count(108,timeout=30000)
    assert set(page.locator("article:has(.ochap-method-supplement)").evaluate_all("(aa)=>aa.map(a=>a.id)"))==set(payload["races"])
    for rid in payload["races"]:
        assert page.locator("#"+rid+" .ochap-method-supplement tbody tr").count()==6
    print("PASS: 108 races / 648 rows; no SG/G1 supplement",flush=True)
    # Validate all actual displayed cells against the immutable candidate, including 0 and no starts.
    actual=page.locator("article:has(.ochap-method-supplement)").evaluate_all("""aa=>Object.fromEntries(aa.map(a=>[a.id,[...a.querySelectorAll('.ochap-method-supplement tbody tr')].map(tr=>[...tr.cells].slice(1).map(td=>td.textContent))]))""")
    for rid,r in payload["races"].items():
        for i,row in enumerate(r["rows"]):
            values=[str(row["sample_count"])]
            for j,v in enumerate(row["rates"]):
                val="—" if (i>=2 and j==0) else "0走" if row["sample_count"]==0 else "—" if v is None else f"{v:g}%"
                if i==0 and j>0 and val!="—":val=["差され","まくられ","まくり差され"][j-1]+" "+val
                values.append(val)
            assert actual[rid][i]==values,(rid,i,actual[rid][i],values)
    print("PASS: all 648 candidate rows match, zero/zero-start kept distinct",flush=True)
    page.locator("#venue").select_option("10")
    page.locator("#race").select_option("1")
    a=page.locator("#v10-r1")
    expect(a).to_be_visible()
    # Open the compact docket using its own summary, not the nested summaries.
    docket=a.locator(":scope > .copy > .compact-docket")
    expect(docket).to_have_count(1)
    section=docket.locator(":scope > details").filter(has=page.locator(".ochap-method-supplement"))
    expect(section).to_have_count(1)
    if not docket.evaluate("el=>el.open"):docket.locator(":scope > summary").click()
    if not section.evaluate("el=>el.open"):section.locator(":scope > summary").click()
    expect(a.locator(".ochap-method-supplement")).to_be_visible()
    original=a.locator(".ochap-method-table").inner_html()
    # Buy tickets/forecast prose remain untouched when the supplemental pane mounts/unmounts.
    before=a.locator(".copy").evaluate("""n=>{const c=n.cloneNode(true);c.querySelectorAll('.ochap-method-supplement').forEach(x=>x.remove());return [...c.querySelectorAll('.lead,.tickets,.branches')].map(x=>x.textContent)}""")
    assert before
    a.locator(".ochap-report-tabs button").nth(1).click()
    expect(a).to_have_attribute("data-ochap-reporter-active","gemi")
    expect(a.locator(".ochap-method-supplement")).to_have_count(0)
    expect(a.locator(".ochap-gemi-pane")).to_be_visible()
    page.reload()
    expect(page.locator("#venue")).to_have_value("10")
    expect(page.locator("#race")).to_have_value("1")
    expect(a).to_have_attribute("data-ochap-reporter-active","gemi")
    expect(a.locator(".ochap-method-supplement")).to_have_count(0)
    a.locator(".ochap-report-tabs button").nth(0).click()
    expect(a.locator(".ochap-method-supplement")).to_have_count(1)
    assert a.locator(".ochap-method-table").inner_html()==original
    after=a.locator(".copy").evaluate("""n=>{const c=n.cloneNode(true);c.querySelectorAll('.ochap-method-supplement').forEach(x=>x.remove());return [...c.querySelectorAll('.lead,.tickets,.branches')].map(x=>x.textContent)}""")
    assert before==after
    print("PASS: explicit reporter switch, reload 4 fields, original method table/tickets/prose preserved",flush=True)
    assert not errors,errors
    # Wrong payload bytes must fail closed, while original reader remains accessible.
    p=ctx.new_page()
    p.route("**/data/method-supplements/"+DAY+".json",lambda route:route.fulfill(content_type="application/json",body=raw+b" "))
    with p.expect_response("**/data/method-supplements/"+DAY+".json"):
        p.goto(url)
    p.wait_for_load_state("networkidle")
    expect(p.locator(".ochap-method-supplement")).to_have_count(0)
    expect(p.locator("#v10-r1 .ochap-method-table")).to_have_count(1)
    p.close()
    old=ctx.new_page()
    requests=[]
    old.on("request",lambda r:requests.append(r.url))
    old.goto(base+"?date=2026-12-06")
    expect(old.locator("#venue")).to_be_visible()
    old.wait_for_load_state("networkidle")
    assert not any("/method-supplements/" in u for u in requests)
    expect(old.locator(".ochap-method-supplement")).to_have_count(0)
    print("PASS: tampered bytes and other edition isolation",flush=True)
    browser.close()
assert ARCH.read_bytes()==archive_before and DATA.read_bytes()==raw
print("PASS: R04-B2 actual archive read-only browser regression")
