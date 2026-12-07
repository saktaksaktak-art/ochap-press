#!/usr/bin/env python3
"""Verify the published-reader entry point with real browser history."""

import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
ISSUE = "?date=2026-12-07"
HISTORY_KEY = "ochapReaderHistoryV1"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def select_with_keyboard(page, selector, value):
    picker = page.locator(selector)
    current, target = picker.evaluate(
        "(el, value) => [el.selectedIndex, [...el.options].findIndex(o => o.value === value)]",
        value,
    )
    assert target >= 0, (selector, value)
    key = "ArrowDown" if target > current else "ArrowUp"
    for _ in range(abs(target - current)):
        picker.press(key)
    expect(picker).to_have_value(value)


def selection(page, venue, race, reporter=None, date="2026-12-07"):
    expect(page.locator("#ochap-issue-date")).to_have_value(date)
    expect(page.locator("#venue")).to_have_value(venue)
    expect(page.locator("#race")).to_have_value(race)
    if reporter:
        card = page.locator(f"#v{venue}-r{race}")
        expect(card).to_be_visible()
        expect(card.locator(".ochap-report-tabs button[aria-pressed=true]")).to_contain_text(reporter)


def entry(page, venue, race, reporter, hash_value="", date="2026-12-07"):
    expected = {"date": date, "venue": venue, "race": race, "reporter": reporter, "hash": hash_value}
    page.wait_for_function(
        "([key, expected]) => Object.keys(expected).every(k => history.state?.[key]?.[k] === expected[k])",
        arg=[HISTORY_KEY, expected],
    )


def test_digest_links(page, base):
    page.goto(base + ISSUE)
    page.locator("#digestBtn").click()
    select_with_keyboard(page, "#race", "7")
    entry(page, "all", "7", None)
    page.locator('#digest a.racejump[href="#v7-r7"]').click()
    selection(page, "7", "7", "お茶P")
    entry(page, "7", "7", "ocha", "#v7-r7")
    page.locator("#v7-r7 .ochap-report-tabs button").filter(has_text="Gemi兄").click()
    entry(page, "7", "7", "gemi", "#v7-r7")
    page.go_back()
    selection(page, "all", "7")
    entry(page, "all", "7", None)
    page.go_forward()
    selection(page, "7", "7", "Gemi兄")
    entry(page, "7", "7", "gemi", "#v7-r7")


def test_individual_digest_link(page, base):
    page.goto(base + ISSUE)
    page.locator("#cardsBtn").click()
    select_with_keyboard(page, "#venue", "15")
    select_with_keyboard(page, "#race", "7")
    page.locator("#v15-r7 .ochap-report-tabs button").filter(has_text="Gemi兄").click()
    entry(page, "15", "7", "gemi")
    page.locator("#digestBtn").click()
    page.locator('#digest a.racejump[href="#v15-r7"]').click()
    entry(page, "15", "7", "gemi", "#v15-r7")
    page.go_back()
    selection(page, "15", "7", "Gemi兄")
    entry(page, "15", "7", "gemi")


def test_direct_link(page, base):
    page.goto(base)
    page.locator("#cardsBtn").click()
    select_with_keyboard(page, "#venue", "15")
    select_with_keyboard(page, "#race", "7")
    page.locator("#v15-r7 .ochap-report-tabs button").filter(has_text="Gemi兄").click()
    page.wait_for_function("""() => {
        const saved = JSON.parse(localStorage.getItem('ochap.reader.last-race.v1') || 'null');
        return saved?.venue === '15' && saved?.race === 7 && saved?.reporter === 'gemi';
    }""")
    page.goto(base + ISSUE + "#v7-r10")
    selection(page, "7", "10", "お茶P")
    entry(page, "7", "10", "ocha", "#v7-r10")
    expect(page.locator("#v7-r10")).to_be_in_viewport()
    page.locator("#v7-r10 .ochap-report-tabs button").filter(has_text="Gemi兄").click()
    entry(page, "7", "10", "gemi", "#v7-r10")
    page.reload()
    selection(page, "7", "10", "Gemi兄")
    entry(page, "7", "10", "gemi", "#v7-r10")
    expect(page.locator("#v7-r10")).to_be_in_viewport()


def test_explicit_reset_from_link(page, base):
    page.goto(base + ISSUE + "#v7-r10")
    selection(page, "7", "10", "お茶P")
    page.locator("#reset").click()
    selection(page, "all", "all")
    entry(page, "all", "all", None)
    page.reload()
    selection(page, "all", "all")
    entry(page, "all", "all", None)


def test_saved_race_in_view_after_reload(page, base):
    page.set_viewport_size({"width": 390, "height": 850})
    page.goto(base + "?date=2026-12-06")
    page.locator("#venue").select_option("23")
    page.locator("#race").select_option("7")
    card = page.locator("#v23-r7")
    expect(card).to_be_visible()
    card.locator(".ochap-report-tabs button").filter(has_text="Gemi兄").click()
    entry(page, "23", "7", "gemi", date="2026-12-06")
    page.reload()
    selection(page, "23", "7", "Gemi兄", date="2026-12-06")
    entry(page, "23", "7", "gemi", date="2026-12-06")
    expect(card).to_be_in_viewport()
    print(json.dumps(card.evaluate("""card => ({
        target: card.id, top: card.getBoundingClientRect().top,
        viewport: [innerWidth, innerHeight], scrollY
    })""")), flush=True)


def test_existing_state(page, base):
    page.goto(base + ISSUE + "#v7-r10")
    selection(page, "7", "10", "お茶P")
    page.evaluate("history.replaceState({...history.state, no14Verification: {preserve: true}}, '')")
    page.locator('#ochap-public-roles [data-view="results"]').click()
    expect(page.locator('#ochap-public-roles [data-view="results"]')).to_have_attribute("aria-pressed", "true")
    assert page.evaluate("history.state?.no14Verification?.preserve") is True
    page.locator('#ochap-public-roles [data-view="forecast"]').click()
    selection(page, "7", "10", "お茶P")
    assert page.evaluate("history.state?.no14Verification?.preserve") is True
    page.reload()
    selection(page, "7", "10", "お茶P")
    assert page.evaluate("history.state?.no14Verification?.preserve") is True


def test_edition_traversal(page, base):
    page.goto(base)
    page.locator("#cardsBtn").click()
    select_with_keyboard(page, "#venue", "15")
    select_with_keyboard(page, "#race", "7")
    page.locator("#v15-r7 .ochap-report-tabs button").filter(has_text="Gemi兄").click()
    entry(page, "15", "7", "gemi")
    page.locator("#ochap-issue-date").press("ArrowDown")
    expect(page.locator("#ochap-issue-date")).to_have_value("2026-12-06")
    page.locator("#cardsBtn").click()
    select_with_keyboard(page, "#venue", "2")
    select_with_keyboard(page, "#race", "3")
    entry(page, "2", "3", "ocha", date="2026-12-06")
    page.go_back()
    selection(page, "15", "7", "Gemi兄")
    page.go_forward()
    selection(page, "2", "3", "お茶P", date="2026-12-06")


def main():
    tests = [
        test_digest_links,
        test_individual_digest_link,
        test_direct_link,
        test_explicit_reset_from_link,
        test_saved_race_in_view_after_reload,
        test_existing_state,
        test_edition_traversal,
    ]
    handler = partial(QuietHandler, directory=str(ROOT))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/"
        browser = pw.chromium.launch(executable_path=os.environ.get("OCHAP_TEST_CHROMIUM"))
        print(json.dumps({"browser": browser.version, "viewport": [393, 852]}), flush=True)
        for test in tests:
            context = browser.new_context(viewport={"width": 393, "height": 852}, timezone_id="Asia/Tokyo")
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            try:
                test(page, base)
                assert not errors, errors
                print(f"PASS {test.__name__}", flush=True)
            finally:
                context.close()
        browser.close()


if __name__ == "__main__":
    main()
