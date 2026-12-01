"""Risk engine checks: worked examples, closed forms and independent implementations."""
import math
from statistics import NormalDist

import numpy as np
import pytest

from app import risk_engine as re_

N = re_.TRADING_DAYS


def prices_from(returns, start=100.0):
    return list(start * np.concatenate([[1.0], np.cumprod(1 + np.asarray(returns))]))


def normal_returns(seed, n, mu, sigma):
    return np.random.default_rng(seed).normal(mu, sigma, n)


def correlated_returns(seed, n=500, p=4):
    rng = np.random.default_rng(seed)
    a = rng.normal(size=(p, p))
    cov = (a @ a.T / p + np.eye(p)) * 1e-4
    return rng.multivariate_normal(np.full(p, 3e-4), cov, n)


# --- returns ---------------------------------------------------------------

def test_simple_and_cumulative_returns():
    r = re_.simple_returns([100, 110, 99])
    assert r == pytest.approx([0.10, -0.10])
    assert re_.cumulative_returns(r) == pytest.approx([0.10, -0.01])
    assert re_.total_return(r) == pytest.approx(-0.01)


def test_annualized_return_is_geometric_and_horizon_invariant():
    assert re_.annualized_return([0.001] * N) == pytest.approx(1.001 ** N - 1)
    assert re_.annualized_return([0.001] * (N // 2)) == pytest.approx(1.001 ** N - 1)


def test_annualized_volatility_uses_sample_sd():
    r = normal_returns(1, 500, 3e-4, 0.01)
    assert re_.annualized_volatility(r) == pytest.approx(np.std(r, ddof=1) * math.sqrt(N))


@pytest.mark.parametrize("bad", [[100], [100, 0, 101], [100, -5], [100, float("nan")]])
def test_rejects_invalid_prices(bad):
    with pytest.raises(re_.RiskInputError):
        re_.simple_returns(bad)


def test_rejects_misaligned_series_and_unknown_weights():
    with pytest.raises(re_.RiskInputError):
        re_.price_matrix({"A": [1, 2, 3], "B": [1, 2]})
    with pytest.raises(re_.RiskInputError):
        re_.normalize_weights(["A"], {"B": 1})


# --- covariance estimators -------------------------------------------------

def test_sample_covariance_matches_numpy():
    r = correlated_returns(2)
    assert re_.estimate_covariance(r, "sample") == pytest.approx(np.cov(r, rowvar=False) * N)


def test_ledoit_wolf_matches_scikit_learn():
    sklearn_cov = pytest.importorskip("sklearn.covariance")
    for seed, n in ((3, 40), (4, 120), (5, 600)):
        r = correlated_returns(seed, n, p=6)
        ours, shrink = re_.ledoit_wolf_covariance(r)
        theirs, their_shrink = sklearn_cov.ledoit_wolf(r)
        assert shrink == pytest.approx(their_shrink, rel=1e-9)
        assert ours == pytest.approx(theirs, rel=1e-9, abs=1e-15)


def test_ledoit_wolf_shrinks_more_with_less_data_and_improves_conditioning():
    few = correlated_returns(6, 30, p=10)
    many = correlated_returns(6, 3000, p=10)
    assert re_.ledoit_wolf_covariance(few)[1] > re_.ledoit_wolf_covariance(many)[1]
    lw = re_.estimate_covariance(few, "ledoit_wolf")
    sample = re_.estimate_covariance(few, "sample")
    assert re_.condition_number(lw) < re_.condition_number(sample)
    assert np.all(np.linalg.eigvalsh(lw) > 0)


def test_ewma_matches_explicit_weighted_sum_and_reacts_to_recent_shocks():
    r = correlated_returns(7, 200, p=3)
    lam = 0.94
    w = np.array([(1 - lam) * lam ** (len(r) - 1 - t) for t in range(len(r))])
    w /= w.sum()
    expected = sum(w[t] * np.outer(r[t], r[t]) for t in range(len(r)))
    assert re_.ewma_covariance(r, lam) == pytest.approx(expected)
    shocked = r.copy()
    shocked[-5:] *= 5
    assert np.trace(re_.ewma_covariance(shocked)) > 3 * np.trace(re_.ewma_covariance(r))


def test_correlation_from_covariance():
    r = correlated_returns(8)
    corr = re_.correlation_from_covariance(re_.estimate_covariance(r, "sample"))
    assert corr == pytest.approx(np.corrcoef(r, rowvar=False))
    zero = re_.correlation_from_covariance(np.diag([1e-4, 0.0]))
    assert np.all(np.isfinite(zero)) and zero[0, 1] == 0


# --- risk decomposition ----------------------------------------------------

def test_risk_contributions_sum_to_volatility():
    r = correlated_returns(9)
    cov = re_.estimate_covariance(r, "sample")
    w = np.array([0.4, 0.3, 0.2, 0.1])
    d = re_.risk_decomposition(w, cov)
    assert d["volatility"] == pytest.approx(math.sqrt(w @ cov @ w))
    assert d["component"].sum() == pytest.approx(d["volatility"])
    assert d["percent"].sum() == pytest.approx(1.0)
    # Marginal contribution is the gradient of volatility: check by finite differences.
    h = 1e-7
    for i in range(4):
        bump = w.copy()
        bump[i] += h
        fd = (math.sqrt(bump @ cov @ bump) - d["volatility"]) / h
        assert d["marginal"][i] == pytest.approx(fd, rel=1e-4)


def test_diversification_ratio_bounds():
    cov_perfect = np.full((2, 2), 0.04)  # perfectly correlated, same vol
    assert re_.risk_decomposition(np.array([0.5, 0.5]), cov_perfect)["diversificationRatio"] == pytest.approx(1)
    cov_indep = np.diag([0.04, 0.04])
    d = re_.risk_decomposition(np.array([0.5, 0.5]), cov_indep)
    assert d["diversificationRatio"] == pytest.approx(math.sqrt(2))
    assert d["effectiveRiskContributors"] == pytest.approx(2)


# --- performance and tail risk ---------------------------------------------

def test_sharpe_and_sortino_match_definitions():
    r = normal_returns(10, 750, 4e-4, 0.012)
    rf = 0.03
    ex = r - rf / N
    assert re_.sharpe_ratio(r, rf) == pytest.approx(ex.mean() / ex.std(ddof=1) * math.sqrt(N))
    dd = math.sqrt(np.mean(np.minimum(r, 0) ** 2)) * math.sqrt(N)
    assert re_.sortino_ratio(r) == pytest.approx(r.mean() * N / dd)
    assert re_.sharpe_ratio([0.001] * 10) is None
    assert re_.sortino_ratio([0.01, 0.02, 0.0]) is None


def test_max_drawdown_worked_example():
    dd = re_.max_drawdown(re_.simple_returns([100, 120, 90, 95, 130]))
    assert dd["maxDrawdown"] == pytest.approx(-0.25)
    assert (dd["peakIndex"], dd["troughIndex"], dd["recoveryIndex"]) == (1, 2, 4)
    assert re_.max_drawdown(re_.simple_returns([100, 80, 90]))["recoveryIndex"] is None


def test_historical_var_cvar_and_parametric_var():
    r = np.linspace(-0.05, 0.05, 101)
    assert re_.historical_var(r, 0.95) == pytest.approx(0.045)
    assert re_.historical_cvar(r, 0.95) == pytest.approx(-r[r <= -0.045].mean())
    g = normal_returns(11, 1000, 2e-4, 0.01)
    z = NormalDist().inv_cdf(0.01)
    assert re_.parametric_var(g, 0.99) == pytest.approx(-(g.mean() + z * g.std(ddof=1)))
    with pytest.raises(re_.RiskInputError):
        re_.historical_var(r, 1.2)


# --- benchmark -------------------------------------------------------------

def test_beta_alpha_match_ols():
    rng = np.random.default_rng(12)
    b = rng.normal(3e-4, 0.01, 800)
    p = 2e-4 + 1.3 * b + rng.normal(0, 0.004, 800)
    slope, intercept = np.polyfit(b, p, 1)
    out = re_.benchmark_comparison(p, b)
    assert out["beta"] == pytest.approx(slope)
    assert out["alpha"] == pytest.approx(intercept * N)


def test_constant_outperformance_has_no_tracking_error():
    b = normal_returns(13, 500, 3e-4, 0.01)
    out = re_.benchmark_comparison(b + 1e-4, b, 0.02)
    assert out["beta"] == pytest.approx(1)
    assert out["alpha"] == pytest.approx(1e-4 * N)
    assert out["trackingError"] == 0 and out["informationRatio"] is None


# --- report ----------------------------------------------------------------

def test_risk_report_is_complete_and_finite():
    rets = correlated_returns(14, 400, p=3)
    prices = {s: prices_from(rets[:, i]) for i, s in enumerate(["AAA", "BBB", "CCC"])}
    bench = prices_from(normal_returns(15, 400, 3e-4, 0.01))
    rep = re_.risk_report(prices, {"AAA": 0.5, "BBB": 0.3, "CCC": 0.2}, benchmark=bench)
    assert rep["covariance"]["method"] == "ledoit_wolf"
    assert 0 <= rep["covariance"]["shrinkage"] <= 1
    assert sum(rep["riskContributions"]["percent"].values()) == pytest.approx(1)
    assert rep["benchmark"]["beta"] is not None

    def walk(x):
        if isinstance(x, dict):
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
        elif isinstance(x, float):
            assert math.isfinite(x)
    walk(rep)
