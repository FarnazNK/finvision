"""Out-of-sample backtesting of portfolio construction and risk forecasts.

Two questions, both answered strictly out of sample:

1. **Do the optimized portfolios hold up?** ``walk_forward_backtest`` rebuilds each
   strategy at every rebalance date using only the trailing ``lookback`` returns
   that were known at that date, then holds the weights (letting them drift with
   prices) until the next rebalance, paying transaction costs on the trades.
   It also compares the volatility the risk model predicted at each rebalance with
   the volatility actually realized over the following holding period.

2. **Is the VaR model calibrated?** ``var_backtest`` forecasts one-period VaR from
   a trailing window, counts the periods whose loss exceeded the forecast, and
   applies Kupiec's unconditional-coverage test, Christoffersen's independence
   and conditional-coverage tests and a Basel-style traffic light.

**No look-ahead:** at price index ``t`` only returns ``rets[:t]`` (through price
``t``) are used; ``tests/test_risk_backtesting.py`` changes future prices and
checks that earlier decisions and forecasts do not move.
"""
from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from statistics import NormalDist

import numpy as np

from .portfolio_optimizer import (
    DEFAULT_CONSTRAINTS,
    PortfolioConstraints,
    expected_returns,
    max_sharpe,
    min_variance,
)
from .risk_engine import (
    TRADING_DAYS,
    RiskInputError,
    as_returns,
    check_confidence,
    estimate_covariance,
    normalize_weights,
    performance_summary,
    portfolio_returns,
    price_matrix,
)

STRATEGIES = ("equal_weight", "fixed", "min_variance", "max_sharpe")


# --------------------------------------------------------------------------
# Walk-forward portfolio backtest
# --------------------------------------------------------------------------

def _strategy_weights(strategy: str, window: np.ndarray, symbols: Sequence[str],
                      fixed: np.ndarray, cons: PortfolioConstraints, covariance_method: str,
                      risk_free_rate: float, periods_per_year: int) -> tuple[np.ndarray, np.ndarray]:
    """Weights and the annualized covariance estimated from ``window`` only."""
    cov = estimate_covariance(window, covariance_method, periods_per_year)
    n = len(symbols)
    if strategy == "equal_weight":
        return np.full(n, 1.0 / n), cov
    if strategy == "fixed":
        return fixed, cov
    if strategy == "min_variance":
        return min_variance(cov, symbols, cons), cov
    if strategy == "max_sharpe":
        mu = expected_returns(window, periods_per_year)
        return max_sharpe(mu, cov, symbols, cons, risk_free_rate, frontier_points=10), cov
    raise RiskInputError(f"strategy must be one of {STRATEGIES}")


def walk_forward_backtest(prices: Mapping[str, Sequence[float]],
                          strategies: Sequence[str] = ("equal_weight", "min_variance", "max_sharpe"),
                          weights: Mapping[str, float] | None = None, lookback: int = 126,
                          rebalance_every: int = 21, cost_bps: float = 0.0,
                          cons: PortfolioConstraints = DEFAULT_CONSTRAINTS,
                          covariance_method: str = "ledoit_wolf", risk_free_rate: float = 0.0,
                          periods_per_year: int = TRADING_DAYS) -> dict:
    """Simulate each strategy over the out-of-sample period (after ``lookback``)."""
    symbols, px = price_matrix(prices)
    rets = px[1:] / px[:-1] - 1.0
    if lookback < 20:
        raise RiskInputError("lookback must be at least 20 periods")
    if rebalance_every < 1 or cost_bps < 0:
        raise RiskInputError("rebalanceEvery must be >= 1 and costBps >= 0")
    start = lookback  # first decision uses rets[:lookback], i.e. prices 0..lookback
    if px.shape[0] - start < 20:
        raise RiskInputError("not enough history after the lookback window to test out of sample")
    fixed = normalize_weights(symbols, weights)
    unknown = set(strategies) - set(STRATEGIES)
    if unknown:
        raise RiskInputError(f"unknown strategies: {sorted(unknown)}")

    results = {}
    for strategy in strategies:
        value = 1.0
        values = [value]
        shares = np.zeros(len(symbols))
        turnover = costs = 0.0
        history, forecasts = [], []
        holding_start, predicted = None, None
        for t in range(start, px.shape[0]):
            if t > start:
                value = float(shares @ px[t])
                values.append(value)
            is_last = t == px.shape[0] - 1
            if (t - start) % rebalance_every == 0 and not is_last:
                if holding_start is not None:
                    realized = rets[holding_start:t] @ np.asarray(history[-1]["vector"])
                    forecasts.append((predicted, realized))
                window = rets[t - lookback:t]
                w, cov = _strategy_weights(strategy, window, symbols, fixed, cons,
                                           covariance_method, risk_free_rate, periods_per_year)
                current = shares * px[t] / value if t > start else np.zeros(len(symbols))
                trade = 0.5 * float(np.abs(w - current).sum()) if t > start else 0.0
                cost = value * 2 * trade * cost_bps / 10_000
                value -= cost
                if t > start:
                    values[-1] = value
                shares = w * value / px[t]
                turnover += trade
                costs += cost
                predicted = math.sqrt(max(float(w @ cov @ w), 0.0))
                holding_start = t
                history.append({"index": t, "weights": dict(zip(symbols, w.tolist())),
                                "vector": w.tolist(), "predictedVolatility": predicted})
        if holding_start is not None and holding_start < px.shape[0] - 1:
            realized = rets[holding_start:] @ np.asarray(history[-1]["vector"])
            forecasts.append((predicted, realized))

        curve = np.asarray(values)
        strat_rets = curve[1:] / curve[:-1] - 1.0
        results[strategy] = {
            "values": curve.tolist(),
            "metrics": performance_summary(strat_rets, risk_free_rate, periods_per_year),
            "rebalances": len(history),
            "turnover": turnover,
            "costs": costs,
            "weightsHistory": [{k: v for k, v in h.items() if k != "vector"} for h in history],
            "riskForecast": _forecast_quality(forecasts, periods_per_year),
        }
    return {
        "symbols": symbols,
        "outOfSampleStartIndex": start,
        "lookback": lookback,
        "rebalanceEvery": rebalance_every,
        "costBps": cost_bps,
        "covarianceMethod": covariance_method,
        "strategies": results,
    }


def _forecast_quality(pairs: list[tuple[float, np.ndarray]], periods_per_year: int) -> dict:
    """Predicted vs realized volatility over each holding period.

    ``biasRatio`` is realized / predicted volatility pooled over all holding
    periods: about 1 for a calibrated model, above 1 when risk was underestimated.
    """
    usable = [(p, r) for p, r in pairs if r.size >= 2 and p > 0]
    if not usable:
        return {"periods": 0, "averagePredictedVolatility": None,
                "realizedVolatility": None, "biasRatio": None}
    realized_all = np.concatenate([r for _, r in usable])
    realized = float(np.std(realized_all, ddof=1) * math.sqrt(periods_per_year))
    # Pool predictions by holding-period length so long periods count proportionally.
    lengths = np.array([r.size for _, r in usable], dtype=float)
    predicted = float(math.sqrt(np.average([p ** 2 for p, _ in usable], weights=lengths)))
    return {"periods": len(usable), "averagePredictedVolatility": predicted,
            "realizedVolatility": realized, "biasRatio": realized / predicted}


# --------------------------------------------------------------------------
# VaR backtest
# --------------------------------------------------------------------------

def _stats():
    """Slow to import, so only a backtest pays for it."""
    from scipy import stats
    return stats


def _xlogy(x: float, y: float) -> float:
    return 0.0 if x == 0 else x * math.log(y)


def kupiec_pof(exceptions: int, observations: int, confidence: float) -> dict:
    """Kupiec (1995) proportion-of-failures test; LR ~ chi2(1) under H0."""
    p = 1 - confidence
    x, n = exceptions, observations
    phat = x / n
    lr = -2 * (_xlogy(n - x, 1 - p) + _xlogy(x, p) - _xlogy(n - x, 1 - phat) - _xlogy(x, phat))
    lr = max(lr, 0.0)
    return {"statistic": lr, "pValue": float(_stats().chi2.sf(lr, 1))}


def christoffersen_independence(hits: np.ndarray) -> dict:
    """Christoffersen (1998) test that exceptions do not cluster; LR ~ chi2(1)."""
    h = np.asarray(hits, dtype=int)
    prev, curr = h[:-1], h[1:]
    n00 = int(np.sum((prev == 0) & (curr == 0)))
    n01 = int(np.sum((prev == 0) & (curr == 1)))
    n10 = int(np.sum((prev == 1) & (curr == 0)))
    n11 = int(np.sum((prev == 1) & (curr == 1)))
    pi0 = n01 / (n00 + n01) if n00 + n01 else 0.0
    pi1 = n11 / (n10 + n11) if n10 + n11 else 0.0
    pi = (n01 + n11) / (n00 + n01 + n10 + n11) if h.size > 1 else 0.0
    restricted = _xlogy(n00 + n10, 1 - pi) + _xlogy(n01 + n11, pi)
    unrestricted = (_xlogy(n00, 1 - pi0) + _xlogy(n01, pi0)
                    + _xlogy(n10, 1 - pi1) + _xlogy(n11, pi1))
    lr = max(-2 * (restricted - unrestricted), 0.0)
    return {"statistic": lr, "pValue": float(_stats().chi2.sf(lr, 1)),
            "transitions": {"n00": n00, "n01": n01, "n10": n10, "n11": n11}}


def traffic_light(exceptions: int, observations: int, confidence: float) -> str:
    """Basel-style zone from the binomial probability of at most x exceptions."""
    cdf = float(_stats().binom.cdf(exceptions, observations, 1 - confidence))
    return "green" if cdf < 0.95 else "yellow" if cdf < 0.9999 else "red"


def var_forecasts(returns: Sequence[float], window: int = 250, confidence: float = 0.99,
                  method: str = "historical") -> np.ndarray:
    """One-period-ahead VaR for each period after ``window``, using prior returns only."""
    r = as_returns(returns)
    check_confidence(confidence)
    if window < 20 or window >= r.size:
        raise RiskInputError("VaR window must be at least 20 and shorter than the history")
    z = NormalDist().inv_cdf(1 - confidence)
    out = np.empty(r.size - window)
    for i, t in enumerate(range(window, r.size)):
        past = r[t - window:t]
        if method == "historical":
            out[i] = -np.quantile(past, 1 - confidence)
        elif method == "parametric":
            out[i] = -(past.mean() + z * past.std(ddof=1))
        else:
            raise RiskInputError("method must be 'historical' or 'parametric'")
    return out


def var_backtest(returns: Sequence[float], window: int = 250, confidence: float = 0.99,
                 method: str = "historical") -> dict:
    r = as_returns(returns)
    forecasts = var_forecasts(r, window, confidence, method)
    realized = r[window:]
    hits = (realized < -forecasts).astype(int)
    x, n = int(hits.sum()), int(hits.size)
    pof = kupiec_pof(x, n, confidence)
    ind = christoffersen_independence(hits)
    cc_stat = pof["statistic"] + ind["statistic"]
    return {
        "method": method,
        "confidence": confidence,
        "window": window,
        "observations": n,
        "exceptions": x,
        "expectedExceptions": n * (1 - confidence),
        "exceptionRate": x / n,
        "kupiec": pof,
        "christoffersen": ind,
        "conditionalCoverage": {"statistic": cc_stat, "pValue": float(_stats().chi2.sf(cc_stat, 2))},
        "trafficLight": traffic_light(x, n, confidence),
        "averageForecast": float(forecasts.mean()),
    }


# --------------------------------------------------------------------------
# Report
# --------------------------------------------------------------------------

def backtest_report(prices: Mapping[str, Sequence[float]], weights: Mapping[str, float] | None = None,
                    lookback: int = 126, rebalance_every: int = 21, cost_bps: float = 0.0,
                    cons: PortfolioConstraints = DEFAULT_CONSTRAINTS,
                    covariance_method: str = "ledoit_wolf", risk_free_rate: float = 0.0,
                    var_window: int = 250, var_confidence: float = 0.99,
                    periods_per_year: int = TRADING_DAYS) -> dict:
    symbols, px = price_matrix(prices)
    strategies = ["equal_weight", "min_variance", "max_sharpe"]
    if weights is not None:
        strategies.insert(0, "fixed")
    if len(symbols) < 2:
        strategies = ["fixed"]
    report = {
        "walkForward": walk_forward_backtest(prices, strategies, weights, lookback, rebalance_every,
                                             cost_bps, cons, covariance_method, risk_free_rate,
                                             periods_per_year),
        "varBacktest": None,
    }
    rets = px[1:] / px[:-1] - 1.0
    port = portfolio_returns(rets, normalize_weights(symbols, weights))
    if port.size > var_window + 20:
        report["varBacktest"] = {
            m: var_backtest(port, var_window, var_confidence, m) for m in ("historical", "parametric")
        }
    return report
