"""Local Chromium user journeys. No account, market API keys or paid services."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import os
from datetime import date, timedelta

base = os.environ.get("UI_BASE_URL", "http://127.0.0.1:4173")
out = Path("ui-artifacts")
out.mkdir(exist_ok=True)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch()
    for width in (320, 390, 768, 1024, 1440, 1920):
        page = browser.new_page(viewport={"width": width, "height": 900}, reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        # Do not send demo requests to an external backend in the browser test.
        page.route("https://**/*", lambda route: route.abort())
        page.goto(base + "/app")
        expect(page.get_by_role("heading", name="Portfolio overview")).to_be_visible()
        expect(page.get_by_text("Simulated market data", exact=False).first).to_be_visible()
        pause = page.get_by_role("button", name="Pause simulated price updates")
        if pause.count():
            pause.click()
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
            page.screenshot(path=str(out / f"overview-{width}-{mode}.png"), full_page=True, animations="disabled")
        for path in ("/holdings", "/markets", "/transactions", "/watchlist", "/quant-lab"):
            page.goto(base + path)
            expect(page.locator("main h1").first).to_be_visible()
            overflow = page.evaluate("""() => Array.from(document.querySelectorAll("main *")).filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 8).map(e => ({tag:e.tagName, className:String(e.className), right:e.getBoundingClientRect().right}))""")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Horizontal overflow: {width}/{path}: {overflow}"
        # Synthetic API contract fixtures, never live market or customer data.
        if width in (390, 1440):
            risk = {"portfolio": {"annualizedReturn": .12, "annualizedVolatility": .2,
                    "valueAtRisk": .03, "conditionalValueAtRisk": .04, "sharpeRatio": .6},
                    "symbols": ["AAA", "BBB"], "covariance": {"method": "sample",
                    "matrix": [[.04, -.01], [-.01, .09]], "correlation": [[1, -1/6], [-1/6, 1]]},
                    "riskContributions": {"percent": {"AAA": .4, "BBB": .6}},
                    "benchmark": {"beta": .8, "alpha": .02, "correlation": .9, "rSquared": .81,
                    "trackingError": .04, "informationRatio": .5, "portfolioTotalReturn": .12,
                    "benchmarkTotalReturn": .1, "excessTotalReturn": .02}}
            p1 = {"expectedReturn": .08, "volatility": .1, "weights": {"AAA": .7, "BBB": .3}}
            p2 = {"expectedReturn": .12, "volatility": .15, "weights": {"AAA": .4, "BBB": .6}}
            fixtures = {"risk": risk, "optimize": {"minVariance": p1, "maxSharpe": p2, "frontier": [p1, p2]},
                        "backtest": {"walkForward": {"outOfSampleStartIndex": 20, "strategies": {
                            "fixed": {"values": [1, .98, 1.04], "metrics": {"totalReturn": .04, "maxDrawdown": -.02, "sharpeRatio": None}}}},
                            "varBacktest": None}}
            def mock_analytics(route):
                assert route.request.method == "POST"
                payload = route.request.post_data_json
                assert len(payload["prices"]["AAA"]) == 35
                assert payload["weights"] == {"AAA": .5, "BBB": .5}
                model = route.request.url.rsplit("/", 1)[-1]
                if model == "risk":
                    assert payload["benchmark"] == [200+i for i in range(35)]
                else:
                    assert "benchmark" not in payload
                route.fulfill(json=fixtures[model])
            page.route("**/api/analytics/*", mock_analytics)
            csv = "date,AAA,BBB\n" + "\n".join(f"{date(2020, 1, 1)+timedelta(days=i)},{100+i},{80+i%5}" for i in range(35))
            page.get_by_label("Historical CSV", exact=False).fill(csv)
            page.get_by_label("Backtest lookback (observations)").fill("20")
            benchmark_csv = "date,INDEX\n" + "\n".join(f"{date(2020, 1, 1)+timedelta(days=i)},{200+i}" for i in range(35))
            page.get_by_label("Optional benchmark CSV", exact=False).fill(benchmark_csv)
            for button, heading in (("Calculate risk", "Share of modeled risk"),
                                    ("Optimize portfolio", "Efficient frontier — in-sample estimates"),
                                    ("Run backtest", "Out-of-sample strategy values")):
                page.get_by_role("button", name=button).click()
                expect(page.get_by_role("heading", name=heading)).to_be_visible()
                expect(page.locator(".recharts-surface").first).to_be_visible()
                if button == "Calculate risk":
                    expect(page.get_by_role("table", name="Correlation matrix")).to_be_visible()
                    expect(page.get_by_text("12.00%", exact=True).first).to_be_visible()
                    expect(page.get_by_role("heading", name="Historical benchmark comparison")).to_be_visible()
                    expect(page.get_by_text("0.800", exact=True)).to_be_visible()
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Quant result overflow: {width}/{button}"
                page.screenshot(path=str(out / f"quant-{width}-{button.split()[0]}.png"), full_page=True, animations="disabled")
            # Verify mixed-currency inputs reach the existing FX-aware risk API.
            def mock_fx_risk(route):
                payload = route.request.post_data_json
                assert payload["baseCurrency"] == "CAD"
                assert payload["currencies"] == {"AAA": "USD", "BBB": "CAD"}
                assert payload["fxHistory"] == {"USD": [1.35]*35}
                route.fulfill(json=risk)
            page.route("**/api/analytics/risk", mock_fx_risk)
            page.get_by_label("Analysis base currency").select_option("CAD")
            page.get_by_role("checkbox", name="Mixed-currency historical prices").check()
            page.get_by_label("Asset currencies, in price column order").fill("USD,CAD")
            page.get_by_label("Historical FX CSV").fill("date,USD\n"+"\n".join(f"{date(2020, 1, 1)+timedelta(days=i)},1.35" for i in range(35)))
            page.get_by_role("button", name="Calculate risk").click()
            expect(page.get_by_text("Converted using supplied exact-date FX history", exact=False)).to_be_visible()
            page.get_by_role("checkbox", name="Mixed-currency historical prices").uncheck()
            page.get_by_label("Analysis base currency").select_option("USD")
            def mock_valuation(route):
                payload = route.request.post_data_json
                assert payload["fxRates"] == {"CAD": 1, "USD": 1.35}
                assert payload["portfolio"]["holdings"][0]["quantity"] == 2
                route.fulfill(json={"baseCurrency": "CAD", "totalValue": 270,
                    "holdings": [{"symbol": "AAA", "currency": "USD", "localValue": 200,
                    "rate": 1.35, "baseValue": 270, "weight": 1}],
                    "currencyExposure": {"USD": {"baseValue": 270, "weight": 1}},
                    "checks": {"componentsSumToTotal": True, "weightsSumToOne": True, "roundTrip": True}})
            page.route("**/api/portfolio/valuation", mock_valuation)
            page.get_by_label("Holdings CSV", exact=False).fill("symbol,currency,quantity,price\nAAA,USD,2,100")
            page.get_by_label("FX rates CSV", exact=False).fill("currency,rate\nUSD,1.35")
            page.get_by_role("button", name="Calculate currency valuation").click()
            valuation = page.get_by_role("region", name="Currency valuation result")
            expect(valuation).to_be_visible()
            expect(valuation.get_by_role("heading", name="Total value: 270.00 CAD")).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Valuation overflow: {width}"
            factor_csv = "date,MARKET,STYLE\n" + "\n".join(f"{date(2020, 1, 1)+timedelta(days=i)},{(i%7-3)/100},{(i%3-1)/100}" for i in range(1,35))
            page.get_by_label("Factor return CSV").fill(factor_csv)
            page.get_by_role("button", name="Fit factor regression").click()
            factor = page.get_by_role("region", name="Factor regression result")
            expect(factor).to_contain_text("Observations: 34")
            expect(factor.get_by_role("rowheader", name="MARKET")).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Factor lab overflow: {width}"
            # Company calculations use illustrative inputs only.
            page.get_by_label("Forecast growth (%)").fill("0")
            page.get_by_label("Terminal growth (%)").fill("0")
            page.get_by_role("button", name="Calculate DCF").click()
            dcf = page.get_by_role("region", name="DCF result")
            expect(dcf).to_contain_text("Modeled enterprise value: 1,000.00")
            expect(dcf).to_contain_text("Modeled value per share: 97.00")
            page.get_by_role("button", name="Calculate statement ratios").click()
            ratios = page.get_by_role("region", name="Statement ratio result")
            expect(ratios).to_be_visible()
            expect(ratios.get_by_role("row", name="Gross margin 50.00%")).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Company lab overflow: {width}"
            # Scenario calculations run entirely on-device, independent of mocked API.
            page.get_by_label("Portfolio weights, percentages in column order", exact=False).fill("40,60")
            page.get_by_label("Asset shock percentages, in CSV column order").fill("-20,0")
            page.get_by_role("button", name="Run stress scenario").click()
            stress = page.get_by_role("region", name="Stress scenario result")
            expect(stress).to_be_visible()
            expect(stress).to_contain_text("-8.00%")
            expect(stress.get_by_role("cell", name="AAA", exact=True)).to_be_visible()
            page.get_by_label("Annual drift (%)").fill("0")
            page.get_by_label("Annual volatility (%)").fill("0")
            page.get_by_label("Simulations (100–10,000)").fill("100")
            page.get_by_role("button", name="Run Monte Carlo").click()
            simulation = page.get_by_role("region", name="Monte Carlo result")
            expect(simulation).to_be_visible()
            expect(simulation).to_contain_text("Modeled probability of loss: 0.00%")
            expect(simulation.get_by_role("table").locator("tbody tr")).to_have_count(20)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Scenario result overflow: {width}"
            page.screenshot(path=str(out / f"quant-{width}-scenarios.png"), full_page=True, animations="disabled")
        page.goto(base + "/transactions")
        filters = page.get_by_role("radiogroup", name="Filter by type")
        expect(filters).to_be_visible()
        fees = filters.get_by_role("radio", name="Fees")
        fees.click()
        expect(fees).to_have_attribute("aria-checked", "true")
        filters.get_by_role("radio", name="All").click()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Transaction filter overflow: {width}"
        page.goto(base + "/watchlist")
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
