"""Risk engine: returns, covariance estimation and portfolio risk measurement.

Everything is a pure, deterministic function of the prices passed in. Results
describe the historical sample; they are not forecasts or investment advice.

Conventions (checked in ``tests/test_risk_engine.py``):

* **Returns** are simple period returns ``p[t] / p[t-1] - 1``, oldest first.
* **Annualization:** returns x N, volatility x sqrt(N), covariance x N, with
  N = ``periods_per_year`` (252 trading days by default).
* **Rates** are annual; the per-period risk-free rate is ``rf / N``.
* **Losses** (VaR, CVaR) are positive fractions: 0.021 is a 2.1% one-period loss.
* **Portfolio returns** use constant weights each period (rebalanced every
  period). ``risk_backtesting`` models drift and periodic rebalancing.

Covariance estimators:

* ``sample`` - unbiased sample covariance (``ddof=1``).
* ``ewma`` - RiskMetrics exponentially weighted covariance (zero-mean,
  decay 0.94 by default), which reacts faster to recent volatility.
* ``ledoit_wolf`` - Ledoit-Wolf (2004) shrinkage of the maximum-likelihood
  covariance towards a scaled identity. With few observations per asset the
  sample covariance is noisy and its extreme eigenvalues are biased, which
  optimizers exploit; shrinkage gives a better-conditioned estimate.
"""
from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from statistics import NormalDist

import numpy as np

TRADING_DAYS = 252
# Dispersion below this (per period) is floating-point noise, not risk.
ZERO_DISPERSION = 1e-12
COVARIANCE_METHODS = ("sample", "ewma", "ledoit_wolf")


class RiskInputError(ValueError):
    """Raised when inputs cannot produce a valid result."""


# --------------------------------------------------------------------------
# Inputs and returns
# --------------------------------------------------------------------------

def as_prices(prices: Sequence[float], name: str = "prices") -> np.ndarray:
    arr = np.asarray(prices, dtype=float)
    if arr.ndim != 1 or arr.size < 2:
        raise RiskInputError(f"{name} needs at least two observations")
    if not np.all(np.isfinite(arr)) or np.any(arr <= 0):
        raise RiskInputError(f"{name} must be finite and strictly positive")
    return arr


def as_returns(returns: Sequence[float]) -> np.ndarray:
    arr = np.asarray(returns, dtype=float)
    if arr.ndim != 1 or arr.size < 2:
        raise RiskInputError("at least two returns are required")
    if not np.all(np.isfinite(arr)):
        raise RiskInputError("returns must be finite")
    return arr


def price_matrix(prices: Mapping[str, Sequence[float]]) -> tuple[list[str], np.ndarray]:
    """Symbols and a (periods x assets) price matrix with aligned rows."""
    if not prices:
        raise RiskInputError("at least one price series is required")
    symbols = list(prices)
    columns = [as_prices(prices[s], f"prices for {s}") for s in symbols]
    if len({c.size for c in columns}) != 1:
        raise RiskInputError("all price series must have the same length")
    return symbols, np.column_stack(columns)


def returns_matrix(prices: Mapping[str, Sequence[float]]) -> tuple[list[str], np.ndarray]:
    """Symbols and a (periods-1 x assets) matrix of simple returns."""
    symbols, px = price_matrix(prices)
    return symbols, px[1:] / px[:-1] - 1.0


def normalize_weights(symbols: Sequence[str], weights: Mapping[str, float] | None) -> np.ndarray:
    """Long-only weights aligned to ``symbols`` and scaled to sum to 1 (equal if None)."""
    if weights is None:
        return np.full(len(symbols), 1.0 / len(symbols))
    unknown = set(weights) - set(symbols)
    if unknown:
        raise RiskInputError(f"weights refer to unknown symbols: {sorted(unknown)}")
    w = np.array([float(weights.get(s, 0.0)) for s in symbols])
    if not np.all(np.isfinite(w)) or np.any(w < 0):
        raise RiskInputError("weights must be finite and non-negative")
    if w.sum() <= 0:
        raise RiskInputError("weights must not all be zero")
    return w / w.sum()


def simple_returns(prices: Sequence[float]) -> np.ndarray:
    p = as_prices(prices)
    return p[1:] / p[:-1] - 1.0


def portfolio_returns(rets: np.ndarray, weights: np.ndarray) -> np.ndarray:
    """Constant-weight portfolio returns (rebalanced to ``weights`` every period)."""
    return np.asarray(rets, dtype=float) @ np.asarray(weights, dtype=float)


def cumulative_returns(returns: Sequence[float]) -> np.ndarray:
    return np.cumprod(1.0 + as_returns(returns)) - 1.0


def total_return(returns: Sequence[float]) -> float:
    return float(cumulative_returns(returns)[-1])


def annualized_return(returns: Sequence[float], periods_per_year: int = TRADING_DAYS) -> float:
    """Geometric (compound) annual growth rate."""
    r = as_returns(returns)
    growth = float(np.prod(1.0 + r))
    return -1.0 if growth <= 0 else growth ** (periods_per_year / r.size) - 1.0


def annualized_volatility(returns: Sequence[float], periods_per_year: int = TRADING_DAYS) -> float:
    return float(np.std(as_returns(returns), ddof=1) * math.sqrt(periods_per_year))


# --------------------------------------------------------------------------
# Covariance estimation
# --------------------------------------------------------------------------

def _check_matrix(rets: np.ndarray) -> np.ndarray:
    r = np.asarray(rets, dtype=float)
    if r.ndim != 2 or r.shape[0] < 2:
        raise RiskInputError("at least two periods of returns are required")
    if not np.all(np.isfinite(r)):
        raise RiskInputError("returns must be finite")
    return r


def sample_covariance(rets: np.ndarray) -> np.ndarray:
    """Per-period unbiased sample covariance."""
    return np.atleast_2d(np.cov(_check_matrix(rets), rowvar=False, ddof=1))


def ewma_covariance(rets: np.ndarray, decay: float = 0.94) -> np.ndarray:
    """Per-period RiskMetrics EWMA covariance (zero mean, normalized weights)."""
    r = _check_matrix(rets)
    if not 0 < decay < 1:
        raise RiskInputError("EWMA decay must be between 0 and 1")
    n = r.shape[0]
    weights = (1 - decay) * decay ** np.arange(n - 1, -1, -1)  # newest gets (1 - decay)
    weights /= weights.sum()
    return (r * weights[:, None]).T @ r


def ledoit_wolf_covariance(rets: np.ndarray) -> tuple[np.ndarray, float]:
    """Per-period Ledoit-Wolf covariance and the shrinkage intensity in [0, 1].

    Shrinks the maximum-likelihood covariance S towards mu * I, mu = trace(S) / p,
    with the intensity that minimizes expected Frobenius loss (Ledoit & Wolf, 2004).
    """
    r = _check_matrix(rets)
    n, p = r.shape
    x = r - r.mean(axis=0)
    s = x.T @ x / n
    mu = float(np.trace(s)) / p
    x2 = x ** 2
    beta_sum = float((x2.T @ x2).sum())
    delta_sum = float(((x.T @ x) ** 2).sum()) / n ** 2
    beta = (beta_sum / n - delta_sum) / (p * n)
    delta = (delta_sum - 2 * mu * float(x2.sum()) / n + p * mu ** 2) / p
    beta = min(beta, delta)
    shrinkage = 0.0 if delta <= 0 else max(beta, 0.0) / delta
    shrunk = (1 - shrinkage) * s + shrinkage * mu * np.eye(p)
    return shrunk, shrinkage


def estimate_covariance(rets: np.ndarray, method: str = "sample",
                        periods_per_year: int = TRADING_DAYS, ewma_decay: float = 0.94) -> np.ndarray:
    """Annualized covariance matrix by the chosen estimator."""
    if method == "sample":
        cov = sample_covariance(rets)
    elif method == "ewma":
        cov = ewma_covariance(rets, ewma_decay)
    elif method == "ledoit_wolf":
        cov = ledoit_wolf_covariance(rets)[0]
    else:
        raise RiskInputError(f"covariance method must be one of {COVARIANCE_METHODS}")
    return cov * periods_per_year


def correlation_from_covariance(cov: np.ndarray) -> np.ndarray:
    """Correlation matrix; an asset with zero variance gets 0 off-diagonal."""
    cov = np.asarray(cov, dtype=float)
    sd = np.sqrt(np.clip(np.diag(cov), 0, None))
    with np.errstate(divide="ignore", invalid="ignore"):
        corr = cov / np.outer(sd, sd)
    corr = np.where(np.isfinite(corr), corr, 0.0)
    np.fill_diagonal(corr, 1.0)
    return np.clip(corr, -1.0, 1.0)


def condition_number(cov: np.ndarray) -> float | None:
    """Ratio of largest to smallest eigenvalue; ``None`` when singular."""
    eig = np.linalg.eigvalsh(np.asarray(cov, dtype=float))
    return None if eig[0] <= ZERO_DISPERSION ** 2 else float(eig[-1] / eig[0])


# --------------------------------------------------------------------------
# Portfolio risk and diversification
# --------------------------------------------------------------------------

def risk_decomposition(weights: np.ndarray, cov: np.ndarray) -> dict:
    """Euler decomposition of portfolio volatility into asset contributions.

    * ``marginal[i]`` = d(sigma_p) / d(w_i) = (C w)_i / sigma_p
    * ``component[i]`` = w_i * marginal[i]; components sum to sigma_p.
    * ``percent[i]`` = component[i] / sigma_p; sums to 1.
    * ``diversificationRatio`` = (w . sigma_i) / sigma_p, >= 1 for long-only weights;
      1 means no diversification benefit.
    * ``effectiveRiskContributors`` = 1 / sum(percent^2), from 1 (one asset carries
      all the risk) up to the number of assets (equal risk contributions).
    """
    w = np.asarray(weights, dtype=float)
    cov = np.asarray(cov, dtype=float)
    variance = float(w @ cov @ w)
    vol = math.sqrt(max(variance, 0.0))
    if vol < ZERO_DISPERSION:
        zeros = np.zeros_like(w)
        return {"volatility": 0.0, "marginal": zeros, "component": zeros, "percent": zeros,
                "diversificationRatio": None, "effectiveRiskContributors": None}
    marginal = cov @ w / vol
    component = w * marginal
    percent = component / vol
    asset_vol = np.sqrt(np.clip(np.diag(cov), 0, None))
    return {
        "volatility": vol,
        "marginal": marginal,
        "component": component,
        "percent": percent,
        "diversificationRatio": float(w @ asset_vol / vol),
        "effectiveRiskContributors": float(1.0 / np.sum(percent ** 2)),
    }


# --------------------------------------------------------------------------
# Risk-adjusted performance
# --------------------------------------------------------------------------

def sharpe_ratio(returns: Sequence[float], risk_free_rate: float = 0.0,
                 periods_per_year: int = TRADING_DAYS) -> float | None:
    """Annualized Sharpe ratio; ``None`` when volatility is zero (undefined)."""
    excess = as_returns(returns) - risk_free_rate / periods_per_year
    sd = float(np.std(excess, ddof=1))
    if sd < ZERO_DISPERSION:
        return None
    return float(np.mean(excess) / sd * math.sqrt(periods_per_year))


def downside_deviation(returns: Sequence[float], target_rate: float = 0.0,
                       periods_per_year: int = TRADING_DAYS) -> float:
    """Annualized downside deviation below a per-year target, over all periods."""
    shortfall = np.minimum(as_returns(returns) - target_rate / periods_per_year, 0.0)
    return float(math.sqrt(np.mean(shortfall ** 2)) * math.sqrt(periods_per_year))


def sortino_ratio(returns: Sequence[float], risk_free_rate: float = 0.0,
                  periods_per_year: int = TRADING_DAYS) -> float | None:
    """Annualized Sortino ratio with the risk-free rate as target; ``None`` without losses."""
    r = as_returns(returns)
    dd = downside_deviation(r, risk_free_rate, periods_per_year)
    if dd < ZERO_DISPERSION:
        return None
    return float(np.mean(r - risk_free_rate / periods_per_year)) * periods_per_year / dd


def max_drawdown(returns: Sequence[float]) -> dict:
    """Largest peak-to-trough fall of cumulative value, as a negative fraction.

    Indices refer to the value series ``[1, 1+r1, (1+r1)(1+r2), ...]``.
    ``recoveryIndex`` is ``None`` if the old peak was never regained.
    """
    values = np.concatenate([[1.0], np.cumprod(1.0 + as_returns(returns))])
    drawdowns = values / np.maximum.accumulate(values) - 1.0
    trough = int(np.argmin(drawdowns))
    if drawdowns[trough] == 0:
        return {"maxDrawdown": 0.0, "peakIndex": None, "troughIndex": None, "recoveryIndex": None}
    peak = int(np.argmax(values[: trough + 1]))
    recovered = np.nonzero(values[trough:] >= values[peak])[0]
    return {"maxDrawdown": float(drawdowns[trough]), "peakIndex": peak, "troughIndex": trough,
            "recoveryIndex": int(trough + recovered[0]) if recovered.size else None}


# --------------------------------------------------------------------------
# Tail risk
# --------------------------------------------------------------------------

def check_confidence(confidence: float) -> None:
    if not 0.5 < confidence < 1:
        raise RiskInputError("confidence must be between 0.5 and 1")


def historical_var(returns: Sequence[float], confidence: float = 0.95) -> float:
    """One-period historical VaR (linearly interpolated empirical quantile)."""
    check_confidence(confidence)
    return float(-np.quantile(as_returns(returns), 1.0 - confidence))


def historical_cvar(returns: Sequence[float], confidence: float = 0.95) -> float:
    """Conditional VaR (expected shortfall): mean loss on periods at or beyond VaR."""
    r = as_returns(returns)
    var = historical_var(r, confidence)
    tail = r[r <= -var]
    return float(-tail.mean()) if tail.size else var


def parametric_var(returns: Sequence[float], confidence: float = 0.95) -> float:
    """One-period Gaussian VaR from the sample mean and standard deviation."""
    check_confidence(confidence)
    r = as_returns(returns)
    z = NormalDist().inv_cdf(1.0 - confidence)
    return float(-(np.mean(r) + z * np.std(r, ddof=1)))


# --------------------------------------------------------------------------
# Benchmark-relative risk
# --------------------------------------------------------------------------

def benchmark_comparison(returns: Sequence[float], benchmark_returns: Sequence[float],
                         risk_free_rate: float = 0.0,
                         periods_per_year: int = TRADING_DAYS) -> dict:
    """CAPM beta and Jensen's alpha, tracking error and information ratio.

    ``beta`` = cov(rp, rb) / var(rb); ``alpha`` (annualized) =
    N * [mean(rp - rf) - beta * mean(rb - rf)], identical to the OLS intercept of
    excess returns times N.
    """
    rp, rb = as_returns(returns), as_returns(benchmark_returns)
    if rp.size != rb.size:
        raise RiskInputError("portfolio and benchmark need the same number of returns")
    rf = risk_free_rate / periods_per_year
    var_b = float(np.var(rb, ddof=1))
    if var_b < ZERO_DISPERSION ** 2:
        raise RiskInputError("benchmark returns have zero variance")
    beta = float(np.cov(rp, rb, ddof=1)[0, 1] / var_b)
    alpha = float((np.mean(rp - rf) - beta * np.mean(rb - rf)) * periods_per_year)
    active = rp - rb
    te = float(np.std(active, ddof=1) * math.sqrt(periods_per_year))
    if te < ZERO_DISPERSION:
        te = 0.0
    corr = float(np.corrcoef(rp, rb)[0, 1]) if np.std(rp) >= ZERO_DISPERSION else 0.0
    return {
        "beta": beta,
        "alpha": alpha,
        "correlation": corr,
        "rSquared": corr ** 2,
        "trackingError": te,
        "informationRatio": float(np.mean(active) * periods_per_year / te) if te else None,
        "portfolioTotalReturn": total_return(rp),
        "benchmarkTotalReturn": total_return(rb),
        "excessTotalReturn": total_return(rp) - total_return(rb),
    }


# --------------------------------------------------------------------------
# Reports
# --------------------------------------------------------------------------

def performance_summary(returns: Sequence[float], risk_free_rate: float = 0.0,
                        periods_per_year: int = TRADING_DAYS, confidence: float = 0.95) -> dict:
    r = as_returns(returns)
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
                covariance_method: str = "ledoit_wolf") -> dict:
    """Portfolio and per-asset risk, covariance, correlation and diversification."""
    check_confidence(confidence)
    symbols, rets = returns_matrix(prices)
    w = normalize_weights(symbols, weights)
    port = portfolio_returns(rets, w)
    cov = estimate_covariance(rets, covariance_method, periods_per_year)
    sample = estimate_covariance(rets, "sample", periods_per_year)
    decomposition = risk_decomposition(w, cov)
    shrinkage = ledoit_wolf_covariance(rets)[1] if covariance_method == "ledoit_wolf" else None

    report = {
        "symbols": symbols,
        "weights": dict(zip(symbols, w.tolist())),
        "riskFreeRate": risk_free_rate,
        "periodsPerYear": periods_per_year,
        "portfolio": performance_summary(port, risk_free_rate, periods_per_year, confidence),
        "cumulativeReturns": cumulative_returns(port).tolist(),
        "assets": {s: performance_summary(rets[:, i], risk_free_rate, periods_per_year, confidence)
                   for i, s in enumerate(symbols)},
        "covariance": {
            "method": covariance_method,
            "matrix": cov.tolist(),
            "correlation": correlation_from_covariance(cov).tolist(),
            "sampleCorrelation": correlation_from_covariance(sample).tolist(),
            "shrinkage": shrinkage,
            "conditionNumber": condition_number(cov),
            "sampleConditionNumber": condition_number(sample),
        },
        "riskContributions": {
            "modelVolatility": decomposition["volatility"],
            "marginal": dict(zip(symbols, np.asarray(decomposition["marginal"]).tolist())),
            "component": dict(zip(symbols, np.asarray(decomposition["component"]).tolist())),
            "percent": dict(zip(symbols, np.asarray(decomposition["percent"]).tolist())),
            "diversificationRatio": decomposition["diversificationRatio"],
            "effectiveRiskContributors": decomposition["effectiveRiskContributors"],
        },
        "benchmark": None,
    }
    if benchmark is not None:
        bench = simple_returns(benchmark)
        if bench.size != port.size:
            raise RiskInputError("benchmark must have the same length as the price series")
        report["benchmark"] = benchmark_comparison(port, bench, risk_free_rate, periods_per_year)
    return report
