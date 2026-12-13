from datetime import date, timedelta
import math

import pytest

from app.market_catalog import FX
from app.market_data import MarketDataError
from app.market_quant import PublishedFxRiskRequest, cad_portfolio_risk, fx_basket_risk, yield_curve_report
from app.risk_engine import RiskInputError


DAYS = [(date(2025, 1, 1) + timedelta(days=i)).isoformat()
        for i in range(40) if (date(2025, 1, 1) + timedelta(days=i)).weekday() < 5]


def dataset(series, *, missing=False):
    dates = DAYS[1:] if missing else DAYS
    if series in FX:
        offset = list(FX).index(series)
        vals = [1.2 + offset*.1 + .002*i + .003*math.sin(i+offset) for i in range(len(dates))]
        unit = "CAD per " + series[2:5]
    else:
        base = {"V39051": 2.0, "V39053": 2.5, "V39055": 3.0}[series]
        vals = [base + .01*i for i in range(len(dates))]
        unit = "%"
    return {"series": series, "source": "Bank of Canada" if series in FX else "Statistics Canada", "sourceUrl": "https://www.bankofcanada.ca/",
            "frequency": "daily", "unit": unit, "fetchedAt": "2025-02-10T00:00:00Z",
            "asOf": dates[-1], "freshness": "recent", "origin": "provider",
            "observations": [{"date": d, "value": v} for d, v in zip(dates, vals)]}


def test_fx_basket_uses_aligned_dates_and_existing_risk():
    def load(series, days):
        return dataset(series, missing=series == "FXGBPCAD")
    result = fx_basket_risk(90, load)
    assert result["dates"] == DAYS[1:]
    assert result["droppedObservationCounts"]["FXUSDCAD"] == 1
    assert result["risk"]["portfolio"]["periods"] == len(DAYS)-2
    assert sum(result["risk"]["weights"].values()) == pytest.approx(1)
    assert result["risk"]["portfolio"]["annualizedVolatility"] > 0
    assert len(result["provenance"][0]["observationSha256"]) == 64
    assert fx_basket_risk(90, load) == result


@pytest.mark.parametrize("field,value", [("freshness", "older_than_expected"), ("origin", "archive_fallback"),
                                         ("unit", "%"), ("asOf", "2025-01-01")])
def test_rejects_unreliable_dataset(field, value):
    def load(series, days):
        return {**dataset(series), field: value}
    with pytest.raises(MarketDataError):
        fx_basket_risk(90, load)


def test_yield_spreads_are_basis_points_not_price_returns():
    result = yield_curve_report(90, lambda series, days: dataset(series))
    assert result["latest"]["spread10y2yBps"] == pytest.approx(100)
    assert result["latest"]["spread10y5yBps"] == pytest.approx(50)
    assert result["changes"]["V39055"]["netChangeBps"] == pytest.approx(len(DAYS)-1)
    assert result["changes"]["V39055"]["sampleChangeStdDevBps"] == pytest.approx(0, abs=1e-10)


def test_same_date_currency_conversion_reuses_risk_engine():
    request = PublishedFxRiskRequest(dates=DAYS, assets=[
        {"symbol": "TEST", "currency": "USD", "prices": [100.0]*len(DAYS)}
    ])
    result = cad_portfolio_risk(request, lambda series, days: dataset(series), date(2025, 2, 10))
    values = dataset("FXUSDCAD")["observations"]
    expected = values[-1]["value"]/values[0]["value"]-1
    assert result["risk"]["portfolio"]["totalReturn"] == pytest.approx(expected)
    assert result["dataMode"] == "user_supplied_prices_with_published_fx"
    with pytest.raises(RiskInputError):
        cad_portfolio_risk(request, lambda s, d: dataset(s, missing=True), date(2025, 2, 10))


def test_future_or_duplicate_dates_fail_before_fetch():
    request = PublishedFxRiskRequest(dates=DAYS, assets=[
        {"symbol": "TEST", "currency": "USD", "prices": [100.0]*len(DAYS)}
    ])
    def forbidden(*args):
        pytest.fail("Provider called for invalid input")
    with pytest.raises(RiskInputError):
        cad_portfolio_risk(request, forbidden, date(2025, 1, 1))
    request.dates[1] = request.dates[0]
    with pytest.raises(RiskInputError):
        cad_portfolio_risk(request, forbidden, date(2025, 2, 10))


def test_api_uses_published_data_and_fails_closed(monkeypatch):
    from fastapi.testclient import TestClient
    from app import main
    monkeypatch.setattr(main, "_quant_dataset", lambda series, days: dataset(series))
    client = TestClient(main.app)
    assert client.get("/api/analytics/published-fx-risk?days=90").status_code == 200
    assert client.get("/api/analytics/published-yield-curve?days=90").status_code == 200
    assert client.get("/api/analytics/published-yield-curve?days=15").status_code == 400
    monkeypatch.setattr(main, "_quant_dataset", lambda s, d: {**dataset(s), "freshness": "older_than_expected"})
    assert client.get("/api/analytics/published-fx-risk").status_code == 503


def research_request():
    from app.market_quant import PublishedPortfolioResearchRequest
    dates = [(date(2025, 1, 1)+timedelta(days=i)).isoformat()
             for i in range(90) if (date(2025, 1, 1)+timedelta(days=i)).weekday() < 5]
    return PublishedPortfolioResearchRequest(dates=dates, assets=[
        {"symbol": "A", "currency": "CAD", "prices": [100*math.exp(.001*i+.012*math.sin(i)) for i in range(len(dates))]},
        {"symbol": "B", "currency": "CAD", "prices": [100*math.exp(.0005*i+.008*math.cos(i)) for i in range(len(dates))]},
    ], benchmark={"symbol": "INDEX", "currency": "CAD",
                  "prices": [100*math.exp(.0007*i+.009*math.sin(i+.5)) for i in range(len(dates))]},
       weights={"A": .5, "B": .5}, lookback=25, rebalance_every=10)


def test_research_optimization_backtest_benchmark_and_stress():
    from app.market_quant import cad_portfolio_research
    req = research_request()
    def forbidden(*args):
        pytest.fail("CAD only must not call provider")
    result = cad_portfolio_research(req, forbidden, date(2025, 4, 1))
    assert result["risk"]["benchmark"]["trackingError"] > 0
    assert result["optimization"]["inSample"] is True
    assert result["optimization"]["symbols"] == ["A", "B"]
    assert result["backtest"]["dates"][0] == req.dates[25].isoformat()
    assert result["backtest"]["initialEstablishmentCostsIncluded"] is False
    assert len(result["backtest"]["strategies"]["fixed"]["values"]) == len(req.dates)-25
    assert result["historicalStress"]["windowsExamined"] == len(req.dates)-5
    assert result["historicalStress"]["portfolioReturn"] < 0
    assert result["historicalStress"]["startDate"] < result["historicalStress"]["endDate"]


def test_research_future_prices_do_not_change_first_decision():
    from app.market_quant import cad_portfolio_research
    req = research_request()
    original = cad_portfolio_research(req, lambda *args: pytest.fail("unexpected fetch"), date(2025, 4, 1))
    req.assets[0].prices[-1] *= 1.1
    changed = cad_portfolio_research(req, lambda *args: pytest.fail("unexpected fetch"), date(2025, 4, 1))
    for strategy in ("min_variance", "max_sharpe", "fixed"):
        assert original["backtest"]["strategies"][strategy]["weightsHistory"][0] == changed["backtest"]["strategies"][strategy]["weightsHistory"][0]


def test_stress_matches_independent_compounding():
    from app.market_quant import historical_stress
    result = historical_stress({"A": [100, 110, 99, 99], "B": [100, 100, 90, 90]},
                               ["2025-01-01", "2025-01-02", "2025-01-03", "2025-01-06"],
                               {"A": .5, "B": .5}, 1)
    assert result["portfolioReturn"] == pytest.approx(-.1)
    assert result["startDate"] == "2025-01-02"
    assert result["endDate"] == "2025-01-03"


def test_short_yield_window_accepts_normal_release_lag_but_not_sparse_data():
    def load(series, days, count=19):
        data = dataset(series)
        rows = data["observations"][-count:]
        return {**data, "observations": rows, "asOf": rows[-1]["date"]}
    result = yield_curve_report(30, load)
    assert len(result["history"]) == 19
    assert result["latest"]["spread10y2yBps"] == pytest.approx(100)
    with pytest.raises(MarketDataError):
        yield_curve_report(30, lambda s, d: load(s, d, 14))
    with pytest.raises(MarketDataError):
        yield_curve_report(90, load)
    with pytest.raises(MarketDataError):
        fx_basket_risk(30, load)
