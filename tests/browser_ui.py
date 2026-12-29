"""Local Chromium user journeys. No account, market API keys or paid services."""
from datetime import date, timedelta
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import json
import math
import os

base = os.environ.get("UI_BASE_URL", "http://127.0.0.1:4173")
out = Path("ui-artifacts")
out.mkdir(exist_ok=True)

CODES = "USD EUR GBP JPY CHF AUD NZD CNY HKD MXN INR SGD KRW SEK NOK BRL ZAR TRY".split()


def valet_fixture(route):
    """A made-up year of rates in the Bank of Canada's format. USD ends at 1.4."""
    last = date.today()
    days = [d for d in (last - timedelta(days=n) for n in range(370, -1, -1)) if d.weekday() < 5]
    route.fulfill(json={"observations": [{"d": d.isoformat(), **{f"FX{code}CAD": {
        "v": f"{(0.01 if code == 'JPY' else 1.4 + i / 10) * (1 + 0.02 * math.sin((len(days) - 1 - n) / 9)):.6f}"} for i, code in enumerate(CODES)}}
        for n, d in enumerate(days)]})


def q_output(rows):
    """What crosscheck.q should print, worked out separately from the page."""
    out = []
    for code in CODES:
        x = [float(rate) for cur, _, rate in rows if cur == code]
        r = [b / a - 1 for a, b in zip(x, x[1:])]
        mean = sum(r) / len(r)
        out.append({"cur": code, "n": len(r), "vol": math.sqrt(252 * sum((v - mean) ** 2 for v in r) / (len(r) - 1)),
                    "drop": max(1 - v / max(x[:i + 1]) for i, v in enumerate(x)),
                    "rise": max(v / min(x[:i + 1]) - 1 for i, v in enumerate(x))})
    return json.dumps(out)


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
            "observations":[{"date":"2025-01-03","value":value-0.1},{"date":"2025-02-03","value":value}]})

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
    for width in (320, 390, 768, 1024, 1440, 1920):
        page = browser.new_page(viewport={"width": width, "height": 900}, reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        # Do not send demo requests to an external backend in the browser test.
        page.route("https://**/*", lambda route: route.abort())
        page.goto(base + "/")
        expect(page.get_by_role("heading", name="Which bill would leave you short?", level=1)).to_be_visible()
        assert page.get_by_role("button", name="Pause simulated price updates").count() == 0
        if width < 768:
            menu = page.get_by_role("button", name="Open navigation")
            drawer = page.get_by_role("dialog", name="Navigation menu")
            expect(menu).to_be_visible()
            expect(drawer).not_to_be_visible()
            menu.click()
            expect(drawer).to_be_visible()
            assert drawer.bounding_box()["x"] <= 1, "Drawer must open on left"
            assert drawer.bounding_box()["width"] < width
            expect(drawer.get_by_role("link", name="Calculator")).to_have_attribute("aria-current", "page")
            expect(drawer.get_by_role("link", name="System Health")).to_be_visible()
            page.screenshot(path=str(out / f"mobile-sidebar-{width}.png"), animations="disabled")
            page.keyboard.press("Escape")
            expect(drawer).not_to_be_visible()
            expect(menu).to_be_focused()
            menu.click()
            drawer.get_by_role("link", name="Quant Lab", exact=True).click()
            expect(page).to_have_url(base + "/portfolio-lab")
            expect(page.get_by_role("heading", name="Quant Lab", level=1)).to_be_visible()
            expect(drawer).not_to_be_visible()
            menu.click()
            expect(drawer).to_be_visible()
            drawer.get_by_role("link", name="Calculator", exact=True).click()
            expect(page.get_by_role("heading", name="Which bill would leave you short?", level=1)).to_be_visible()
            expect(drawer).not_to_be_visible()
            page.evaluate("window.scrollTo(0, 0)")
            page.screenshot(path=str(out / f"mobile-first-screen-{width}.png"), animations="disabled")
        for mode in ("light", "dark"):
            toggle = page.get_by_role("button", name=f"Switch to {mode} mode")
            if toggle.count():
                toggle.click()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Horizontal overflow: {width}/{mode}"
            assert page.locator("svg filter[id*=Glow]").count() == 0
            page.evaluate("window.scrollTo(0, 0)")
            page.screenshot(path=str(out / f"workbench-{width}-{mode}.png"), full_page=True, animations="disabled")
        for path in ("/", "/currency-risk", "/how-it-works", "/markets", "/portfolio-lab", "/research", "/system-health"):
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
        page.route("**/api/system/slo", lambda route: route.fulfill(json={"windowDays": 7, "goals": [
            {"key": "success", "name": "Requests answered without a server error", "target": "99% or more",
             "now": "98.65%", "status": "missed"}]}))
        page.route("**/api/system/ai-usage", lambda route: route.fulfill(json={
            "state": "available", "dailyLimit": 500,
            "daily": [{"date": f"2026-01-0{7 - i}", "calls": 12 if i == 0 else 0,
                       "promptTokens": 1000 if i == 0 else 0, "completionTokens": 234 if i == 0 else 0}
                      for i in range(7)]}))
        page.route("**/health", lambda route: route.fulfill(json={"status": "ok"}))
        page.goto(base + "/system-health")
        page.get_by_role("button", name="Refresh", exact=True).click()
        expect(page.get_by_text("Synthetic USD/CAD health fixture")).to_be_visible()
        expect(page.get_by_text("Responded", exact=True)).to_be_visible()
        expect(page.get_by_text("12 of 500", exact=True)).to_be_visible()
        expect(page.get_by_role("row", name="Requests answered without a server error 99% or more 98.65% Missed")).to_be_visible()
        expect(page.get_by_text("1,234", exact=True)).to_be_visible()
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
        # Published rates and answers are fixtures here, never the live API or model.
        asset = lambda change, drop: {"totalReturn": change, "maxDrawdown": drop, "annualizedVolatility": 0.04}
        page.route("**/api/analytics/published-fx-risk?*", lambda route: route.fulfill(json={
            "dataMode": "published", "baseCurrency": "CAD", "dates": ["2025-01-02", "2025-12-31"],
            "risk": {"assets": {"USD/CAD": asset(0.05, -0.03), "EUR/CAD": asset(-0.05, -0.06), "GBP/CAD": asset(-0.01, -0.04)}}}))
        page.route("**/api/markets/dataset?*", fx_fixture)
        for retired in ("/auth", "/account", "/research"):
            page.goto(base + retired)
            expect(page).to_have_url(base + "/")
        assert page.get_by_role("link", name="Sign in").count() == 0
        page.goto(base + "/research")
        expect(page.get_by_role("heading", name="Which bill would leave you short?", level=1)).to_be_visible()
        page.route("https://www.bankofcanada.ca/valet/**", valet_fixture)
        page.goto(base + "/currency-risk")
        expect(page.get_by_role("row", name="JPY Japanese yen")).to_be_visible()
        page.get_by_label("Due in").select_option("1")
        expect(page.get_by_text("You’d be CA$500.00 short.")).to_be_visible()
        page.get_by_label("My budget (CAD)").fill("7600")
        expect(page.get_by_text("You’d have CA$100.00 left.")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Payment overflow: {width}"
        page.screenshot(path=str(out / f"payment-{width}.png"), full_page=True, animations="disabled")
        page.get_by_role("radio", name="I hold money").click()
        expect(page.get_by_text("CA$300.00")).to_be_visible()
        expect(page.get_by_label("Ask about your result")).to_have_count(0)
        expect(page.get_by_role("button", name="Explain my result")).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Risk check overflow: {width}"
        page.evaluate("window.scrollTo(0, 0)")
        page.screenshot(path=str(out / f"risk-check-{width}.png"), full_page=True, animations="disabled")
        page.get_by_role("radio", name="I owe money").click()
        expect(page.get_by_label("My budget (CAD)")).to_have_value("7600")
        expect(page.get_by_label("Due in")).to_have_value("1")
        expect(page.get_by_text("You’d have CA$100.00 left.")).to_be_visible()
        with page.expect_download() as saved:
            page.get_by_role("button", name="boc_rates.csv").click()
        rows = [line.split(",") for line in Path(saved.value.path()).read_text().splitlines()[1:]]
        page.get_by_label("Paste the line q printed").fill(q_output(rows))
        page.get_by_role("button", name="Compare", exact=True).click()
        expect(page.get_by_text("18 of 18 currencies match q.")).to_be_visible()

        page.goto(base + "/")
        page.get_by_role("button", name="Load an example").click()
        expect(page.get_by_role("heading", name="Every bill is covered")).to_be_visible()
        page.get_by_label("Days late", exact=True).fill("7")
        page.get_by_label("Who is late").select_option(label="Maple Ridge Outfitters")
        expect(page.get_by_role("heading", name="Payroll leaves you short")).to_be_visible()
        page.get_by_role("button", name="What if exchange rates rise?").click()
        expect(page.get_by_text("Matched by rules, without AI.")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Calculator overflow: {width}"
        page.screenshot(path=str(out / f"calculator-{width}.png"), full_page=True, animations="disabled")
        page.get_by_role("button", name="Clear all").click()
        today = date.fromisoformat(page.evaluate("new Intl.DateTimeFormat('sv-SE').format(new Date())"))
        csv = (f"reference,type,amount,currency,due_date\nSupplier,bill,5000,USD,{today + timedelta(days=5)}\n"
               f"Unclear,bill,40,,{today}")
        page.locator('input[type="file"]').set_input_files({
            "name": "sample.csv", "mimeType": "text/csv", "buffer": csv.encode()})
        review = page.get_by_role("dialog", name="Check what was read")
        review.get_by_role("button", name="Add this entry").click()
        expect(review.get_by_text("Fill in the currency.")).to_be_visible()
        review.get_by_label("Currency").select_option("CAD")
        review.get_by_role("button", name="Add this entry").click()
        page.get_by_label("In the bank today (CAD)").fill("7100")
        expect(page.get_by_role("heading", name="Every bill is covered")).to_be_visible()
        page.get_by_label("In the bank today (CAD)").fill("7000")
        expect(page.get_by_role("heading", name="Supplier leaves you short")).to_be_visible()
        page.goto(base + "/portfolio-lab")
        expect(page.get_by_role("heading", name="Quant Lab", level=1)).to_be_visible()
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
        assert not errors, errors
        page.close()
    browser.close()
print("Browser journeys passed")
