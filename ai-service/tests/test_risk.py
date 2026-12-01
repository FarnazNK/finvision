"""Checks for app.risk against hand-worked examples and independent formulas."""
import math
from itertools import product
from statistics import NormalDist

import numpy as np
import pytest

from app import risk

N = risk.TRADING_DAYS


def prices_from(returns, start=100.0):
    out = [start]
    for r in returns:
        out.append(out[-1] * (1 + r))
    return out


def rng_returns(seed, n, mu, sigma):
    return np.random.default_rng(seed).normal(mu, sigma, n)


# --- returns ---------------------------------------------------------------

def test_simple_and_cumulative_returns():
    r = risk.simple_returns([100, 110, 99])
    assert r == pytest.approx([0.10, -0.10])
    assert risk.cumulative_returns(r) == pytest.approx([0.10, -0.01])
    assert risk.total_return(r) == pytest.approx(-0.01)


def test_annualized_return_is_geometric():
    r = [0.001] * N
    assert risk.annualized_return(r) == pytest.approx(1.001 ** N - 1)
    # Half a year of the same returns annualizes to the same rate.
    assert risk.annualized_return([0.001] * (N // 2)) == pytest.approx(1.001 ** N - 1)


def test_annualized_volatility_uses_sample_sd_and_sqrt_n():
    r = rng_returns(1, 500, 0.0003, 0.01)
    assert risk.annualized_volatility(r) == pytest.approx(np.std(r, ddof=1) * math.sqrt(N))


@pytest.mark.parametrize("bad", [[100], [100, 0, 101], [100, -5], [100, float("nan")]])
def test_rejects_invalid_prices(bad):
    with pytest.raises(risk.RiskInputError):
        risk.simple_returns(bad)


# --- risk-adjusted performance ---------------------------------------------

def test_sharpe_matches_definition():
    r = rng_returns(2, 750, 0.0004, 0.012)
    rf = 0.03
    excess = r - rf / N
    expected = excess.mean() / excess.std(ddof=1) * math.sqrt(N)
    assert risk.sharpe_ratio(r, rf) == pytest.approx(expected)


def test_sharpe_undefined_for_constant_returns():
    assert risk.sharpe_ratio([0.001] * 10) is None


def test_sortino_matches_definition():
    r = rng_returns(3, 750, 0.0004, 0.012)
    downside = np.minimum(r, 0)
    dd = math.sqrt(np.mean(downside ** 2)) * math.sqrt(N)
    assert risk.sortino_ratio(r) == pytest.approx(r.mean() * N / dd)


def test_sortino_undefined_without_losses():
    assert risk.sortino_ratio([0.01, 0.02, 0.0]) is None


def test_max_drawdown_worked_example():
    # Values 100 -> 120 -> 90 -> 95 -> 130: worst fall is 120 -> 90 = -25%.
    r = risk.simple_returns([100, 120, 90, 95, 130])
    dd = risk.max_drawdown(r)
    assert dd["maxDrawdown"] == pytest.approx(-0.25)
    assert (dd["peakIndex"], dd["troughIndex"], dd["recoveryIndex"]) == (1, 2, 4)


def test_max_drawdown_without_recovery_and_without_losses():
    assert risk.max_drawdown(risk.simple_returns([100, 80, 90]))["recoveryIndex"] is None
    assert risk.max_drawdown([0.01, 0.02])["maxDrawdown"] == 0.0


# --- tail risk -------------------------------------------------------------

def test_historical_var_and_cvar():
    r = np.linspace(-0.05, 0.05, 101)  # -5%, -4.9%, ..., +5%
    var = risk.historical_var(r, 0.95)
    assert var == pytest.approx(-np.quantile(r, 0.05))
    assert var == pytest.approx(0.045)
    tail = r[r <= -var]
    assert risk.historical_cvar(r, 0.95) == pytest.approx(-tail.mean())
    assert risk.historical_cvar(r, 0.95) >= var


def test_parametric_var_matches_normal_quantile():
    r = rng_returns(4, 1000, 0.0002, 0.01)
    z = NormalDist().inv_cdf(0.01)
    assert risk.parametric_var(r, 0.99) == pytest.approx(-(r.mean() + z * r.std(ddof=1)))


def test_var_rejects_bad_confidence():
    with pytest.raises(risk.RiskInputError):
        risk.historical_var([0.01, -0.01], 1.2)


# --- co-movement -----------------------------------------------------------

def test_covariance_and_correlation():
    a = rng_returns(5, 400, 0, 0.01)
    b = 0.5 * a + rng_returns(6, 400, 0, 0.01)
    m = np.column_stack([a, b])
    assert risk.covariance_matrix(m) == pytest.approx(np.cov(m, rowvar=False) * N)
    corr = risk.correlation_matrix(m)
    assert corr == pytest.approx(np.corrcoef(m, rowvar=False))
    assert np.allclose(corr, corr.T) and np.allclose(np.diag(corr), 1)


def test_correlation_with_constant_asset_is_zero_not_nan():
    m = np.column_stack([rng_returns(7, 50, 0, 0.01), np.zeros(50)])
    corr = risk.correlation_matrix(m)
    assert np.all(np.isfinite(corr)) and corr[0, 1] == 0


# --- benchmark comparison --------------------------------------------------

def test_beta_and_alpha_of_levered_benchmark():
    b = rng_returns(8, 500, 0.0003, 0.01)
    out = risk.benchmark_comparison(2 * b, b)
    assert out["beta"] == pytest.approx(2.0)
    assert out["alpha"] == pytest.approx(0.0, abs=1e-12)
    assert out["correlation"] == pytest.approx(1.0)


def test_constant_outperformance_is_alpha():
    b = rng_returns(9, 500, 0.0003, 0.01)
    out = risk.benchmark_comparison(b + 0.0001, b, risk_free_rate=0.02)
    assert out["beta"] == pytest.approx(1.0)
    assert out["alpha"] == pytest.approx(0.0001 * N)
    assert out["trackingError"] == pytest.approx(0.0, abs=1e-12)
    assert out["informationRatio"] is None


def test_alpha_beta_match_ols_regression():
    rng = np.random.default_rng(10)
    b = rng.normal(0.0003, 0.01, 800)
    p = 0.0002 + 1.3 * b + rng.normal(0, 0.004, 800)
    slope, intercept = np.polyfit(b, p, 1)
    out = risk.benchmark_comparison(p, b)
    assert out["beta"] == pytest.approx(slope)
    assert out["alpha"] == pytest.approx(intercept * N)


# --- optimization ----------------------------------------------------------

def uncorrelated_pair(sd1, sd2, n=400):
    # Orthogonal +/- patterns: exact zero sample covariance, known variances.
    a = np.array([1, -1, 1, -1] * (n // 4), dtype=float) * sd1
    b = np.array([1, 1, -1, -1] * (n // 4), dtype=float) * sd2
    return np.column_stack([a, b])


def test_min_variance_closed_form_for_uncorrelated_assets():
    m = uncorrelated_pair(0.02, 0.01)
    w = risk.min_variance_weights(m)
    v1, v2 = 0.02 ** 2, 0.01 ** 2
    assert w == pytest.approx([v2 / (v1 + v2), v1 / (v1 + v2)], abs=1e-6)


def test_min_variance_respects_weight_cap():
    m = uncorrelated_pair(0.02, 0.01)
    w = risk.min_variance_weights(m, max_weight=0.6)
    assert w.sum() == pytest.approx(1.0)
    assert w.max() <= 0.6 + 1e-9
    assert w == pytest.approx([0.4, 0.6], abs=1e-6)


def test_max_sharpe_beats_brute_force_grid():
    rng = np.random.default_rng(11)
    m = np.column_stack([rng.normal(mu, sd, 750) for mu, sd in
                         ((0.0006, 0.015), (0.0002, 0.006), (0.0004, 0.010))])
    w = risk.max_sharpe_weights(m, risk_free_rate=0.01)
    assert w.sum() == pytest.approx(1.0) and np.all(w >= 0)
    best = risk.sharpe_ratio(m @ w, 0.01)
    step = 0.02
    for i, j in product(range(51), repeat=2):
        w1, w2 = i * step, j * step
        if w1 + w2 <= 1 + 1e-12:
            grid_w = np.array([w1, w2, 1 - w1 - w2])
            assert risk.sharpe_ratio(m @ grid_w, 0.01) <= best + 1e-9


def test_optimizer_rejects_infeasible_cap():
    with pytest.raises(risk.RiskInputError):
        risk.min_variance_weights(uncorrelated_pair(0.02, 0.01), max_weight=0.4)


# --- backtesting -----------------------------------------------------------

def two_asset_prices(n=300):
    return {
        "AAA": prices_from(rng_returns(12, n, 0.0005, 0.015)),
        "BBB": prices_from(rng_returns(13, n, 0.0002, 0.005)),
    }


def test_buy_and_hold_matches_direct_calculation():
    prices = two_asset_prices()
    out = risk.backtest(prices, {"AAA": 0.6, "BBB": 0.4}, rebalance_every=0)
    a, b = np.array(prices["AAA"]), np.array(prices["BBB"])
    expected = 0.6 * a / a[0] + 0.4 * b / b[0]
    assert out["values"] == pytest.approx(expected.tolist())
    assert out["rebalances"] == 0


def test_daily_rebalancing_matches_constant_weight_returns():
    prices = two_asset_prices()
    out = risk.backtest(prices, {"AAA": 0.6, "BBB": 0.4}, rebalance_every=1)
    _, rets = risk.asset_returns(prices)
    expected = np.concatenate([[1.0], np.cumprod(1 + rets @ np.array([0.6, 0.4]))])
    assert out["values"] == pytest.approx(expected.tolist())


def test_transaction_costs_reduce_value():
    prices = two_asset_prices()
    free = risk.backtest(prices, {"AAA": 0.5, "BBB": 0.5}, rebalance_every=21)
    costly = risk.backtest(prices, {"AAA": 0.5, "BBB": 0.5}, rebalance_every=21, cost_bps=25)
    assert costly["values"][-1] < free["values"][-1]
    assert costly["costs"] > 0 and costly["turnover"] == pytest.approx(free["turnover"], rel=1e-3)


def test_walk_forward_has_no_look_ahead():
    prices = two_asset_prices(400)
    base = risk.backtest(prices, None, rebalance_every=21, strategy="min_variance", lookback=60)
    # Change only the prices after day 250: weights chosen up to day 250 must not change.
    altered = {s: p[:251] + [x * 3 for x in p[251:]] for s, p in prices.items()}
    alt = risk.backtest(altered, None, rebalance_every=21, strategy="min_variance", lookback=60)
    early = lambda h: [e for e in h["weightsHistory"] if e["index"] <= 250]
    assert early(base) == early(alt)
    assert base["values"][:251] == pytest.approx(alt["values"][:251])


# --- full report -----------------------------------------------------------

def test_risk_report_is_complete_and_finite():
    prices = two_asset_prices(400)
    bench = prices_from(rng_returns(14, 400, 0.0003, 0.01))
    report = risk.risk_report(prices, {"AAA": 0.7, "BBB": 0.3}, benchmark=bench,
                              risk_free_rate=0.02, max_weight=0.8)
    for key in ("portfolio", "assets", "covarianceMatrix", "correlationMatrix",
                "benchmark", "optimization", "backtest", "cumulativeReturns"):
        assert report[key] is not None
    assert set(report["backtest"]) == {"fixedWeights", "buyAndHold", "walkForwardMinVariance"}
    for opt in ("minVariance", "maxSharpe"):
        w = report["optimization"][opt]["weights"]
        assert sum(w.values()) == pytest.approx(1.0) and max(w.values()) <= 0.8 + 1e-9

    def walk(x):
        if isinstance(x, dict):
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
        elif isinstance(x, float):
            assert math.isfinite(x)
    walk(report)


def test_weights_with_unknown_symbol_are_rejected():
    with pytest.raises(risk.RiskInputError):
        risk.risk_report(two_asset_prices(), {"ZZZ": 1.0})


# --- API -------------------------------------------------------------------

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

client = TestClient(app)


def test_risk_endpoint_returns_full_report():
    prices = two_asset_prices(300)
    body = {"prices": prices, "weights": {"AAA": 0.6, "BBB": 0.4},
            "benchmark": prices_from(rng_returns(15, 300, 0.0003, 0.01)),
            "riskFreeRate": 0.02, "maxWeight": 0.8}
    r = client.post("/api/analytics/risk", json=body)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["portfolio"]["sharpeRatio"] is not None
    assert data["benchmark"]["beta"] is not None
    assert "not investment advice" in data["disclaimer"]


@pytest.mark.parametrize("body", [
    {"prices": {"AAA": [100.0] * 10}},                                  # too short
    {"prices": {"AAA": [100.0] * 40, "BBB": [100.0] * 41}},             # misaligned
    {"prices": {"AAA": [100.0] * 39 + [-1.0]}},                         # negative price
    {"prices": {"AAA": [100.0] * 40}, "weights": {"ZZZ": 1}},           # unknown symbol
    {"prices": {"AAA": [100.0] * 40}, "benchmark": [100.0] * 39},       # benchmark length
    {"prices": {f"S{i}": [100.0] * 40 for i in range(21)}},             # too many symbols
])
def test_risk_endpoint_rejects_invalid_input(body):
    assert client.post("/api/analytics/risk", json=body).status_code == 422
