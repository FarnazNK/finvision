"""Local Chromium user journeys. No account, market API keys or paid services."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import os

base = os.environ.get("UI_BASE_URL", "http://127.0.0.1:4173")
out = Path("ui-artifacts")
out.mkdir(exist_ok=True)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch()
    # Independent FX journey first, so unrelated drawer failures cannot skip it.
    fx = browser.new_page(viewport={"width": 390, "height": 900}, reduced_motion="reduce")
    fx.route("https://**/*", lambda route: route.abort())

    def fx_fixture(route):
        from urllib.parse import urlparse, parse_qs
        symbol = parse_qs(urlparse(route.request.url).query)["series"][0]
        labels = {"FXUSDCAD": ("USD/CAD", "USD", 1.4), "FXEURCAD": ("EUR/CAD", "EUR", 1.5), "FXGBPCAD": ("GBP/CAD", "GBP", 1.8)}
        if symbol not in labels:
            return route.fulfill(status=503)
        label, currency, value = labels[symbol]
        route.fulfill(json={"series":symbol,"label":label,"source":"Bank of Canada",
            "sourceUrl":"https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/",
            "unit":"CAD per "+currency,"frequency":"daily","fetchedAt":"2025-02-03T20:00:00Z",
            "missing":0,"asOf":"2025-02-03","ageDays":0,"freshness":"recent","origin":"archive",
            "lastAttempt":"2025-02-03T20:00:00Z","lastStatus":"success",
            "observations":[{"date":"2025-01-01","value":value-0.1},{"date":"2025-02-03","value":value}]})

    fx.route("**/api/markets/dataset?*", fx_fixture)
    fx.goto(base + "/markets?tab=fx")
    expect(fx.get_by_role("heading", name="Published FX explorer")).to_be_visible()
    expect(fx.get_by_test_id("published-fx-rate")).to_have_text("1.4000")
    fx.get_by_label("FX pair", exact=True).select_option("FXEURCAD")
    expect(fx.get_by_test_id("published-fx-rate")).to_have_text("1.5000")
    fx.get_by_label("Compare FX pair", exact=True).select_option("FXUSDCAD")
    expect(fx.get_by_text("Indexed to 100 on shared dates", exact=True)).to_be_visible()
    fx.get_by_role("button", name="1M", exact=True).click()
    expect(fx.get_by_role("button", name="1M", exact=True)).to_have_attribute("aria-pressed", "true")
    expect(fx.get_by_role("button", name="Export published CSV")).to_be_enabled()
    assert fx.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "FX mobile overflow"
    fx.screenshot(path=str(out / "published-fx.png"), full_page=True, animations="disabled")
    fx.close()
    account = browser.new_page(viewport={"width": 390, "height": 900})
    account.route("https://**/*", lambda route: route.abort())
    account.route("**/api/auth/login", lambda route: route.fulfill(json={"accessToken":"fixture-token","tokenType":"bearer"}))
    account.route("**/api/auth/me", lambda route: route.fulfill(json={"id":1,"email":"demo@example.com"}))
    def holdings_fixture(route):
        if route.request.method == "POST":
            assert route.request.headers.get("authorization") == "Bearer fixture-token"
            route.fulfill(status=201,json={"id":2,**route.request.post_data_json})
        else:
            route.fulfill(json=[])
    account.route("**/api/portfolio/holdings", holdings_fixture)
    def holding_fixture(route):
        assert route.request.headers.get("authorization") == "Bearer fixture-token"
        if route.request.method == "PUT":
            route.fulfill(json={"id":2,**route.request.post_data_json})
        else:
            assert route.request.method == "DELETE"
            route.fulfill(status=204)
    account.route("**/api/portfolio/holdings/2", holding_fixture)
    account.goto(base + "/auth")
    account.get_by_label("Email",exact=True).fill("demo@example.com")
    account.get_by_label("Password",exact=True).fill("fixture-password")
    account.get_by_role("button",name="Sign in",exact=True).click()
    expect(account.get_by_role("heading",name="Saved holdings")).to_be_visible()
    expect(account.get_by_text("No saved holdings yet.",exact=False)).to_be_visible()
    account.get_by_label("Symbol",exact=True).fill("AAPL")
    account.get_by_label("Name",exact=True).fill("Apple")
    account.get_by_label("Quantity",exact=True).fill("2")
    account.get_by_label("Cost per unit (USD)").fill("100")
    account.get_by_role("button",name="Save holding").click()
    expect(account.get_by_role("cell",name="AAPL",exact=True)).to_be_visible()
    account.get_by_role("button",name="Edit AAPL").click()
    account.get_by_label("Quantity",exact=True).fill("3")
    account.get_by_role("button",name="Save changes").click()
    expect(account.get_by_role("cell",name="3",exact=True)).to_be_visible()
    account.get_by_role("button",name="Delete AAPL",exact=True).click()
    account.get_by_role("button",name="Confirm delete AAPL").click()
    expect(account.get_by_text("No saved holdings yet.",exact=False)).to_be_visible()
    account.get_by_role("button",name="Sign out").click()
    expect(account.get_by_role("heading",name="Welcome back")).to_be_visible()
    account.close()
    for width in (320, 390, 768, 1024, 1440, 1920):
        page = browser.new_page(viewport={"width": width, "height": 900}, reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        # Do not send demo requests to an external backend in the browser test.
        page.route("https://**/*", lambda route: route.abort())
        page.goto(base + "/app")
        expect(page.get_by_role("heading", name="Portfolio overview")).to_be_visible()
        expect(page.locator("main").get_by_text("Sample portfolio", exact=False).first).to_be_visible()
        assert page.get_by_role("button", name="Pause simulated price updates").count() == 0
        if width < 768:
            menu = page.get_by_role("button", name="Open navigation")
            drawer = page.get_by_role("dialog", name="Navigation menu")
            expect(menu).to_be_visible()
            expect(drawer).not_to_be_visible()
            metrics = page.locator('[aria-label="Portfolio metrics"] > section')
            assert metrics.count() == 4
            assert abs(metrics.nth(0).bounding_box()["y"] - metrics.nth(1).bounding_box()["y"]) < 2
            menu.click()
            expect(drawer).to_be_visible()
            assert drawer.bounding_box()["x"] <= 1, "Drawer must open on left"
            assert drawer.bounding_box()["width"] < width
            expect(drawer.get_by_role("link", name="Overview")).to_have_attribute("aria-current", "page")
            expect(drawer.get_by_role("link", name="System status")).to_be_visible()
            page.screenshot(path=str(out / f"mobile-sidebar-{width}.png"), animations="disabled")
            page.keyboard.press("Escape")
            expect(drawer).not_to_be_visible()
            expect(menu).to_be_focused()
            menu.click()
            drawer.get_by_role("link", name="Holdings", exact=True).click()
            expect(page).to_have_url(base + "/holdings")
            # Wait for the Holdings render itself; the URL changes before the route transition commits.
            expect(page.locator("main h1")).to_contain_text("positions")
            expect(drawer).not_to_be_visible()
            menu.click()
            expect(drawer).to_be_visible()
            drawer.get_by_role("link", name="Overview", exact=True).click()
            expect(page.get_by_role("heading", name="Portfolio overview")).to_be_visible()
            expect(drawer).not_to_be_visible()
            page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
            expect(menu).to_be_visible()
            assert page.locator("main section").last.bounding_box()["y"] + page.locator("main section").last.bounding_box()["height"] <= 900
            page.evaluate("window.scrollTo(0, 0)")
            page.screenshot(path=str(out / f"mobile-first-screen-{width}.png"), animations="disabled")
        for mode in ("light", "dark"):
            toggle = page.get_by_role("button", name=f"Switch to {mode} mode")
            if toggle.count():
                toggle.click()
            group = page.get_by_role("radiogroup", name="Time range")
            expect(group).to_be_visible()
            week = group.get_by_role("radio", name="1 week")
            week.click()
            expect(week).to_have_attribute("aria-checked", "true")
            week.press("ArrowRight")
            expect(group.get_by_role("radio", name="1 month")).to_have_attribute("aria-checked", "true")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Horizontal overflow: {width}/{mode}"
            assert page.locator("svg filter[id*=Glow]").count() == 0
            page.evaluate("window.scrollTo(0, 0)")
            page.screenshot(path=str(out / f"overview-{width}-{mode}.png"), full_page=True, animations="disabled")
        for path in ("/holdings", "/markets", "/transactions", "/watchlist", "/portfolio-lab", "/research", "/system-health"):
            page.goto(base + path)
            expect(page.locator("main h1").first).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Horizontal overflow: {width}/{path}"
        # The browser test uses synthetic health responses, never a provider or account.
        page.route("**/api/markets/data-health", lambda route: route.fulfill(json={
            "archiveConfigured": True,
            "series": [{"series": "FXUSDCAD", "label": "Synthetic USD/CAD health fixture",
                        "status": "failed", "lastAttempt": "2025-12-31T12:00:00Z",
                        "asOf": "2025-12-30", "count": 12, "missing": 1}]
        }))
        page.route("**/health", lambda route: route.fulfill(json={"status": "ok"}))
        page.goto(base + "/system-health")
        page.get_by_role("button", name="Refresh", exact=True).click()
        expect(page.get_by_text("Synthetic USD/CAD health fixture")).to_be_visible()
        expect(page.get_by_text("Responded", exact=True)).to_be_visible()
        expect(page.get_by_text("failed", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Health overflow: {width}"
        page.evaluate("window.scrollTo(0, 0)")
        page.screenshot(path=str(out / f"system-health-{width}.png"), full_page=True, animations="disabled")
        page.goto(base + "/markets")
        expect(page.get_by_role("heading", name="Market Explorer", exact=True)).to_be_visible()
        expect(page.get_by_role("heading", name="Show live stock and ETF prices")).to_be_visible()
        assert page.locator("iframe[title^='TradingView']").count() == 0
        page.route("https://www.tradingview-widget.com/**", lambda route: route.abort())
        page.get_by_role("button", name="Show live prices", exact=True).click()
        chart = page.locator("iframe[title='TradingView stock chart']")
        expect(chart).to_be_attached()
        page.evaluate("window.__tvChart = document.querySelector(\"iframe[title='TradingView stock chart']\")")
        page.locator("#stock-explorer-symbol").select_option("NASDAQ:MSFT")
        expect(page.get_by_role("heading", name="Microsoft Corporation (MSFT)")).to_be_visible()
        assert "MSFT" in chart.get_attribute("src")
        # Only the URL hash changes between symbols, so the frame must be replaced to load the new widget.
        assert page.evaluate("document.querySelector(\"iframe[title='TradingView stock chart']\") !== window.__tvChart")
        page.get_by_role("button", name="Turn off live prices", exact=True).click()
        assert page.locator("iframe[title^='TradingView']").count() == 0
        assert page.get_by_role("tab", name="Demo prices").count() == 0
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Market explorer overflow: {width}"
        assert page.locator("iframe[title='TradingView stock chart']").count() == 0
        page.evaluate("window.scrollTo(0, 0)")
        page.screenshot(path=str(out / f"market-explorer-{width}.png"), full_page=True, animations="disabled")
        page.goto(base + "/research")
        expect(page.get_by_role("heading", name="AI Research Analyst", level=1)).to_be_visible()
        page.screenshot(path=str(out / f"research-{width}.png"), full_page=True, animations="disabled")
        page.goto(base + "/portfolio-lab")
        expect(page.get_by_role("heading", name="Portfolio Lab", level=1)).to_be_visible()
        page.get_by_label("Portfolio name", exact=True).fill("Browser model")
        page.get_by_role("button", name="Save changes").click()
        expect(page.get_by_text("Saved locally in this browser.")).to_be_visible()
        page.reload()
        page.get_by_label("Saved portfolios").select_option(label="Browser model")
        expect(page.get_by_label("Portfolio name", exact=True)).to_have_value("Browser model")
        page.get_by_label("AAPL weight (%)").fill("31")
        expect(page.get_by_role("button", name="Run backtest")).to_be_disabled()
        page.get_by_label("AAPL weight (%)").fill("30")
        page.get_by_role("button", name="Duplicate", exact=True).click()
        expect(page.get_by_label("Portfolio name", exact=True)).to_have_value("Browser model copy")
        page.get_by_role("button", name="Delete saved portfolio").click()
        page.get_by_label("Asset to add").select_option("VXUS")
        page.get_by_role("button", name="Add asset", exact=True).click()
        expect(page.get_by_label("VXUS weight (%)")).to_have_value("0")
        page.get_by_role("button", name="Remove VXUS").click()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Portfolio editor overflow: {width}"
        page.get_by_role("button", name="Reset sample").click()
        page.evaluate("window.scrollTo(0, 0)")
        page.screenshot(path=str(out / f"portfolio-lab-{width}.png"), full_page=True, animations="disabled")
        page.goto(base + "/transactions")
        filters = page.get_by_role("radiogroup", name="Filter by type")
        expect(filters).to_be_visible()
        fees = filters.get_by_role("radio", name="Fees")
        fees.click()
        expect(fees).to_have_attribute("aria-checked", "true")
        filters.get_by_role("radio", name="All").click()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Transaction filter overflow: {width}"
        page.goto(base + "/watchlist")
        # Assert consent gating and fixed provider wiring without a network dependency.
        page.route("https://www.tradingview-widget.com/**", lambda route: route.abort())
        assert page.locator("iframe[title^='TradingView quote for']").count() == 0
        page.get_by_role("button", name="Load market quotes").click()
        expect(page.locator("iframe[title='TradingView quote for NVDA']")).to_be_attached()
        assert "NASDAQ%3ANVDA" in page.locator("iframe[title='TradingView quote for NVDA']").get_attribute("src")
        page.get_by_role("button", name="Hide market quotes").click()
        assert page.locator("iframe[title^='TradingView quote for']").count() == 0
        page.get_by_role("textbox", name="Symbol", exact=True).fill("ZZTEST")
        page.get_by_role("textbox", name="Name (optional)").fill("Browser regression test security")
        page.get_by_role("button", name="Add to watchlist").click()
        remove = page.get_by_role("button", name="Remove ZZTEST from watchlist")
        expect(remove).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Watchlist form overflow: {width}"
        remove.click()
        expect(remove).to_have_count(0)
        assert not errors, errors
        page.close()
    browser.close()
print("Browser journeys passed")
