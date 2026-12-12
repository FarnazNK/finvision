"""API tests for the quantitative analytics routes."""
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app import main
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def _fresh_rate_limit():
    """These routes share the per-IP limiter; keep this module from using up other tests' quota."""
    main._requests.clear()
    yield
    main._requests.clear()
COV = np.array([[0.04, 0.006, 0.01], [0.006, 0.01, 0.003], [0.01, 0.003, 0.0225]]) / 252
MU = np.array([0.10, 0.06, 0.08]) / 252


def prices(n=400, seed=0):
    rets = np.random.default_rng(seed).multivariate_normal(MU, COV, n - 1)
    return {s: (100 * np.concatenate([[1.0], np.cumprod(1 + rets[:, i])])).tolist()
            for i, s in enumerate(["VTI", "BND", "XIC"])}


def test_risk_route():
    body = {"prices": prices(), "weights": {"VTI": 0.5, "BND": 0.3, "XIC": 0.2},
            "benchmark": prices(seed=1)["VTI"], "riskFreeRate": 0.02}
    r = client.post("/api/analytics/risk", json=body)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["covariance"]["method"] == "ledoit_wolf"
    assert data["benchmark"]["beta"] is not None
    assert "not investment advice" in data["disclaimer"]


def test_risk_route_converts_foreign_prices_to_base_currency():
    p = prices()
    n = len(p["VTI"])
    fx = list(np.linspace(0.70, 0.77, n))
    body = {"prices": p, "currencies": {"XIC": "CAD"}, "fxHistory": {"CAD": fx},
            "baseCurrency": "USD"}
    r = client.post("/api/analytics/risk", json=body)
    assert r.status_code == 200, r.text
    local = client.post("/api/analytics/risk", json={"prices": p}).json()
    # The CAD asset's USD return includes the ~10% currency gain.
    assert r.json()["assets"]["XIC"]["totalReturn"] == pytest.approx(
        (1 + local["assets"]["XIC"]["totalReturn"]) * (0.77 / 0.70) - 1)


def test_optimize_route_with_constraints():
    body = {"prices": prices(), "weights": {"VTI": 0.6, "BND": 0.2, "XIC": 0.2},
            "constraints": {"maxWeight": 0.6, "groups": {"equity": ["VTI", "XIC"]},
                            "groupMax": {"equity": 0.7}},
            "frontierPoints": 10}
    r = client.post("/api/analytics/optimize", json=body)
    assert r.status_code == 200, r.text
    data = r.json()
    assert len(data["frontier"]) == 10
    w = data["maxSharpe"]["weights"]
    assert max(w.values()) <= 0.6 + 1e-6
    assert w["VTI"] + w["XIC"] <= 0.7 + 1e-6
    assert data["current"] is not None


def test_backtest_route():
    body = {"prices": prices(600), "weights": {"VTI": 0.5, "BND": 0.3, "XIC": 0.2},
            "lookback": 126, "rebalanceEvery": 21, "costBps": 10, "varWindow": 250}
    r = client.post("/api/analytics/backtest", json=body)
    assert r.status_code == 200, r.text
    data = r.json()
    assert "max_sharpe" in data["walkForward"]["strategies"]
    assert data["varBacktest"]["historical"]["trafficLight"] in {"green", "yellow", "red"}


def test_valuation_route():
    body = {"portfolio": {"baseCurrency": "USD", "holdings": [
        {"id": "1", "symbol": "SPY", "name": "S", "assetClass": "equity", "quantity": 10,
         "costBasis": 400, "price": 500, "dayChangePct": 0, "currency": "USD"},
        {"id": "2", "symbol": "RY", "name": "R", "assetClass": "equity", "quantity": 20,
         "costBasis": 120, "price": 150, "dayChangePct": 0, "currency": "CAD"}]},
        "fxQuotes": {"USD/CAD": 1 / 0.73}}
    r = client.post("/api/portfolio/valuation", json=body)
    assert r.status_code == 200, r.text
    assert r.json()["totalValue"] == pytest.approx(5000 + 3000 * 0.73)


@pytest.mark.parametrize("route,body", [
    ("/api/analytics/risk", {"prices": {"A": [100.0] * 10}}),
    ("/api/analytics/risk", {"prices": {"A": [100.0] * 40, "B": [100.0] * 41}}),
    ("/api/analytics/risk", {"prices": {"A": [100.0] * 39 + [-1.0]}}),
    ("/api/analytics/risk", {"prices": {"A": [100.0] * 40}, "weights": {"Z": 1}}),
    ("/api/analytics/risk", {"prices": {f"S{i}": [100.0] * 40 for i in range(21)}}),
    ("/api/analytics/risk", {"prices": {"A": [100.0] * 40}, "currencies": {"A": "CAD"}}),
    ("/api/analytics/optimize", {"prices": {"A": list(range(1, 41)), "B": list(range(2, 42))},
                                 "constraints": {"maxWeight": 0.3}}),
    ("/api/portfolio/valuation", {"portfolio": {"holdings": []}}),
])
def test_invalid_requests_are_rejected(route, body):
    assert client.post(route, json=body).status_code == 422


def test_risk_insight_citations_match_calculations():
    body = {"prices": prices(), "weights": {"VTI": .5, "BND": .3, "XIC": .2}}
    expected = client.post("/api/analytics/risk", json=body).json()["portfolio"]
    response = client.post("/api/insights/risk", json=body)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["model"] == "deterministic-risk"
    for citation in result["citations"]:
        if citation["kind"] == "figure":
            field = citation["path"].split(".")[-1]
            assert citation["value"] == pytest.approx(expected[field])
            assert citation["text"] in result["answer"]


def test_public_backtest_work_budget_rejects_large_request_before_solver(monkeypatch):
    def must_not_run(*args, **kwargs):
        pytest.fail("solver ran despite excessive work")
    monkeypatch.setattr(main, "backtest_report", must_not_run)
    body = {"prices": {f"S{i}": [100.0] * 2520 for i in range(20)},
            "lookback": 20, "rebalanceEvery": 10}
    r = client.post("/api/analytics/backtest", json=body)
    assert r.status_code == 422
    assert "computation budget" in r.text


def test_public_backtest_concurrency_rejected_when_busy():
    assert main._backtest_slots.acquire(blocking=False)
    try:
        r = client.post("/api/analytics/backtest",
                        json={"prices": prices(400), "lookback": 126})
        assert r.status_code == 429
    finally:
        main._backtest_slots.release()


def test_rate_limit_table_is_bounded_and_expired_clients_reclaimed(monkeypatch):
    from collections import deque
    from types import SimpleNamespace
    from fastapi import HTTPException
    monkeypatch.setattr(main, "_MAX_RATE_LIMIT_CLIENTS", 2)
    monkeypatch.setattr(main.time, "monotonic", lambda: 100.0)
    main._requests.update({"a": deque([99.0]), "b": deque([99.0])})
    request = SimpleNamespace(client=SimpleNamespace(host="c"))
    with pytest.raises(HTTPException) as exc:
        main.enforce_rate_limit(request)
    assert exc.value.status_code == 429 and len(main._requests) == 2
    monkeypatch.setattr(main.time, "monotonic", lambda: 160.0)
    main.enforce_rate_limit(request)
    assert list(main._requests) == ["c"]
