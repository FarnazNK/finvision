"""Deterministic risk and performance analytics over price histories.

Everything here is a pure function of the prices passed in: no network calls,
no randomness and no state. The functions are descriptive and historical. They
measure what a set of weights *did* over a period; they do not forecast and
they are not investment advice.

Conventions (checked by ``tests/test_risk.py``):

* **Returns** are simple period returns, ``p[t] / p[t-1] - 1``.
* **Annualization** uses ``periods_per_year`` (252 trading days by default):
  mean x N for returns, standard deviation x sqrt(N) for volatility.
* **Volatility and covariance** use the sample estimator (``ddof=1``).
* **Rates** (``risk_free_rate``) are annual and converted to a per-period rate
  by simple division, ``rf / N``.
* **Losses** (VaR, CVaR) are reported as positive fractions: 0.021 means a
  2.1% loss over one period.
* **Portfolio returns** hold constant weights each period (the portfolio is
  rebalanced back to its weights every period). ``backtest`` models drift and
  periodic rebalancing explicitly.
"""
from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from statistics import NormalDist

import numpy as np

TRADING_DAYS = 252
# Dispersion below this (per period) is floating-point noise, not risk.
_ZERO_DISPERSION = 1e-12


class RiskInputError(ValueError):
    """Raised when price or weight inputs cannot produce a valid result."""


# --------------------------------------------------------------------------
# Input handling
# --------------------------------------------------------------------------

def _as_prices(prices: Sequence[float], name: str = "prices") -> np.ndarray:
    arr = np.asarray(prices, dtype=float)
    if arr.ndim != 1 or arr.size < 2:
        raise RiskInputError(f"{name} needs at least two observations")
    if not np.all(np.isfinite(arr)) or np.any(arr <= 0):
        raise RiskInputError(f"{name} must be finite and strictly positive")
    return arr


def _as_returns(returns: Sequence[float]) -> np.ndarray:
    arr = np.asarray(returns, dtype=float)
    if arr.ndim != 1 or arr.size < 2:
        raise RiskInputError("at least two returns are required")
    if not np.all(np.isfinite(arr)):
        raise RiskInputError("returns must be finite")
    return arr


def _price_matrix(prices: Mapping[str, Sequence[float]]) -> tuple[list[str], np.ndarray]:
    """Symbols and a (periods x assets) price matrix with aligned rows."""
    if not prices:
        raise RiskInputError("at least one price series is required")
    symbols = list(prices)
    columns = [_as_prices(prices[s], f"prices for {s}") for s in symbols]
    if len({c.size for c in columns}) != 1:
        raise RiskInputError("all price series must have the same length")
    return symbols, np.column_stack(columns)


def _normalize_weights(symbols: Sequence[str], weights: Mapping[str, float] | None) -> np.ndarray:
    if weights is None:
        return np.full(len(symbols), 1.0 / len(symbols))
    unknown = set(weights) - set(symbols)
    if unknown:
        raise RiskInputError(f"weights refer to unknown symbols: {sorted(unknown)}")
    w = np.array([float(weights.get(s, 0.0)) for s in symbols])
    if not np.all(np.isfinite(w)) or np.any(w < 0):
        raise RiskInputError("weights must be finite and non-negative")
    total = w.sum()
    if total <= 0:
        raise RiskInputError("weights must not all be zero")
    return w / total


# --------------------------------------------------------------------------
# Returns
# --------------------------------------------------------------------------

def simple_returns(prices: Sequence[float]) -> np.ndarray:
    p = _as_prices(prices)
    return p[1:] / p[:-1] - 1.0


def asset_returns(prices: Mapping[str, Sequence[float]]) -> tuple[list[str], np.ndarray]:
    """Symbols and a (periods-1 x assets) matrix of simple returns."""
    symbols, matrix = _price_matrix(prices)
    return symbols, matrix[1:] / matrix[:-1] - 1.0


def portfolio_returns(returns_matrix: np.ndarray, weights: np.ndarray) -> np.ndarray:
    """Constant-weight portfolio returns (rebalanced to ``weights`` every period)."""
    return np.asarray(returns_matrix, dtype=float) @ np.asarray(weights, dtype=float)


def cumulative_returns(returns: Sequence[float]) -> np.ndarray:
    """Growth of 1 minus 1 after each period: ``prod(1 + r) - 1``."""
    return np.cumprod(1.0 + _as_returns(returns)) - 1.0


def total_return(returns: Sequence[float]) -> float:
    return float(cumulative_returns(returns)[-1])


def annualized_return(returns: Sequence[float], periods_per_year: int = TRADING_DAYS) -> float:
    """Geometric (compound) annual growth rate."""
    r = _as_returns(returns)
    growth = float(np.prod(1.0 + r))
    if growth <= 0:
        return -1.0
    return growth ** (periods_per_year / r.size) - 1.0


def annualized_volatility(returns: Sequence[float], periods_per_year: int = TRADING_DAYS) -> float:
    return float(np.std(_as_returns(returns), ddof=1) * math.sqrt(periods_per_year))


# --------------------------------------------------------------------------
# Risk-adjusted performance
# --------------------------------------------------------------------------

def sharpe_ratio(returns: Sequence[float], risk_free_rate: float = 0.0,
                 periods_per_year: int = TRADING_DAYS) -> float | None:
    """Annualized Sharpe ratio: mean excess return / volatility of excess return.

    Returns ``None`` when volatility is zero, where the ratio is undefined.
    """
    excess = _as_returns(returns) - risk_free_rate / periods_per_year
    sd = float(np.std(excess, ddof=1))
    if sd < _ZERO_DISPERSION:
        return None
    return float(np.mean(excess) / sd * math.sqrt(periods_per_year))


def downside_deviation(returns: Sequence[float], target_rate: float = 0.0,
                       periods_per_year: int = TRADING_DAYS) -> float:
    """Annualized downside deviation below a per-year target, over all periods."""
    shortfall = np.minimum(_as_returns(returns) - target_rate / periods_per_year, 0.0)
    return float(math.sqrt(np.mean(shortfall ** 2)) * math.sqrt(periods_per_year))


def sortino_ratio(returns: Sequence[float], risk_free_rate: float = 0.0,
                  periods_per_year: int = TRADING_DAYS) -> float | None:
    """Annualized Sortino ratio, using the risk-free rate as the target.

    Returns ``None`` when there are no returns below the target.
    """
    r = _as_returns(returns)
    dd = downside_deviation(r, risk_free_rate, periods_per_year)
    if dd < _ZERO_DISPERSION:
        return None
    mean_excess = float(np.mean(r - risk_free_rate / periods_per_year)) * periods_per_year
    return mean_excess / dd


def max_drawdown(returns: Sequence[float]) -> dict:
    """Largest peak-to-trough fall of the cumulative value, as a negative fraction.

    Indices refer to the value series ``[1, (1+r1), (1+r1)(1+r2), ...]``, so index 0
    is the starting value. ``recoveryIndex`` is ``None`` if the old peak was never
    regained.
    """
    values = np.concatenate([[1.0], np.cumprod(1.0 + _as_returns(returns))])
    running_peak = np.maximum.accumulate(values)
    drawdowns = values / running_peak - 1.0
    trough = int(np.argmin(drawdowns))
    if drawdowns[trough] == 0:
        return {"maxDrawdown": 0.0, "peakIndex": None, "troughIndex": None, "recoveryIndex": None}
    peak = int(np.argmax(values[: trough + 1]))
    recovered = np.nonzero(values[trough:] >= values[peak])[0]
    recovery = int(trough + recovered[0]) if recovered.size else None
    return {"maxDrawdown": float(drawdowns[trough]), "peakIndex": peak,
            "troughIndex": trough, "recoveryIndex": recovery}


# --------------------------------------------------------------------------
# Tail risk
# --------------------------------------------------------------------------

def _check_confidence(confidence: float) -> None:
    if not 0.5 < confidence < 1:
        raise RiskInputError("confidence must be between 0.5 and 1")


def historical_var(returns: Sequence[float], confidence: float = 0.95) -> float:
    """One-period historical Value at Risk: the loss not exceeded with ``confidence``.

    Uses the linearly interpolated empirical quantile of returns.
    """
    _check_confidence(confidence)
    return float(-np.quantile(_as_returns(returns), 1.0 - confidence))


def historical_cvar(returns: Sequence[float], confidence: float = 0.95) -> float:
    """Conditional VaR (expected shortfall): the mean loss on periods at or beyond VaR."""
    r = _as_returns(returns)
    var = historical_var(r, confidence)
    tail = r[r <= -var]
    return float(-tail.mean()) if tail.size else var


def parametric_var(returns: Sequence[float], confidence: float = 0.95) -> float:
    """One-period Gaussian VaR from the sample mean and standard deviation."""
    _check_confidence(confidence)
    r = _as_returns(returns)
    z = NormalDist().inv_cdf(1.0 - confidence)
    return float(-(np.mean(r) + z * np.std(r, ddof=1)))


# --------------------------------------------------------------------------
# Co-movement
# --------------------------------------------------------------------------

def covariance_matrix(returns_matrix: np.ndarray, periods_per_year: int = TRADING_DAYS) -> np.ndarray:
    """Annualized sample covariance matrix of asset returns."""
    r = np.asarray(returns_matrix, dtype=float)
    if r.ndim != 2 or r.shape[0] < 2:
        raise RiskInputError("at least two periods of returns are required")
    return np.atleast_2d(np.cov(r, rowvar=False, ddof=1)) * periods_per_year


def correlation_matrix(returns_matrix: np.ndarray) -> np.ndarray:
    """Pearson correlation matrix; an asset with zero variance gets 0 off-diagonal."""
    cov = covariance_matrix(returns_matrix, 1)
    sd = np.sqrt(np.diag(cov))
    with np.errstate(divide="ignore", invalid="ignore"):
        corr = cov / np.outer(sd, sd)
    corr = np.where(np.isfinite(corr), corr, 0.0)
    np.fill_diagonal(corr, 1.0)
    return np.clip(corr, -1.0, 1.0)


# --------------------------------------------------------------------------
# Benchmark comparison
# --------------------------------------------------------------------------

def benchmark_comparison(returns: Sequence[float], benchmark_returns: Sequence[float],
                         risk_free_rate: float = 0.0,
                         periods_per_year: int = TRADING_DAYS) -> dict:
    """CAPM beta and Jensen's alpha, tracking error and information ratio.

    * ``beta`` = cov(portfolio, benchmark) / var(benchmark).
    * ``alpha`` is annualized Jensen's alpha:
      ``N * [mean(rp - rf) - beta * mean(rb - rf)]``.
    * ``trackingError`` is the annualized volatility of ``rp - rb``, and
      ``informationRatio`` the annualized mean of ``rp - rb`` divided by it.
    """
    rp, rb = _as_returns(returns), _as_returns(benchmark_returns)
    if rp.size != rb.size:
        raise RiskInputError("portfolio and benchmark need the same number of returns")
    rf = risk_free_rate / periods_per_year
    var_b = float(np.var(rb, ddof=1))
    if var_b < _ZERO_DISPERSION ** 2:
        raise RiskInputError("benchmark returns have zero variance")
    beta = float(np.cov(rp, rb, ddof=1)[0, 1] / var_b)
    alpha = float((np.mean(rp - rf) - beta * np.mean(rb - rf)) * periods_per_year)
    active = rp - rb
    te = float(np.std(active, ddof=1) * math.sqrt(periods_per_year))
    if te < _ZERO_DISPERSION:
        te = 0.0
    corr = float(np.corrcoef(rp, rb)[0, 1]) if np.std(rp) >= _ZERO_DISPERSION else 0.0
    return {
        "beta": beta,
        "alpha": alpha,
        "correlation": corr,
        "rSquared": corr ** 2,
        "trackingError": te,
        "informationRatio": (float(np.mean(active) * periods_per_year / te)
                             if te >= _ZERO_DISPERSION else None),
        "portfolioTotalReturn": total_return(rp),
        "benchmarkTotalReturn": total_return(rb),
        "excessTotalReturn": total_return(rp) - total_return(rb),
        "portfolioAnnualizedReturn": annualized_return(rp, periods_per_year),
        "benchmarkAnnualizedReturn": annualized_return(rb, periods_per_year),
    }


# --------------------------------------------------------------------------
# Portfolio optimization (long-only, fully invested, optional weight cap)
# --------------------------------------------------------------------------

def _project_capped_simplex(v: np.ndarray, cap: float) -> np.ndarray:
    """Euclidean projection onto {w : 0 <= w_i <= cap, sum(w) = 1} by bisection."""
    lo, hi = float(v.min()) - cap, float(v.max())
    for _ in range(100):
        tau = 0.5 * (lo + hi)
        if np.clip(v - tau, 0.0, cap).sum() > 1.0:
            lo = tau
        else:
            hi = tau
    w = np.clip(v - 0.5 * (lo + hi), 0.0, cap)
    return w / w.sum()


def _check_cap(n_assets: int, max_weight: float) -> None:
    if not 0 < max_weight <= 1:
        raise RiskInputError("maxWeight must be in (0, 1]")
    if max_weight * n_assets < 1 - 1e-12:
        raise RiskInputError("maxWeight is too small for the weights to sum to 1")


def _mean_variance_weights(cov: np.ndarray, mu: np.ndarray, risk_aversion_inv: float,
                           cap: float, start: np.ndarray | None = None,
                           max_iter: int = 20_000, tol: float = 1e-13) -> np.ndarray:
    """Minimize ``w' C w - lam * mu' w`` over the capped simplex (projected gradient).

    The objective is convex, so projected gradient descent with step 1/L converges
    to the global minimum.
    """
    n = cov.shape[0]
    lipschitz = 2.0 * float(np.abs(cov).sum(axis=1).max()) or 1.0
    step = 1.0 / lipschitz
    w = _project_capped_simplex(np.full(n, 1.0 / n) if start is None else start, cap)
    for _ in range(max_iter):
        grad = 2.0 * cov @ w - risk_aversion_inv * mu
        nxt = _project_capped_simplex(w - step * grad, cap)
        if float(np.abs(nxt - w).max()) < tol:
            return nxt
        w = nxt
    return w


def _clean(w: np.ndarray) -> np.ndarray:
    w = np.where(w < 1e-10, 0.0, w)
    return w / w.sum()


def min_variance_weights(returns_matrix: np.ndarray, max_weight: float = 1.0) -> np.ndarray:
    r = np.asarray(returns_matrix, dtype=float)
    _check_cap(r.shape[1], max_weight)
    cov = covariance_matrix(r, 1)
    return _clean(_mean_variance_weights(cov, np.zeros(r.shape[1]), 0.0, max_weight))


def max_sharpe_weights(returns_matrix: np.ndarray, risk_free_rate: float = 0.0,
                       max_weight: float = 1.0,
                       periods_per_year: int = TRADING_DAYS) -> np.ndarray:
    """Long-only weights with the highest historical Sharpe ratio.

    The maximum-Sharpe portfolio lies on the efficient frontier, so we trace the
    frontier (convex mean-variance problems over a log grid of risk tolerance,
    warm-started) and refine around the best point with a golden-section search.
    """
    r = np.asarray(returns_matrix, dtype=float)
    _check_cap(r.shape[1], max_weight)
    cov = covariance_matrix(r, 1)
    mu = r.mean(axis=0) - risk_free_rate / periods_per_year

    def sharpe_of(w: np.ndarray) -> float:
        sd = math.sqrt(max(float(w @ cov @ w), 0.0))
        return float(w @ mu) / sd if sd > 0 else -math.inf

    scale = 2.0 * float(np.abs(cov).sum(axis=1).max()) / max(float(np.abs(mu).max()), 1e-18)
    grid = [0.0] + list(scale * np.logspace(-6, 3, 46))
    best_w, best_s, best_k, w = None, -math.inf, 0, None
    for k, lam in enumerate(grid):
        w = _mean_variance_weights(cov, mu, lam, max_weight, start=w)
        s = sharpe_of(w)
        if s > best_s + 1e-15:
            best_w, best_s, best_k = w, s, k

    lo = grid[max(best_k - 1, 0)]
    hi = grid[min(best_k + 1, len(grid) - 1)]
    golden = (math.sqrt(5) - 1) / 2
    for _ in range(40):
        if hi - lo <= 1e-12 * max(hi, 1.0):
            break
        a, b = hi - golden * (hi - lo), lo + golden * (hi - lo)
        wa = _mean_variance_weights(cov, mu, a, max_weight, start=best_w)
        wb = _mean_variance_weights(cov, mu, b, max_weight, start=best_w)
        sa, sb = sharpe_of(wa), sharpe_of(wb)
        for cand, s in ((wa, sa), (wb, sb)):
            if s > best_s:
                best_w, best_s = cand, s
        if sa >= sb:
            hi = b
        else:
            lo = a
    return _clean(best_w)


# --------------------------------------------------------------------------
# Historical backtesting
# --------------------------------------------------------------------------

def backtest(prices: Mapping[str, Sequence[float]], weights: Mapping[str, float] | None = None,
             rebalance_every: int = 21, cost_bps: float = 0.0,
             strategy: str = "fixed", lookback: int = 126, max_weight: float = 1.0,
             risk_free_rate: float = 0.0,
             periods_per_year: int = TRADING_DAYS) -> dict:
    """Simulate holding a portfolio through the price history.

    * ``strategy="fixed"`` targets ``weights`` (equal weights if omitted).
    * ``strategy="min_variance"`` is walk-forward: at each rebalance it estimates
      minimum-variance weights from the previous ``lookback`` returns only, so no
      future price is ever used (no look-ahead). Until enough history exists it
      holds equal weights.
    * Between rebalances holdings drift with prices. ``rebalance_every=0`` means
      buy and hold.
    * Each rebalance pays ``cost_bps`` basis points on the traded value
      (one-way turnover x portfolio value).
    """
    if strategy not in {"fixed", "min_variance"}:
        raise RiskInputError("strategy must be 'fixed' or 'min_variance'")
    if rebalance_every < 0 or cost_bps < 0 or lookback < 2:
        raise RiskInputError("rebalanceEvery and costBps must be >= 0 and lookback >= 2")
    symbols, px = _price_matrix(prices)
    target = _normalize_weights(symbols, weights)
    rets = px[1:] / px[:-1] - 1.0

    def target_at(t: int) -> np.ndarray:
        # t indexes prices; only returns rets[:t] (through price t) are known.
        if strategy == "fixed" or t < lookback:
            return target if strategy == "fixed" else np.full(len(symbols), 1.0 / len(symbols))
        return min_variance_weights(rets[t - lookback:t], max_weight)

    value = 1.0
    w0 = target_at(0)
    shares = w0 * value / px[0]
    values, turnover_total, rebalances, costs = [value], 0.0, 0, 0.0
    weights_history = [{"index": 0, "weights": dict(zip(symbols, w0.tolist()))}]
    for t in range(1, px.shape[0]):
        value = float(shares @ px[t])
        if rebalance_every and t % rebalance_every == 0 and t < px.shape[0] - 1:
            current = shares * px[t] / value
            new_w = target_at(t)
            turnover = 0.5 * float(np.abs(new_w - current).sum())
            cost = value * 2.0 * turnover * cost_bps / 10_000
            value -= cost
            shares = new_w * value / px[t]
            turnover_total += turnover
            costs += cost
            rebalances += 1
            weights_history.append({"index": t, "weights": dict(zip(symbols, new_w.tolist()))})
        values.append(value)

    curve = np.asarray(values)
    port_rets = curve[1:] / curve[:-1] - 1.0
    return {
        "strategy": strategy,
        "rebalanceEvery": rebalance_every,
        "costBps": cost_bps,
        "values": curve.tolist(),
        "rebalances": rebalances,
        "turnover": turnover_total,
        "costs": costs,
        "weightsHistory": weights_history,
        "metrics": performance_summary(port_rets, risk_free_rate, periods_per_year),
    }


# --------------------------------------------------------------------------
# Summaries
# --------------------------------------------------------------------------

def performance_summary(returns: Sequence[float], risk_free_rate: float = 0.0,
                        periods_per_year: int = TRADING_DAYS,
                        confidence: float = 0.95) -> dict:
    r = _as_returns(returns)
    dd = max_drawdown(r)
    return {
        "periods": int(r.size),
        "totalReturn": total_return(r),
        "annualizedReturn": annualized_return(r, periods_per_year),
        "annualizedVolatility": annualized_volatility(r, periods_per_year),
        "sharpeRatio": sharpe_ratio(r, risk_free_rate, periods_per_year),
        "sortinoRatio": sortino_ratio(r, risk_free_rate, periods_per_year),
        "maxDrawdown": dd["maxDrawdown"],
        "maxDrawdownPeakIndex": dd["peakIndex"],
        "maxDrawdownTroughIndex": dd["troughIndex"],
        "maxDrawdownRecoveryIndex": dd["recoveryIndex"],
        "valueAtRisk": historical_var(r, confidence),
        "conditionalValueAtRisk": historical_cvar(r, confidence),
        "parametricValueAtRisk": parametric_var(r, confidence),
        "confidence": confidence,
    }


def risk_report(prices: Mapping[str, Sequence[float]], weights: Mapping[str, float] | None = None,
                benchmark: Sequence[float] | None = None, risk_free_rate: float = 0.0,
                confidence: float = 0.95, periods_per_year: int = TRADING_DAYS,
                max_weight: float = 1.0, rebalance_every: int = 21, cost_bps: float = 0.0,
                lookback: int = 126) -> dict:
    """Every metric for one portfolio in one call (used by the API endpoint)."""
    _check_confidence(confidence)
    symbols, rets = asset_returns(prices)
    w = _normalize_weights(symbols, weights)
    port = portfolio_returns(rets, w)

    report: dict = {
        "symbols": symbols,
        "weights": dict(zip(symbols, w.tolist())),
        "riskFreeRate": risk_free_rate,
        "periodsPerYear": periods_per_year,
        "portfolio": performance_summary(port, risk_free_rate, periods_per_year, confidence),
        "cumulativeReturns": cumulative_returns(port).tolist(),
        "assets": {s: performance_summary(rets[:, i], risk_free_rate, periods_per_year, confidence)
                   for i, s in enumerate(symbols)},
        "covarianceMatrix": covariance_matrix(rets, periods_per_year).tolist(),
        "correlationMatrix": correlation_matrix(rets).tolist(),
        "benchmark": None,
        "optimization": None,
        "backtest": {
            "fixedWeights": backtest(prices, weights, rebalance_every, cost_bps, "fixed",
                                     lookback, max_weight, risk_free_rate, periods_per_year),
            "buyAndHold": backtest(prices, weights, 0, cost_bps, "fixed",
                                   lookback, max_weight, risk_free_rate, periods_per_year),
        },
    }
    if benchmark is not None:
        bench = simple_returns(benchmark)
        if bench.size != port.size:
            raise RiskInputError("benchmark must have the same length as the price series")
        report["benchmark"] = benchmark_comparison(port, bench, risk_free_rate, periods_per_year)
    if len(symbols) > 1:
        cov = covariance_matrix(rets, periods_per_year)
        opt = {}
        for name, ow in (("minVariance", min_variance_weights(rets, max_weight)),
                         ("maxSharpe", max_sharpe_weights(rets, risk_free_rate, max_weight,
                                                          periods_per_year))):
            pr = portfolio_returns(rets, ow)
            opt[name] = {
                "weights": dict(zip(symbols, ow.tolist())),
                "annualizedVolatility": math.sqrt(max(float(ow @ cov @ ow), 0.0)),
                "annualizedReturn": annualized_return(pr, periods_per_year),
                "sharpeRatio": sharpe_ratio(pr, risk_free_rate, periods_per_year),
            }
        opt["maxWeight"] = max_weight
        opt["inSample"] = True
        report["optimization"] = opt
        if len(rets) > lookback + 1:
            report["backtest"]["walkForwardMinVariance"] = backtest(
                prices, None, rebalance_every or 21, cost_bps, "min_variance",
                lookback, max_weight, risk_free_rate, periods_per_year)
    return report
