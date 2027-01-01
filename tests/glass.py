"""Liquid Glass smoke test for the local demo. Run with python tests/glass.py."""
from playwright.sync_api import expect, sync_playwright

from browser import find_browser


def check(page):
    url = "http://127.0.0.1:3000"
    assert page.request.get(url + "/api/config").json()["demo"]
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(8000)
    page.goto(url)
    root = page.locator("html")

    def action(key):
        page.locator(f'[data-action="{key}"]:visible').first.click()

    def fits():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")

    action("demo:teacher")
    expect(page.locator(".hero-banner")).to_be_visible()
    expect(page.locator("#pome-lens")).to_have_count(1)
    for width, height in [(360, 800), (390, 844), (600, 960), (800, 1280), (1280, 800)]:
        page.set_viewport_size(dict(width=width, height=height))
        fits()
        action("go:news")
        expect(page.locator("#rows")).to_be_visible()
        expect(page.locator('[aria-current="page"]:visible')).to_have_count(1)
        action("go:home")
        expect(page.locator(".hero-banner")).to_be_visible()

    action("go:calendar")
    page.locator(".cal-cell:not(.is-out,.is-selected)").first.click()
    expect(page.locator(".cal-cell.is-selected")).to_have_count(1)
    action("cal-open-ym")
    expect(page.locator("#cal-ym-dialog")).to_be_visible()
    page.keyboard.press("Escape")
    action("go:settings")
    for mode in ["dark", "light"]:
        action("set-mode:" + mode)
        expect(root).to_have_attribute("data-mode", mode)
        for theme in ["ink", "amber", "pine", "modu", "tianshan", "burgundy"]:
            action("set-theme:" + theme)
            expect(root).to_have_attribute("data-theme", theme)
            fits()

    action("go:settings/features")
    action("toggle-transparency")
    expect(page.locator(".topbar")).to_have_css("backdrop-filter", "none")
    action("toggle-motion")
    action("toggle-glass")
    page.reload()
    for key, value in [("glass", "off"), ("transparency", "reduce"), ("motion", "reduce")]:
        expect(root).to_have_attribute("data-" + key, value)
    expect(page.locator("#pome-lens")).to_have_count(0)
    action("reset-feature-switches")
    expect(page.locator("#pome-lens")).to_have_count(1)
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=find_browser())
        try:
            check(browser.new_page())
            print("Liquid Glass smoke test passed.")
        finally:
            browser.close()
