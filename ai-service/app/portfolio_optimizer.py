"""Mean-variance (Markowitz) portfolio optimization with SciPy.

Given annualized expected returns ``mu`` and a covariance matrix ``C``:

* **Minimum variance:** minimize w'Cw.
* **Target return:** minimize w'Cw subject to mu'w = target.
* **Efficient frontier:** target-return portfolios from the minimum-variance
  return up to the highest return the constraints allow.
* **Maximum Sharpe (tangency):** maximize (mu'w - rf) / sqrt(w'Cw).

All problems are fully invested (sum w = 1) and accept per-asset bounds
(long-only by default) and group limits such as "at most 60% in equity".
They are solved with SLSQP using analytic gradients; ``closed_form_*`` give the
textbook unconstrained solutions that the tests use to validate the solver.

The results are in-sample: weights fitted on a history look better on that
history than they will out of sample. ``risk_backtesting`` measures the
out-of-sample behaviour. Nothing here is investment advice.
"""
from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field

import numpy as np

from .risk_engine import (
    TRADING_DAYS,
    RiskInputError,
    estimate_covariance,
    normalize_weights,
    returns_matrix,
    risk_decomposition,
)

_TOL = 1e-7


def _scipy():
    """Slow to import, so only a request that optimizes pays for it."""
    from scipy import optimize
    return optimize


class OptimizationError(RuntimeError):
    """Raised when the solver cannot find a feasible optimum."""


@dataclass(frozen=True)
class PortfolioConstraints:
    """Bounds for a fully invested portfolio.

    ``min_weight``/``max_weight`` are a number for every asset or a per-symbol
    mapping (missing symbols use 0 and 1). ``groups`` maps a group name (such as
    an asset class) to its symbols, with optional ``group_min``/``group_max``.
    """

    min_weight: float | Mapping[str, float] = 0.0
    max_weight: float | Mapping[str, float] = 1.0
    groups: Mapping[str, Sequence[str]] = field(default_factory=dict)
    group_min: Mapping[str, float] = field(default_factory=dict)
    group_max: Mapping[str, float] = field(default_factory=dict)

    def bounds(self, symbols: Sequence[str]) -> list[tuple[float, float]]:
        def pick(value, symbol, default):
            return float(value.get(symbol, default)) if isinstance(value, Mapping) else float(value)
        out = [(pick(self.min_weight, s, 0.0), pick(self.max_weight, s, 1.0)) for s in symbols]
        for lo, hi in out:
            if not (math.isfinite(lo) and math.isfinite(hi)) or lo > hi:
                raise RiskInputError("each asset needs min_weight <= max_weight")
        if sum(lo for lo, _ in out) > 1 + 1e-9 or sum(hi for _, hi in out) < 1 - 1e-9:
            raise RiskInputError("weight bounds cannot sum to 1: the constraints are infeasible")
        return out

    def group_rows(self, symbols: Sequence[str]) -> list[tuple[np.ndarray, float, float]]:
        """(indicator vector, lower, upper) per group."""
        rows = []
        for name, members in self.groups.items():
            unknown = set(members) - set(symbols)
            if unknown:
                raise RiskInputError(f"group {name!r} refers to unknown symbols: {sorted(unknown)}")
            mask = np.array([1.0 if s in members else 0.0 for s in symbols])
            lo = float(self.group_min.get(name, 0.0))
            hi = float(self.group_max.get(name, 1.0))
            if lo > hi:
                raise RiskInputError(f"group {name!r} needs group_min <= group_max")
            rows.append((mask, lo, hi))
        for name in set(self.group_min) | set(self.group_max):
            if name not in self.groups:
                raise RiskInputError(f"limit given for undefined group {name!r}")
        return rows


DEFAULT_CONSTRAINTS = PortfolioConstraints()  # long-only, fully invested


# --------------------------------------------------------------------------
# Closed-form references (unconstrained, short sales allowed)
# --------------------------------------------------------------------------

def closed_form_min_variance(cov: np.ndarray) -> np.ndarray:
    """w = C^-1 1 / (1' C^-1 1)."""
    x = np.linalg.solve(cov, np.ones(cov.shape[0]))
    return x / x.sum()


def closed_form_tangency(mu: np.ndarray, cov: np.ndarray, risk_free_rate: float = 0.0) -> np.ndarray:
    """w = C^-1 (mu - rf) / 1' C^-1 (mu - rf)."""
    x = np.linalg.solve(cov, mu - risk_free_rate)
    return x / x.sum()


# --------------------------------------------------------------------------
# Solver core
# --------------------------------------------------------------------------

def _linear_constraints(symbols: Sequence[str], cons: PortfolioConstraints) -> list[dict]:
    out: list[dict] = [{"type": "eq", "fun": lambda w: w.sum() - 1.0,
                        "jac": lambda w: np.ones_like(w)}]
    for mask, lo, hi in cons.group_rows(symbols):
        out.append({"type": "ineq", "fun": lambda w, m=mask, h=hi: h - m @ w,
                    "jac": lambda w, m=mask: -m})
        out.append({"type": "ineq", "fun": lambda w, m=mask, l=lo: m @ w - l,
                    "jac": lambda w, m=mask: m})
    return out


def _feasible_start(symbols: Sequence[str], cons: PortfolioConstraints) -> np.ndarray:
    """A feasible point from a linear program (also proves feasibility)."""
    n = len(symbols)
    a_ub, b_ub = [], []
    for mask, lo, hi in cons.group_rows(symbols):
        a_ub += [mask, -mask]
        b_ub += [hi, -lo]
    res = _scipy().linprog(np.zeros(n), A_ub=np.array(a_ub) if a_ub else None,
                  b_ub=np.array(b_ub) if b_ub else None,
                  A_eq=np.ones((1, n)), b_eq=[1.0], bounds=cons.bounds(symbols), method="highs")
    if not res.success:
        raise RiskInputError("the weight and group constraints are infeasible")
    # Pull towards equal weights so SLSQP starts in the interior when possible.
    equal = np.full(n, 1.0 / n)
    if _is_feasible(equal, symbols, cons):
        return equal
    return res.x


def _is_feasible(w: np.ndarray, symbols: Sequence[str], cons: PortfolioConstraints,
                 tol: float = 1e-6) -> bool:
    if abs(w.sum() - 1) > tol:
        return False
    for wi, (lo, hi) in zip(w, cons.bounds(symbols)):
        if wi < lo - tol or wi > hi + tol:
            return False
    return all(lo - tol <= m @ w <= hi + tol for m, lo, hi in cons.group_rows(symbols))


def _solve(fun, jac, start: np.ndarray, symbols: Sequence[str], cons: PortfolioConstraints,
           extra: Sequence[dict] = ()) -> np.ndarray:
    res = _scipy().minimize(fun, start, jac=jac, method="SLSQP", bounds=cons.bounds(symbols),
                   constraints=_linear_constraints(symbols, cons) + list(extra),
                   options={"ftol": 1e-15, "maxiter": 2000})
    w = np.asarray(res.x, dtype=float)
    if not _is_feasible(w, symbols, cons, 1e-6):
        raise OptimizationError(f"optimizer did not converge: {res.message}")
    lo_hi = np.array(cons.bounds(symbols))
    return np.clip(w, lo_hi[:, 0], lo_hi[:, 1])


def _check_inputs(mu: np.ndarray | None, cov: np.ndarray, symbols: Sequence[str]) -> None:
    cov = np.asarray(cov, dtype=float)
    n = len(symbols)
    if cov.shape != (n, n) or not np.all(np.isfinite(cov)):
        raise RiskInputError("covariance must be a finite n x n matrix")
    if not np.allclose(cov, cov.T, atol=1e-12):
        raise RiskInputError("covariance must be symmetric")
    if mu is not None and (np.shape(mu) != (n,) or not np.all(np.isfinite(mu))):
        raise RiskInputError("expected returns must be a finite vector of length n")


# --------------------------------------------------------------------------
# Optimizers
# --------------------------------------------------------------------------

def min_variance(cov: np.ndarray, symbols: Sequence[str],
                 cons: PortfolioConstraints = DEFAULT_CONSTRAINTS) -> np.ndarray:
    cov = np.asarray(cov, dtype=float)
    _check_inputs(None, cov, symbols)
    return _solve(lambda w: w @ cov @ w, lambda w: 2 * cov @ w,
                  _feasible_start(symbols, cons), symbols, cons)


def max_return(mu: np.ndarray, symbols: Sequence[str],
               cons: PortfolioConstraints = DEFAULT_CONSTRAINTS) -> np.ndarray:
    """Highest expected return the constraints allow (a linear program)."""
    n = len(symbols)
    a_ub, b_ub = [], []
    for mask, lo, hi in cons.group_rows(symbols):
        a_ub += [mask, -mask]
        b_ub += [hi, -lo]
    res = _scipy().linprog(-np.asarray(mu, dtype=float), A_ub=np.array(a_ub) if a_ub else None,
                  b_ub=np.array(b_ub) if b_ub else None, A_eq=np.ones((1, n)), b_eq=[1.0],
                  bounds=cons.bounds(symbols), method="highs")
    if not res.success:
        raise RiskInputError("the weight and group constraints are infeasible")
    return res.x


def target_return(mu: np.ndarray, cov: np.ndarray, target: float, symbols: Sequence[str],
                  cons: PortfolioConstraints = DEFAULT_CONSTRAINTS,
                  start: np.ndarray | None = None) -> np.ndarray:
    """Minimum-variance weights with expected return exactly ``target``."""
    mu, cov = np.asarray(mu, dtype=float), np.asarray(cov, dtype=float)
    _check_inputs(mu, cov, symbols)
    eq = {"type": "eq", "fun": lambda w: mu @ w - target, "jac": lambda w: mu}
    x0 = _feasible_start(symbols, cons) if start is None else start
    return _solve(lambda w: w @ cov @ w, lambda w: 2 * cov @ w, x0, symbols, cons, [eq])


def portfolio_point(w: np.ndarray, mu: np.ndarray, cov: np.ndarray,
                    risk_free_rate: float = 0.0) -> dict:
    vol = math.sqrt(max(float(w @ cov @ w), 0.0))
    ret = float(mu @ w)
    return {"expectedReturn": ret, "volatility": vol,
            "sharpeRatio": (ret - risk_free_rate) / vol if vol > 0 else None}


def efficient_frontier(mu: np.ndarray, cov: np.ndarray, symbols: Sequence[str],
                       cons: PortfolioConstraints = DEFAULT_CONSTRAINTS,
                       risk_free_rate: float = 0.0, points: int = 25) -> list[dict]:
    """Frontier from the minimum-variance portfolio to the maximum-return portfolio."""
    mu, cov = np.asarray(mu, dtype=float), np.asarray(cov, dtype=float)
    _check_inputs(mu, cov, symbols)
    if points < 2:
        raise RiskInputError("the frontier needs at least two points")
    w_min = min_variance(cov, symbols, cons)
    r_lo, r_hi = float(mu @ w_min), float(mu @ max_return(mu, symbols, cons))
    frontier, w = [], w_min
    for target in np.linspace(r_lo, r_hi, points):
        w = w_min if target == r_lo else target_return(mu, cov, float(target), symbols, cons, w)
        frontier.append({**portfolio_point(w, mu, cov, risk_free_rate),
                         "weights": dict(zip(symbols, w.tolist()))})
    return frontier


def max_sharpe(mu: np.ndarray, cov: np.ndarray, symbols: Sequence[str],
               cons: PortfolioConstraints = DEFAULT_CONSTRAINTS,
               risk_free_rate: float = 0.0, frontier_points: int = 25) -> np.ndarray:
    """Tangency portfolio under the constraints.

    The Sharpe ratio is not concave in w, so a single local solve can stall. The
    maximum-Sharpe portfolio lies on the efficient frontier: we trace the frontier,
    take its best point and polish it by maximizing the Sharpe ratio directly.
    """
    mu, cov = np.asarray(mu, dtype=float), np.asarray(cov, dtype=float)
    frontier = efficient_frontier(mu, cov, symbols, cons, risk_free_rate, frontier_points)
    best = max(frontier, key=lambda p: -math.inf if p["sharpeRatio"] is None else p["sharpeRatio"])
    start = np.array([best["weights"][s] for s in symbols])
    excess = mu - risk_free_rate

    def neg_sharpe(w):
        vol = math.sqrt(max(float(w @ cov @ w), 1e-300))
        return -(excess @ w) / vol

    def neg_sharpe_grad(w):
        var = max(float(w @ cov @ w), 1e-300)
        vol = math.sqrt(var)
        return -(excess * vol - (excess @ w) * (cov @ w) / vol) / var

    polished = _solve(neg_sharpe, neg_sharpe_grad, start, symbols, cons)
    return polished if neg_sharpe(polished) <= neg_sharpe(start) else start


# --------------------------------------------------------------------------
# Report
# --------------------------------------------------------------------------

def expected_returns(rets: np.ndarray, periods_per_year: int = TRADING_DAYS) -> np.ndarray:
    """Historical arithmetic mean return, annualized."""
    return np.asarray(rets, dtype=float).mean(axis=0) * periods_per_year


def _describe(name_w: np.ndarray, symbols, mu, cov, rf) -> dict:
    dec = risk_decomposition(name_w, cov)
    return {**portfolio_point(name_w, mu, cov, rf),
            "weights": dict(zip(symbols, name_w.tolist())),
            "riskContributionPercent": dict(zip(symbols, np.asarray(dec["percent"]).tolist())),
            "diversificationRatio": dec["diversificationRatio"]}


def optimization_report(prices: Mapping[str, Sequence[float]],
                        cons: PortfolioConstraints = DEFAULT_CONSTRAINTS,
                        current_weights: Mapping[str, float] | None = None,
                        risk_free_rate: float = 0.0, covariance_method: str = "ledoit_wolf",
                        periods_per_year: int = TRADING_DAYS, frontier_points: int = 25) -> dict:
    """Minimum-variance and maximum-Sharpe portfolios, the frontier, and where the
    current weights sit relative to it."""
    symbols, rets = returns_matrix(prices)
    if len(symbols) < 2:
        raise RiskInputError("optimization needs at least two assets")
    mu = expected_returns(rets, periods_per_year)
    cov = estimate_covariance(rets, covariance_method, periods_per_year)
    frontier = efficient_frontier(mu, cov, symbols, cons, risk_free_rate, frontier_points)
    w_min = min_variance(cov, symbols, cons)
    w_tan = max_sharpe(mu, cov, symbols, cons, risk_free_rate, frontier_points)

    report = {
        "symbols": symbols,
        "covarianceMethod": covariance_method,
        "expectedReturns": dict(zip(symbols, mu.tolist())),
        "minVariance": _describe(w_min, symbols, mu, cov, risk_free_rate),
        "maxSharpe": _describe(w_tan, symbols, mu, cov, risk_free_rate),
        "frontier": frontier,
        "current": None,
        "inSample": True,
    }
    if current_weights is not None:
        w_cur = normalize_weights(symbols, current_weights)
        cur = _describe(w_cur, symbols, mu, cov, risk_free_rate)
        # Lowest volatility achievable at the current expected return (if reachable).
        r_lo = frontier[0]["expectedReturn"]
        r_hi = frontier[-1]["expectedReturn"]
        if r_lo - 1e-12 <= cur["expectedReturn"] <= r_hi + 1e-12:
            w_eff = target_return(mu, cov, min(max(cur["expectedReturn"], r_lo), r_hi), symbols, cons)
            cur["frontierVolatilityAtSameReturn"] = portfolio_point(w_eff, mu, cov)["volatility"]
            cur["excessVolatility"] = cur["volatility"] - cur["frontierVolatilityAtSameReturn"]
        report["current"] = cur
    return report
