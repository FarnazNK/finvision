"""Optimizer checks against closed-form solutions, brute force and frontier geometry."""
import math
from itertools import pairwise, product

import numpy as np
import pytest

from app import portfolio_optimizer as po
from app.risk_engine import RiskInputError

SYMS3 = ["A", "B", "C"]
MU3 = np.array([0.10, 0.06, 0.08])
COV3 = np.array([[0.0400, 0.0060, 0.0100],
                 [0.0060, 0.0100, 0.0030],
                 [0.0100, 0.0030, 0.0225]])
LOOSE = po.PortfolioConstraints(min_weight=-5.0, max_weight=5.0)


def sharpe(w, mu=MU3, cov=COV3, rf=0.0):
    return (mu @ w - rf) / math.sqrt(w @ cov @ w)


# --- closed forms ----------------------------------------------------------

def test_unconstrained_min_variance_matches_closed_form():
    w = po.min_variance(COV3, SYMS3, LOOSE)
    assert w == pytest.approx(po.closed_form_min_variance(COV3), abs=1e-6)


def test_unconstrained_max_sharpe_matches_tangency_portfolio():
    rf = 0.02
    w = po.max_sharpe(MU3, COV3, SYMS3, LOOSE, rf)
    assert w == pytest.approx(po.closed_form_tangency(MU3, COV3, rf), abs=1e-5)


def test_long_only_matches_closed_form_when_bounds_do_not_bind():
    # Closed-form weights here are all positive, so long-only gives the same answer.
    ref = po.closed_form_min_variance(COV3)
    assert np.all(ref > 0)
    assert po.min_variance(COV3, SYMS3) == pytest.approx(ref, abs=1e-6)


def test_two_uncorrelated_assets():
    cov = np.diag([0.04, 0.01])
    assert po.min_variance(cov, ["X", "Y"]) == pytest.approx([0.2, 0.8], abs=1e-7)


# --- constraints -----------------------------------------------------------

def test_weight_cap_binds_and_is_respected():
    cov = np.diag([0.04, 0.01])
    w = po.min_variance(cov, ["X", "Y"], po.PortfolioConstraints(max_weight=0.6))
    assert w == pytest.approx([0.4, 0.6], abs=1e-7)


def test_group_limit_binds():
    cons = po.PortfolioConstraints(groups={"bonds": ["B"]}, group_max={"bonds": 0.3})
    w = po.min_variance(COV3, SYMS3, cons)
    assert w[1] <= 0.3 + 1e-8
    assert w[1] == pytest.approx(0.3, abs=1e-6)  # B is the low-risk asset, so the cap binds
    assert w.sum() == pytest.approx(1)


def test_group_minimum_binds():
    cons = po.PortfolioConstraints(groups={"growth": ["A", "C"]}, group_min={"growth": 0.7})
    w = po.min_variance(COV3, SYMS3, cons)
    assert w[0] + w[2] == pytest.approx(0.7, abs=1e-6)


@pytest.mark.parametrize("cons", [
    po.PortfolioConstraints(max_weight=0.3),                                       # 3 x 0.3 < 1
    po.PortfolioConstraints(min_weight=0.5),                                       # 3 x 0.5 > 1
    po.PortfolioConstraints(groups={"g": ["A", "B"]}, group_max={"g": 0.2},
                            max_weight={"C": 0.5}),                                # 0.2 + 0.5 < 1
    po.PortfolioConstraints(groups={"g": ["Z"]}),                                  # unknown symbol
])
def test_infeasible_constraints_are_rejected(cons):
    with pytest.raises(RiskInputError):
        po.min_variance(COV3, SYMS3, cons)


# --- max Sharpe and frontier -----------------------------------------------

def test_long_only_max_sharpe_beats_brute_force_grid():
    rf = 0.01
    w = po.max_sharpe(MU3, COV3, SYMS3, risk_free_rate=rf)
    assert np.all(w >= -1e-9) and w.sum() == pytest.approx(1)
    best = sharpe(w, rf=rf)
    step = 0.01
    for i, j in product(range(101), repeat=2):
        a, b = i * step, j * step
        if a + b <= 1 + 1e-12:
            assert sharpe(np.array([a, b, 1 - a - b]), rf=rf) <= best + 1e-9


def test_capped_max_sharpe_beats_brute_force_grid():
    cons = po.PortfolioConstraints(max_weight=0.5)
    w = po.max_sharpe(MU3, COV3, SYMS3, cons)
    assert w.max() <= 0.5 + 1e-8
    best = sharpe(w)
    for i, j in product(range(51), repeat=2):
        a, b = i * 0.01, j * 0.01
        c = 1 - a - b
        if 0 <= c <= 0.5:
            assert sharpe(np.array([a, b, c])) <= best + 1e-9


def test_efficient_frontier_geometry():
    frontier = po.efficient_frontier(MU3, COV3, SYMS3, points=20)
    rets = [p["expectedReturn"] for p in frontier]
    vols = [p["volatility"] for p in frontier]
    assert rets == sorted(rets)
    assert all(v2 >= v1 - 1e-9 for v1, v2 in pairwise(vols))  # risk rises with return
    assert rets[-1] == pytest.approx(MU3.max())                    # ends at the max-return asset
    w_min = po.min_variance(COV3, SYMS3)
    assert vols[0] == pytest.approx(math.sqrt(w_min @ COV3 @ w_min), abs=1e-9)
    for p in frontier:
        w = np.array(list(p["weights"].values()))
        assert w.sum() == pytest.approx(1) and np.all(w >= -1e-9)


def test_frontier_points_are_efficient_against_random_portfolios():
    frontier = po.efficient_frontier(MU3, COV3, SYMS3, points=30)
    rng = np.random.default_rng(1)
    for w in rng.dirichlet(np.ones(3), 2000):
        r, v = MU3 @ w, math.sqrt(w @ COV3 @ w)
        # Frontier vol at this return (interpolated) must not exceed the random portfolio's vol.
        rets = [p["expectedReturn"] for p in frontier]
        if rets[0] <= r <= rets[-1]:
            fv = np.interp(r, rets, [p["volatility"] for p in frontier])
            assert fv <= v + 2e-4


def test_max_sharpe_dominates_every_frontier_point():
    rf = 0.02
    w = po.max_sharpe(MU3, COV3, SYMS3, risk_free_rate=rf)
    for p in po.efficient_frontier(MU3, COV3, SYMS3, risk_free_rate=rf, points=40):
        assert p["sharpeRatio"] <= sharpe(w, rf=rf) + 1e-9


def test_target_return_hits_target():
    w = po.target_return(MU3, COV3, 0.08, SYMS3)
    assert MU3 @ w == pytest.approx(0.08, abs=1e-8)


# --- report ----------------------------------------------------------------

def test_optimization_report_with_current_portfolio():
    rng = np.random.default_rng(2)
    rets = rng.multivariate_normal(MU3 / 252, COV3 / 252, 750)
    prices = {s: list(100 * np.cumprod(1 + rets[:, i])) for i, s in enumerate(SYMS3)}
    rep = po.optimization_report(prices, current_weights={"A": 0.6, "B": 0.2, "C": 0.2},
                                 risk_free_rate=0.01, frontier_points=15)
    assert len(rep["frontier"]) == 15
    assert rep["minVariance"]["volatility"] <= rep["maxSharpe"]["volatility"] + 1e-12
    assert rep["maxSharpe"]["sharpeRatio"] >= rep["current"]["sharpeRatio"] - 1e-9
    assert rep["current"]["excessVolatility"] >= -1e-9
    assert sum(rep["maxSharpe"]["riskContributionPercent"].values()) == pytest.approx(1)
