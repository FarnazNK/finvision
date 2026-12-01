"""Out-of-sample backtest and VaR-backtest checks, including look-ahead tests."""
import numpy as np
import pytest
from scipy.stats import binom

from app import risk_backtesting as rb
from app.risk_engine import RiskInputError

COV = np.array([[0.04, 0.006, 0.01], [0.006, 0.01, 0.003], [0.01, 0.003, 0.0225]]) / 252
MU = np.array([0.10, 0.06, 0.08]) / 252
SYMS = ["A", "B", "C"]


def make_prices(seed=0, n=600):
    rng = np.random.default_rng(seed)
    rets = rng.multivariate_normal(MU, COV, n)
    return {s: list(100 * np.concatenate([[1.0], np.cumprod(1 + rets[:, i])])) for i, s in enumerate(SYMS)}


# --- walk-forward ----------------------------------------------------------

def test_walk_forward_runs_all_strategies_out_of_sample():
    prices = make_prices()
    out = rb.walk_forward_backtest(prices, ("equal_weight", "min_variance", "max_sharpe"),
                                   lookback=126, rebalance_every=21)
    n_prices = len(prices["A"])
    for res in out["strategies"].values():
        assert len(res["values"]) == n_prices - out["outOfSampleStartIndex"]
        assert res["weightsHistory"][0]["index"] == 126
        for h in res["weightsHistory"]:
            assert sum(h["weights"].values()) == pytest.approx(1)


def test_equal_weight_with_daily_rebalancing_matches_constant_weight_returns():
    prices = make_prices(1, 300)
    out = rb.walk_forward_backtest(prices, ("equal_weight",), lookback=50, rebalance_every=1)
    px = np.column_stack([prices[s] for s in SYMS])
    rets = px[1:] / px[:-1] - 1
    expected = np.concatenate([[1.0], np.cumprod(1 + rets[50:] @ np.full(3, 1 / 3))])
    assert out["strategies"]["equal_weight"]["values"] == pytest.approx(expected.tolist())


def test_buy_and_hold_drift_between_rebalances():
    prices = make_prices(2, 200)
    out = rb.walk_forward_backtest(prices, ("fixed",), weights={"A": 0.5, "B": 0.3, "C": 0.2},
                                   lookback=50, rebalance_every=10_000)
    px = np.column_stack([prices[s] for s in SYMS])[50:]
    expected = (np.array([0.5, 0.3, 0.2]) / px[0]) @ px.T
    assert out["strategies"]["fixed"]["values"] == pytest.approx(expected.tolist())
    assert out["strategies"]["fixed"]["rebalances"] == 1


def test_transaction_costs_reduce_final_value():
    prices = make_prices(3)
    free = rb.walk_forward_backtest(prices, ("min_variance",), lookback=100, rebalance_every=21)
    costly = rb.walk_forward_backtest(prices, ("min_variance",), lookback=100, rebalance_every=21,
                                      cost_bps=50)
    f, c = free["strategies"]["min_variance"], costly["strategies"]["min_variance"]
    assert c["costs"] > 0
    assert c["values"][-1] < f["values"][-1]


def test_walk_forward_has_no_look_ahead():
    prices = make_prices(4, 500)
    cut = 300
    altered = {s: p[:cut + 1] + [x * (3 if s == "A" else 0.5) for x in p[cut + 1:]]
               for s, p in prices.items()}
    for strategy in ("min_variance", "max_sharpe"):
        base = rb.walk_forward_backtest(prices, (strategy,), lookback=100, rebalance_every=20)
        alt = rb.walk_forward_backtest(altered, (strategy,), lookback=100, rebalance_every=20)
        def early(r, s=strategy):
            return [h for h in r["strategies"][s]["weightsHistory"] if h["index"] <= cut]
        assert early(base) == early(alt)
        k = cut - base["outOfSampleStartIndex"] + 1
        assert base["strategies"][strategy]["values"][:k] == pytest.approx(
            alt["strategies"][strategy]["values"][:k])


def test_risk_forecast_is_calibrated_on_stationary_data():
    # Returns are drawn from a fixed covariance, so predicted and realized vol should agree.
    prices = make_prices(5, 2000)
    out = rb.walk_forward_backtest(prices, ("min_variance",), lookback=250, rebalance_every=21,
                                   covariance_method="sample")
    rf = out["strategies"]["min_variance"]["riskForecast"]
    assert 0.85 < rf["biasRatio"] < 1.15


def test_rejects_short_history():
    with pytest.raises(RiskInputError):
        rb.walk_forward_backtest(make_prices(6, 130), lookback=126)


# --- VaR backtest ----------------------------------------------------------

def test_kupiec_matches_hand_calculation():
    # 250 days at 99%, 6 exceptions: LR = -2 ln[(0.99^244 0.01^6) / ((244/250)^244 (6/250)^6)]
    x, n, p = 6, 250, 0.01
    lr = -2 * ((n - x) * np.log(1 - p) + x * np.log(p)
               - (n - x) * np.log(1 - x / n) - x * np.log(x / n))
    assert rb.kupiec_pof(x, n, 0.99)["statistic"] == pytest.approx(lr)
    assert rb.kupiec_pof(0, 250, 0.99)["statistic"] == pytest.approx(-2 * 250 * np.log(0.99))


def test_christoffersen_detects_clustering():
    spread = np.zeros(500, dtype=int)
    spread[::50] = 1
    clustered = np.zeros(500, dtype=int)
    clustered[100:110] = 1
    assert rb.christoffersen_independence(spread)["pValue"] > 0.05
    assert rb.christoffersen_independence(clustered)["pValue"] < 0.01


def test_traffic_light_matches_binomial_zones():
    # Basel: 250 days at 99% -> green 0-4, yellow 5-9, red 10+.
    zones = [rb.traffic_light(x, 250, 0.99) for x in range(12)]
    assert zones[:5] == ["green"] * 5
    assert zones[5:10] == ["yellow"] * 5
    assert zones[10:] == ["red"] * 2
    assert binom.cdf(4, 250, 0.01) < 0.95 <= binom.cdf(5, 250, 0.01)


def test_calibrated_var_passes_and_understated_var_fails():
    r = np.random.default_rng(7).normal(0, 0.01, 3000)
    good = rb.var_backtest(r, window=500, confidence=0.99, method="parametric")
    assert good["kupiec"]["pValue"] > 0.05
    assert abs(good["exceptionRate"] - 0.01) < 0.005
    # A model fitted on calm data then hit by a volatile regime underestimates risk.
    regime = np.concatenate([r[:1500] * 0.5, r[1500:] * 2.0])
    bad = rb.var_backtest(regime, window=1000, confidence=0.99, method="historical")
    assert bad["exceptionRate"] > 0.02
    assert bad["kupiec"]["pValue"] < 0.01
    assert bad["trafficLight"] == "red"


def test_var_forecasts_have_no_look_ahead():
    r = np.random.default_rng(8).normal(0, 0.01, 800)
    altered = r.copy()
    altered[600:] *= 10
    a = rb.var_forecasts(r, window=250)
    b = rb.var_forecasts(altered, window=250)
    # Forecast i is for period 250 + i and uses r[i:250 + i]; up to period 600 nothing changes.
    assert a[: 600 - 250 + 1] == pytest.approx(b[: 600 - 250 + 1])


# --- report ----------------------------------------------------------------

def test_backtest_report_includes_current_weights_and_var():
    rep = rb.backtest_report(make_prices(9, 700), weights={"A": 0.5, "B": 0.25, "C": 0.25},
                             lookback=126, var_window=250)
    assert set(rep["walkForward"]["strategies"]) == {"fixed", "equal_weight", "min_variance", "max_sharpe"}
    assert set(rep["varBacktest"]) == {"historical", "parametric"}
