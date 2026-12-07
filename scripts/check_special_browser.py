#!/usr/bin/env python3
"""Mobile smoke test for the newspaper preview, using the runner's Chrome."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
from threading import Thread
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
handler = partial(SimpleHTTPRequestHandler, directory=str(ROOT))

with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/?date="
    browser = pw.chromium.launch(channel="chrome", args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True,
                            has_touch=True, device_scale_factor=1, timezone_id="Asia/Tokyo")
    # Existing independent fresh-entry scenarios must start without a prior race.
    # The No.05 dedicated regression tests retain real storage across navigations.
    # Leave all other keys (including favorite venues) and all assertions intact.
    page.add_init_script("try { localStorage.removeItem('ochap.reader.last-race.v1'); } catch (_) {}")
    page.set_default_timeout(12000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    # Read the unmodified production index, including real first-publication evidence.
    page.goto(url + "2026-11-16")
    expect(page.locator("#v18-r1")).to_be_visible()
    expect(page.locator('script[src$="/gemi-reporter.js"], script[src*="/gemi-reporter.js?"]')).to_have_count(1)
    expect(page.locator('article details[data-rich-key$=":sources"]')).to_have_count(0)
    expect(page.locator('#cards .special-badges')).to_have_count(12)

    page.goto(url + "2026-11-16&view=special")
    cards = page.locator(".special-card")
    expect(cards).to_have_count(12)
    expect(cards.filter(has_text="🎯 スーパー鉄板レース")).to_have_count(6)
    expect(cards.filter(has_text="🔥 妙味特選")).to_have_count(6)
    expect(page.locator("#ochap-public-roles button")).to_have_text(["予想","お気に入り場","特選レース","買い目一致","結果速報","記者比較"])
    top = page.locator("#ochap-public-roles button").evaluate_all(
        "(buttons) => buttons.map(b => b.getBoundingClientRect().top)")
    assert len(top) == 6 and len(set(top)) == 1, top
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.get_by_role("combobox", name="特選区分").select_option("special_teppan")
    expect(cards).to_have_count(6)
    link = cards.first.get_by_role("link", name="レース詳報")
    race_id = link.get_attribute("href").split("#")[1]
    link.click()
    expect(page.locator(f"#{race_id} .special-badge").first).to_be_visible()

    page.get_by_role("button", name="結果速報", exact=True).click()
    expect(page.locator(".lr-special-grid .lr-category")).to_have_count(4)
    expect(page.locator(".lr-special-grid:visible .lr-category")).to_have_count(2)
    expected_bulletin_order = ["performance", "high", "bulletin-summary", "lr-list"]
    def bulletin_order():
        return page.locator(".lr-dashboard > [data-drawer], .lr-dashboard > #lr-list").evaluate_all(
            "(sections) => sections.map(section => section.dataset.drawer || section.id)")
    assert bulletin_order() == expected_bulletin_order
    page.get_by_role("button", name="特選レースのみ表示").click()
    expect(page.locator("#lr-list .lr-race")).to_have_count(12)
    expect(page.locator("#lr-list h3")).to_have_text("特選レース｜結果一覧")
    assert bulletin_order() == expected_bulletin_order
    page.locator('details[data-drawer=high] > summary').click()
    expect(page.locator(".lr-compact table")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert page.locator(".lr-compact table").evaluate(
        "(table) => table.getBoundingClientRect().width <= table.parentElement.clientWidth + 1"
    )
    page.get_by_role("button", name="記者比較", exact=True).click()
    expect(page.locator(".ochap-score-compact")).to_be_visible()
    page.locator('details[data-drawer=notes] > summary').click()
    expect(page.locator('.ochap-score-note').filter(has_text=re.compile(r'^Gemi兄：.*3連単 \d+/120'))).to_be_visible()
    expect(page.locator('.ochap-score-empty').filter(has_text='Gemi兄')).to_have_count(0)
    page.locator('details[data-drawer=categories] > summary').click()
    expect(page.locator(".ochap-score-by-group")).to_be_visible()
    expect(page.locator(".ochap-score-by-group .ochap-score-denom").first).to_be_visible()
    assert page.locator(".ochap-score-by-group").evaluate(
        "(t) => t.getBoundingClientRect().width < 700")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.get_by_role("button", name="買い目一致", exact=True).click()
    expect(page.locator("#ochap-consensus-view .public-number").filter(has_text=re.compile(r"^(?:[+−-]?[\d,]+円|保留)$"))).to_be_visible()
    page.get_by_role("button", name="2連単", exact=True).click()
    expect(page.locator("#ochap-consensus-view .public-number").filter(has_text=re.compile(r"^(?:[+−-]?[\d,]+円|保留)$"))).to_be_visible()

    if page.locator("script[src*=reader-jump]").count():
        expect(page.locator("body")).to_have_css("background-color", "rgb(247, 250, 255)")
        expect(page.locator('#ochap-public-roles [aria-pressed=true]')).to_have_css("background-color", "rgb(22, 63, 115)")
        page.locator("#ochap-jump-open").click()
        dialog = page.get_by_role("dialog", name="ページ内移動")
        expect(dialog).to_be_visible()
        dialog.get_by_role("button", name="一致レース一覧", exact=True).click()
        target = page.locator(".consensus-races")
        expect(target).to_be_focused()
        assert target.evaluate("(e) => e.getBoundingClientRect().top >= document.querySelector('#ochap-public-roles').getBoundingClientRect().bottom")
        page.locator("#ochap-jump-open").click()
        dialog.get_by_role("button", name="結果速報", exact=True).click()
        expect(page.locator(".lr-special-grid:visible")).to_be_visible()
        page.locator("#ochap-jump-open").click()
        expect(dialog.locator(".ochap-jump-buttons").first.locator("button")).to_have_text([
            "ページの先頭", "記者・区分別の成績", "高配当の的中", "速報の集計・平買い収支",
            "レース結果一覧", "特選レースの成績", "集計の見方"])
        dialog.get_by_role("button", name="特選レースの成績", exact=True).click()
        expect(page.locator(".lr-section:has(.lr-special-grid)")).to_be_focused()
        page.get_by_role("button", name="予想", exact=True).click()
        page.get_by_role("button", name="レース詳報", exact=True).click()
        page.locator("#ochap-jump-open").click()
        dialog.get_by_role("button", name="出走表・コース成績", exact=True).click()
        expect(page.locator(".compact-docket:visible > summary").first).to_be_focused()
        assert page.locator('.compact-forecast:visible').first.evaluate("""copy => {
          const picks=[...copy.querySelectorAll(':scope > h3')].map(x=>x.textContent);
          const details=[...copy.querySelectorAll(':scope > details > summary')].map(x=>x.textContent);
          const order=details.filter(x=>['出走表・コース成績','展開解説','ST・スリット'].includes(x));
          return /^本線/.test(picks[0]) && /^舟券ナビ/.test(picks[1]) && /^逆張り/.test(picks[2]) &&
            !!copy.querySelector(':scope > .tickets') && order.join('|')==='出走表・コース成績|展開解説|ST・スリット';
        }""")
        assert page.locator(".compact-forecast:visible .ticket").count() >= 10
        assert page.locator("summary:visible", has_text="01 出走表").first.evaluate("(e) => e.parentElement.open")
        expect(page.locator('article[id^="v"]:visible .ticket .b6').first).to_have_css("background-color", "rgb(37, 133, 91)")
        expect(page.locator('#ochap-issue-date')).to_be_visible()
        if page.locator('link[href*="navy-reader.css?v=2"]').count():
            expect(page.locator('article details[data-rich-key$=":sources"]')).to_have_count(0)
            expect(page.locator('#top', has_text="締切前参考M0・対象")).to_have_count(0)
            expect(page.locator('footer', has_text="PDF準備中")).to_have_count(0)
            expect(page.locator('article:visible details[data-rich-key$=":st"] > summary').first).to_be_visible()
            expect(page.locator('article:visible details[data-rich-key$=":notes"] > summary').first).to_be_visible()
            assert page.locator('script:not([src])').evaluate_all("scripts => scripts.every(s => !s.textContent.includes('forecast_sha256'))")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        expect(page.locator('.compact-forecast:visible details[data-rich-key$=":st"]').first).not_to_have_attribute("open", "")
        page.locator('.compact-forecast:visible details[data-rich-key$=":st"] > summary').first.click()
        expect(page.locator('.compact-forecast:visible details[data-rich-key$=":st"] table').first).to_be_visible()
        gemi=page.get_by_role("button", name="全レースをGemi兄記者に切り替え")
        gemi.click()
        pane=page.locator(".ochap-gemi-pane:visible").first
        expect(pane.locator(".compact-gemi-detail")).to_have_count(2)
        g_race=page.locator('article[data-ochap-reporter-active="gemi"]:visible').first
        expect(g_race.locator('.compact-docket > summary')).to_be_visible()
        docket=g_race.locator('.compact-docket')
        if docket.get_attribute('open') is None:
            docket.locator(':scope > summary').click()
        expect(docket.get_by_text('01 出走表', exact=True)).to_be_visible()
        expect(docket.get_by_text('02 コースデータ・決まり手', exact=True)).to_be_visible()
        expect(docket.locator('table').first).to_be_visible()
        expect(pane.get_by_text('共通入力SHA-256', exact=False)).to_have_count(0)
        assert pane.locator(".picks").evaluate("""p => {
          const labels=[...p.querySelectorAll('h3')].map(x=>x.textContent.trim());
          return labels.join('|')==='本線|舟券ナビ|逆張り';
        }""")
        page.locator("#ochap-jump-open").click()
        page.keyboard.press("Escape")
        expect(dialog).not_to_be_visible()

    if page.locator("script[src*=reader-course-copy]").count():
        page.goto(url + "2026-11-16")
        expect(page.locator("#ochap-public-roles button")).to_have_text(
            ["予想", "お気に入り場", "特選レース", "買い目一致", "結果速報", "記者比較"])
        first = page.locator("#v18-r1")
        expect(first).to_be_visible()
        first.locator(".compact-docket > summary").click()
        course = first.locator(".compact-docket > details").nth(1)
        expect(course.get_by_text("データなし", exact=True)).to_be_visible()
        expect(course.get_by_text("対象外", exact=True)).to_have_count(0)
        expect(course.locator('.ochap-method-table [aria-label="対象外"]').first).to_have_text(re.compile(r"^[-—]$"))
        assert course.get_by_text("未取得", exact=True).count()
        expect(course.get_by_text("保存元の連対率差分", exact=False)).to_have_count(0)
        expect(course.locator("th", has_text="2着%※")).to_have_count(0)
        expect(course.locator("th", has_text="2着%").first).to_be_visible()
        expect(page.locator("article h3:text-is('当地コース成績') + .table-scroll").first).to_be_attached()
        first.locator('details[data-rich-key$=":notes"] > summary').click()
        note = first.locator('details[data-rich-key$=":notes"] .rich-fragment')
        expect(note.get_by_text("全6艇の比較", exact=True)).to_be_visible()
        expect(note.get_by_text("朝刊の凍結原本と保存入力", exact=False)).to_have_count(0)
        expect(note.get_by_text("原本の役割", exact=False)).to_have_count(0)
        expect(note.get_by_text("実際の踏込みを確定する値ではありません。", exact=False)).to_have_count(0)

    if page.locator("script[src*=reader-registration-search]").count():
        page.goto(url + "2026-11-16")
        q = page.get_by_role("searchbox", name="検索", exact=True)
        expect(q).to_have_attribute("placeholder", "場・選手名・登録番号")
        matching_races = page.locator("#cards > article:visible")
        wanted = ["v18-r1", "v18-r12"]
        for query in ["4464", "４４６４", "登録番号：４４６４"]:
            q.fill(query)
            expect(matching_races).to_have_count(2)
            assert matching_races.evaluate_all("(races) => races.map(race => race.id)") == wanted
        page.get_by_role("combobox", name="レースを選ぶ").select_option("12")
        expect(matching_races).to_have_count(1)
        expect(matching_races.first).to_have_attribute("id", "v18-r12")
        page.get_by_role("combobox", name="場を選ぶ").select_option("13")
        expect(matching_races).to_have_count(0)
        page.get_by_role("button", name="条件解除", exact=True).click()
        expect(q).to_have_value("")
        q.fill("山下友貴")
        expect(matching_races).to_have_count(2)
        q.fill("4464")
        page.get_by_role("button", name="全体ダイジェスト", exact=True).click()
        digest = page.locator("#digest tbody tr:visible a.racejump")
        expect(digest).to_have_count(2)
        assert digest.evaluate_all("(links) => links.map(a => a.hash.slice(1))") == wanted
        q.fill("2026")
        expect(digest).to_have_count(0)

        page.goto(url + "2026-10-30")
        q = page.locator("#query")
        q.fill("３３４９")
        expect(page.locator("#v14-r1")).to_be_visible()

    page.goto(url + "2026-11-16&view=favorites")
    favorites = page.locator("#ochap-favorites-view")
    picker = favorites.locator(".favorite-venue-picker")
    rows = favorites.locator(".favorite-race")
    expect(picker.get_by_role("button")).to_have_count(10)
    expect(rows).to_have_count(0)
    for name, total in [("徳山",12),("唐津",24),("尼崎",36)]:
        picker.get_by_role("button", name=name, exact=True).click()
        expect(picker.get_by_role("button", name=name, exact=True)).to_have_attribute("aria-pressed","true")
        expect(rows).to_have_count(total)
    ids = rows.evaluate_all("(cards) => cards.map(card => card.dataset.raceId)")
    assert ids[:4] == ["v18-r1","v23-r1","v18-r2","v23-r2"], ids[:4]
    times = rows.locator(".favorite-race-head > span").all_text_contents()
    assert times == sorted(times)
    expect(rows.first.locator(":scope > .favorite-tickets .favorite-ticket")).to_have_count(4)
    expect(rows.first.locator("details .favorite-ticket:visible")).to_have_count(0)
    rows.first.get_by_text("買い目・短評",exact=True).click()
    expect(rows.first.get_by_text("舟券ナビ",exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.set_viewport_size({"width": 320, "height": 700})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.set_viewport_size({"width": 390, "height": 844})
    page.reload()
    expect(rows).to_have_count(36)
    picker.get_by_role("button",name="尼崎",exact=True).click()
    expect(rows).to_have_count(24)
    rows.first.get_by_role("link",name="レース詳報",exact=True).click()
    expect(page.locator("#cards>#v18-r1")).to_be_visible()
    expect(page.get_by_role("combobox", name="レースを選ぶ")).to_have_value("1")
    page.get_by_role("button",name="お気に入り場",exact=True).click()
    expect(rows).to_have_count(24)
    page.goto(url + "2026-11-15&view=favorites")
    expect(picker.get_by_role("button",name="徳山",exact=True)).to_have_attribute("aria-pressed","false")
    expect(rows).to_have_count(0)
    page.goto(url + "2026-11-16&view=favorites")
    expect(rows).to_have_count(24)

    page.goto(url + "2026-11-15&view=special")
    expect(cards).to_have_count(28)
    expect(cards.filter(has_text="🔥 妙味特選")).to_have_count(13)
    if page.locator("script[src*=reader-jump]").count():
        page.set_viewport_size({"width": 1280, "height": 900})
        page.locator("#ochap-jump-open").click()
        expect(page.get_by_role("dialog", name="ページ内移動")).to_be_visible()
        page.get_by_role("button", name="特選レース一覧", exact=True).click()
        expect(page.locator(".special-cards")).to_be_focused()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    print("PASS: 390×844 tabs, specials, section jumps, navy styling, unchanged boat colors, scorecard widths and historical edition")

    # Exercise the live comparison on the edition that uses a public Gemi SHA.
    for width, height in [(390, 844), (1280, 900)]:
        comparison = browser.new_page(
            viewport={"width": width, "height": height}, is_mobile=width < 500,
            has_touch=width < 500, timezone_id="Asia/Tokyo")
        comparison.set_default_timeout(12000)
        comparison.route("**/data/public-scorecards/2026-11-19.json", lambda route: route.fulfill(status=404))
        comparison.goto(url + "2026-11-19&view=versus")
        expect(comparison.locator(".ochap-score-compact")).to_be_visible()
        comparison.locator('details[data-drawer=notes] > summary').click()
        notes = comparison.locator(".ochap-score-note")
        denominators = []
        for name in ["お茶P", "Gemi兄"]:
            note = notes.filter(has_text=re.compile(rf"^{name}：.*3連単 \d+/[1-9]\d*"))
            expect(note).to_be_visible()
            denominators.append(int(re.search(r"3連単 \d+/(\d+)", note.inner_text()).group(1)))
        assert denominators[0] == denominators[1], (width, denominators)
        expect(comparison.locator(".ochap-score-empty").filter(has_text="Gemi兄")).to_have_count(0)
        expect(notes.filter(has_text="正式バックチェックとは別集計です。")).to_be_visible()
        assert comparison.evaluate("document.documentElement.scrollWidth <= innerWidth")
        comparison.close()
    print("PASS: 11/19 public SHA reference scorecard at 390px and 1280px")

    # Freeze browser time around a real archived deadline; never depend on CI wall time.
    from datetime import datetime, timedelta, timezone
    probe = browser.new_page(timezone_id="Asia/Tokyo")
    probe.goto(url + "2026-11-16")
    expect(probe.locator("#cards .special-badges")).to_have_count(12)
    schedule = probe.locator('#cards > article[id][data-deadline]').evaluate_all("""articles => articles.map(a => ({
      id:a.id, deadline:a.dataset.deadline, special:!!a.querySelector('.special-badges')
    }))""")
    expect(probe.locator("#ochap-closing-soon")).to_have_count(0)
    probe.close()
    assert schedule, "Published deadline fixture is empty"
    parsed = [(r["id"], datetime.fromisoformat(r["deadline"]), r["special"]) for r in schedule]
    target = min(d for _,d,special in parsed if special)
    now = target - timedelta(minutes=5)
    expected = sorted([(rid,d) for rid,d,_ in parsed if now < d <= now+timedelta(minutes=15)],
                      key=lambda row:(row[1],tuple(map(int,re.findall(r"\d+",row[0])))))
    assert expected
    live = browser.new_page(viewport={"width":320,"height":844},is_mobile=True,has_touch=True,timezone_id="Asia/Tokyo")
    live.clock.install(time=now)
    live.goto(url+"2026-11-16")
    strip=live.locator("#ochap-closing-soon")
    expect(strip).to_be_visible()
    buttons=strip.locator("button[data-race-id]")
    expect(buttons).to_have_count(len(expected))
    assert buttons.evaluate_all("(buttons)=>buttons.map(b=>b.dataset.raceId)")==[rid for rid,_ in expected]
    expect(strip.get_by_text(re.compile(r"スーパー鉄板|特選")).first).to_be_attached()
    assert live.evaluate("document.documentElement.scrollWidth <= innerWidth")
    rid=expected[0][0]
    buttons.first.click()
    expect(live.locator("#"+rid)).to_be_visible()
    assert live.evaluate("location.hash")== "#"+rid
    live.get_by_role("button",name="特選レース",exact=True).click()
    expect(strip).not_to_be_visible()
    live.get_by_role("button",name="予想",exact=True).click()
    expect(strip).to_be_visible()
    live.clock.set_system_time(max(d for _,d,_ in parsed)+timedelta(seconds=1))
    live.clock.run_for(16000)
    expect(strip).not_to_be_visible()
    live.close()
    print("PASS: closing-soon deadline ordering, special labels, 320px width, navigation, tab visibility, expiry and archive exclusion")

    # Existing race links are still the same navigation, now annotated per actual venue.
    import json
    navpage=browser.new_page(viewport={"width":320,"height":844},is_mobile=True,has_touch=True,timezone_id="Asia/Tokyo")
    navpage.goto(url+"2026-11-16")
    nav=navpage.locator(".race-links")
    links=nav.locator("a[data-jump-race]")
    expect(links).to_have_count(12)
    expect(links.locator(".ochap-race-status-text")).to_have_count(12)
    caption=nav.locator("#ochap-race-status-caption")
    expect(caption).to_contain_text("全国表示中・番号の移動先")
    venue=navpage.locator("#venue")
    archive=json.loads((ROOT/"data/public-results/2026-11-16.json").read_text())
    venue_rows=[r for r in archive["races"] if r["venue_code"]==18]
    assert venue_rows
    venue.select_option("18")
    expect(caption).to_contain_text("徳山｜レース状況")
    expect(caption).to_contain_text("的中＝記者の3連単的中")
    for row in venue_rows:
        status=links.filter(has=navpage.locator(".ochap-race-status-number",has_text=re.compile(rf"^{row['race_no']}R(?: |$)")))
        expect(status).to_have_count(1)
        allowed=["確定","的中"] if row["official_confirmed"] else ["速報","速報的中"]
        expect(status.locator(".ochap-race-status-text")).to_have_text(re.compile("^("+"|".join(allowed)+")$"))
    expect(navpage.locator("#cards .special-badges")).to_have_count(12)
    tagged=navpage.locator("#cards > article:has(.special-badges)").first
    code=tagged.get_attribute("data-venue")
    race=tagged.get_attribute("data-race")
    venue.select_option(code)
    taggedlink=nav.locator(f'a[data-jump-race="{race}"]')
    expect(taggedlink).to_have_attribute("aria-label",re.compile("スーパー鉄板|鉄板|特選"))
    taggedlink.click()
    expect(tagged).to_be_visible()
    assert navpage.evaluate("document.documentElement.scrollWidth <= innerWidth")
    navpage.get_by_role("button",name="特選レース",exact=True).click()
    expect(caption).not_to_be_visible()
    navpage.get_by_role("button",name="予想",exact=True).click()
    expect(caption).to_be_visible()
    navpage.locator("#reset").click()
    expect(caption).to_contain_text("全国表示中・番号の移動先")
    navpage.close()
    print("PASS: race-number result and special marks, venue selection, navigation, 320px width and tab scope")

    # The copy menu must work even with closed editorial folds and the other reporter active.
    copy_page=browser.new_page(viewport={"width":320,"height":844},is_mobile=True,has_touch=True,timezone_id="Asia/Tokyo")
    copy_page.add_init_script("""Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      writeText:async text=>{window.__copiedForecast=text}
    }});""")
    copy_page.goto(url+"2026-11-16")
    race=copy_page.locator("#v18-r1")
    expect(race).to_be_visible()
    expect(race.locator(".ochap-gemi-pane .picks")).to_have_count(0)
    menu=race.locator(".ochap-copy-menu")
    expect(menu).to_have_count(1)
    before=race.locator(".copy details[data-rich-key$=':notes']").get_attribute("open")
    menu.locator("summary").click()
    expect(race.locator(".ochap-gemi-pane .picks")).to_be_attached()
    o=menu.get_by_role("button",name="お茶Pをコピー",exact=True)
    g=menu.get_by_role("button",name="Gemi兄をコピー",exact=True)
    both=menu.get_by_role("button",name="両記者をコピー",exact=True)
    expect(o).to_be_enabled()
    expect(g).to_be_enabled()
    expect(both).to_be_enabled()
    o.click()
    expect(menu.locator("[role=status]")).to_have_text("コピーしました")
    otext=copy_page.evaluate("window.__copiedForecast")
    assert "2026-11-16" in otext and "徳山 1R" in otext and "【お茶P記者】" in otext
    assert "【Gemi兄記者】" not in otext and "本線" in otext and "逆張り" in otext and "舟券ナビ" in otext
    assert "全6艇の比較" in otext and "逃げ成立" in otext
    assert "詳細を読み込み中" not in otext and "出走表・コース成績" not in otext
    assert race.locator(".copy details[data-rich-key$=':notes']").get_attribute("open")==before
    g.click()
    gtext=copy_page.evaluate("window.__copiedForecast")
    assert "【Gemi兄記者】" in gtext and "【お茶P記者】" not in gtext and "本線" in gtext
    assert "逃げ成立" in gtext and "ST詳細" in gtext and "解説未登録" not in gtext
    both.click()
    combined=copy_page.evaluate("window.__copiedForecast")
    assert combined==otext+"\n\n"+"【Gemi兄記者】"+gtext.split("【Gemi兄記者】",1)[1]
    assert race.get_attribute("data-ochap-reporter-active") in (None,"ocha")
    race.locator(".ochap-report-tabs button").nth(1).click()
    expect(race).to_have_attribute("data-ochap-reporter-active","gemi")
    o.click()
    assert copy_page.evaluate("window.__copiedForecast")==otext
    assert copy_page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    copy_page.close()
    print("PASS: reporter-specific and combined copy, original editorial folds, attribution, unchanged tab, 320px width")

    # The requested date can be unavailable. Keep the existing fallback but label it.
    missing=browser.new_page(viewport={"width":320,"height":844},is_mobile=True,has_touch=True,timezone_id="Asia/Tokyo")
    missing.goto(url+"2099-12-31")
    notice=missing.locator("#ochap-missing-edition-notice")
    expect(notice).to_be_visible()
    actual=missing.evaluate("window.__OCHAP_SELECTED_DATE__")
    assert actual==missing.evaluate("window.__OCHAP_ISSUE_INDEX__.default_date")
    expect(notice).to_have_text("2099/12/31号は未掲載です。新聞は最新号（"+actual.replace("-","/")+"）を表示しています。")
    expect(missing.locator("#ochap-issue-date")).to_have_value(actual)
    assert missing.evaluate("document.documentElement.scrollWidth <= innerWidth")
    missing.get_by_role("button",name="表示中の新聞を更新").click()
    expect(missing.locator("#ochap-issue-date")).to_have_value(actual)
    expect(notice).to_have_count(0)
    assert missing.evaluate("new URL(location.href).searchParams.get('date')")==actual
    missing.locator("#ochap-issue-date").select_option("2026-11-16")
    expect(missing.locator("#ochap-issue-date")).to_have_value("2026-11-16")
    expect(missing.locator("#v18-r1")).to_be_visible()
    expect(notice).to_have_count(0)
    missing.goto(url+"2026-02-30")
    expect(notice).to_contain_text("指定された発行日の新聞は見つかりません。")
    missing.goto(url+"%3Cimg%20src%3Dx%3E")
    expect(notice).to_contain_text("指定された発行日の新聞は見つかりません。")
    expect(notice.locator("img")).to_have_count(0)
    missing.goto(url.split("?")[0])
    expect(missing.locator("#ochap-issue-date")).to_have_value(actual)
    expect(notice).to_have_count(0)
    missing.close()
    print("PASS: unavailable edition notice, latest fallback, refresh, valid archive, malformed query, default edition and 320px width")


    # The old 11/01 edition has no data-deadline attributes; read its printed JST times.
    legacy=browser.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,timezone_id="Asia/Tokyo")
    legacy.goto(url+"2026-11-01")
    expect(legacy.locator('main > article[id^="v"]')).to_have_count(168, timeout=15000)
    rows=json.loads((ROOT/"data/public-results/2026-11-01.json").read_text())["races"]
    official=[r for r in rows if r.get("official_confirmed") is True]
    assert len(official)==42
    expect(legacy.locator("article[id][data-deadline]")).to_have_count(0)
    expect(legacy.locator("article[id] > .race-head > .ochap-header-result").filter(has_text="確定 3連単")).to_have_count(len(official))
    for row in official:
        result=legacy.locator(f"#v{row['venue_code']}-r{row['race_no']} > .race-head > .ochap-header-result")
        expect(result).to_contain_text("確定 3連単")
        expect(result).to_contain_text(f"{row['trifecta_payout_yen']:,}円")
    legacy.close()
    print("PASS: 11/01 legacy header deadline and 42 official result headers; no archive mutation")

    # Isolated browser injection: promoted list evidence never touches published files.
    promoted=browser.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,timezone_id="Asia/Tokyo")
    day="2026-12-06"
    bulletin=json.loads((ROOT/f"data/public-results/{day}.json").read_text())
    row=next(r for r in bulletin["races"] if r["venue_code"]==7 and r["race_no"]==7)
    proof={k:row[k] for k in ("race_no","order","method","trifecta_payout_yen","exacta_payout_yen","refund_boats")}
    row.update(official_confirmed=True,result_status="CONFIRMED_OFFICIAL_PUBLIC",
        official_confirmation_kind="official_result_list_v1",
        official_result_source_ref="https://www.boatrace.jp/owpc/pc/race/resultlist?hd=20261206&jcd=07",
        official_html_sha256="a"*64,source_confirmed_at_jst=day+"T21:09:00+09:00",
        official_list_evidence=proof)
    bulletin["checked_at_jst"]=day+"T21:10:00+09:00"
    promoted.route("**/data/public-results/2026-12-06.json*",lambda route:route.fulfill(json=bulletin))
    promoted.goto(url+day)
    expect(promoted.locator("#v7-r7 > .race-head > .ochap-header-result")).to_contain_text("確定 3連単",timeout=20000)
    expect(promoted.locator("#v7-r8 > .race-head > .ochap-header-result")).to_contain_text("速報 3連単")
    expect(promoted.locator("#v22-r12 > .race-head > .ochap-header-result")).to_contain_text("開催中止")
    expect(promoted.locator("#v7-r7 .ochap-settle-kind")).to_have_text("公式確定",timeout=15000)
    promoted.close()
    print("PASS: injected list-confirmed header and detail, adjacent provisional row, official cancellation")
