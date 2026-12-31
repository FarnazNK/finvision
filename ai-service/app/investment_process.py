"""Deterministic investment decision pipeline, with bounded vectorized scenario analysis."""
from __future__ import annotations

import hashlib
import json
import math
from datetime import date
from typing import Literal

import numpy as np
from pydantic import BaseModel, Field, model_validator

from .risk_engine import risk_report, RiskInputError
from .schemas import RiskRequest
from .fx_valuation import to_base_prices
from .portfolio_optimizer import optimization_report, PortfolioConstraints, OptimizationError


class Scenario(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    shocks: dict[str, float] = Field(max_length=100)


class InvestmentRequest(RiskRequest):
    dates: list[date] = Field(min_length=30, max_length=2520)
    asOf: date
    dataSource: Literal["synthetic", "submitted"]
    maxAgeDays: int = Field(default=7, ge=0, le=30)
    maxPositionWeight: float = Field(default=0.4, gt=0, le=1)
    maxAnnualVolatility: float = Field(default=0.25, gt=0, le=2)
    maxExpectedShortfall: float = Field(default=0.05, gt=0, le=1)
    scenarios: list[Scenario] = Field(default_factory=list, max_length=1000)
    optimize: bool = False

    @model_validator(mode="after")
    def validate_process(self):
        if len(self.dates) != len(next(iter(self.prices.values()))):
            raise ValueError("dates must align with every price series")
        if self.weights is None or set(self.weights) != set(self.prices):
            raise ValueError("explicit weights for every asset required")
        if any(not math.isfinite(w) or w < 0 for w in self.weights.values()):
            raise ValueError("weights must be finite and long-only")
        if not math.isclose(sum(self.weights.values()), 1, abs_tol=1e-8):
            raise ValueError("weights must sum to one")
        if len({s.name for s in self.scenarios}) != len(self.scenarios):
            raise ValueError("scenario names must be unique")
        for scenario in self.scenarios:
            if set(scenario.shocks) - set(self.prices):
                raise ValueError("scenario contains an unknown asset")
            if any(not math.isfinite(x) or not -1 <= x <= 5 for x in scenario.shocks.values()):
                raise ValueError("scenario shocks must be finite, between -100% and +500%")
        return self


def quality_checks(req: InvestmentRequest) -> dict:
    errors, warnings = [], []
    if any(a >= b for a, b in zip(req.dates, req.dates[1:])):
        errors.append("Dates must be strictly increasing without duplicates.")
    if req.dates[-1] > req.asOf:
        errors.append("Observations extend past the valuation date.")
    if (req.asOf - req.dates[-1]).days > req.maxAgeDays:
        errors.append("Price history is stale relative to the submitted as-of date.")
    for symbol, values in req.prices.items():
        arr = np.asarray(values, dtype=float)
        if not np.all(np.isfinite(arr)) or np.any(arr <= 0):
            errors.append(f"{symbol}: non-finite or non-positive price.")
            continue
        if np.any(np.abs(arr[1:] / arr[:-1] - 1) > .5):
            warnings.append(f"{symbol}: large price move; verify corporate actions or source quality.")
    if req.currencies is not None and set(req.currencies) != set(req.prices):
        errors.append("Currency metadata must cover all assets.")
    if req.fxHistory and req.currencies is None:
        errors.append("FX history requires explicit currency metadata.")
    if req.benchmark is not None:
        arr = np.asarray(req.benchmark, dtype=float)
        if not np.all(np.isfinite(arr)) or np.any(arr <= 0):
            errors.append("Benchmark contains invalid prices.")
    warnings.append("Corporate actions, trading-calendar completeness and external source authenticity are not independently verified.")
    return {"passed": not errors, "errors": errors, "warnings": warnings,
            "observations": len(req.dates), "assets": len(req.prices),
            "lastObservation": req.dates[-1].isoformat(), "asOf": req.asOf.isoformat()}


def scenario_matrix(symbols, weights, scenarios):
    """One bounded matrix product for all shocks; zero for unshocked assets."""
    if not scenarios:
        return []
    shocks = np.asarray([[s.shocks.get(symbol, 0.) for symbol in symbols] for s in scenarios])
    contributions = shocks * np.asarray(weights)
    return [{"name": s.name, "portfolioReturn": float(row.sum()),
             "contributions": dict(zip(symbols, row.tolist()))}
            for s, row in zip(scenarios, contributions)]


def investment_report(req: InvestmentRequest) -> dict:
    fingerprint = hashlib.sha256(json.dumps(req.model_dump(mode="json"), sort_keys=True,
                                             separators=(",", ":")).encode()).hexdigest()
    quality = quality_checks(req)
    result = {"inputHash": fingerprint, "dataSource": req.dataSource, "quality": quality,
              "approval": "human_review_required", "status": "blocked", "risk": None,
              "policy": [], "scenarios": [], "optimization": None, "optimizationError": None}
    if not quality["passed"]:
        return result
    try:
        prices = (to_base_prices(req.prices, req.currencies, req.fxHistory or {}, req.baseCurrency)
                  if req.currencies is not None else req.prices)
        report = risk_report(prices, req.weights, req.benchmark, req.riskFreeRate,
                             req.confidence, req.periodsPerYear, req.covarianceMethod)
    except (RiskInputError, ValueError) as exc:
        quality["passed"] = False
        quality["errors"].append(str(exc))
        return result
    p = report["portfolio"]
    checks = [("annual_volatility", p["annualizedVolatility"], req.maxAnnualVolatility),
              ("expected_shortfall", p["conditionalValueAtRisk"], req.maxExpectedShortfall)]
    checks += [(f"position:{symbol}", weight, req.maxPositionWeight)
               for symbol, weight in report["weights"].items()]
    policy = [{"rule": name, "observed": value, "limit": limit, "passed": value <= limit + 1e-12}
              for name, value, limit in checks]
    result.update(risk=report, policy=policy,
                  scenarios=scenario_matrix(report["symbols"], list(report["weights"].values()), req.scenarios),
                  status="review_required" if all(x["passed"] for x in policy) else "policy_exception")
    if req.optimize:
        try:
            result["optimization"] = optimization_report(prices,
                PortfolioConstraints(max_weight=req.maxPositionWeight), req.weights,
                req.riskFreeRate, req.covarianceMethod, req.periodsPerYear, 10)
        except (OptimizationError, RiskInputError, ValueError) as exc:
            result["optimizationError"] = str(exc)
            if result["status"] == "review_required":
                result["status"] = "policy_exception"
    return result


class PerformanceRequest(BaseModel):
    dates: list[date] = Field(min_length=2, max_length=2520)
    values: list[float] = Field(min_length=2, max_length=2520)
    flows: list[float] = Field(min_length=2, max_length=2520)
    benchmarkReturns: list[float] | None = Field(default=None, max_length=2519)


def performance_report(req: PerformanceRequest) -> dict:
    """End-of-period flows: positive deposits, negative withdrawals; values are post-flow."""
    n = len(req.dates)
    if len(req.values) != n or len(req.flows) != n or req.flows[0] != 0:
        raise ValueError("aligned dates, values and flows required; initial flow must be zero")
    if any(a >= b for a, b in zip(req.dates, req.dates[1:])):
        raise ValueError("dates must strictly increase")
    v, f = np.asarray(req.values), np.asarray(req.flows)
    if not np.all(np.isfinite(v)) or not np.all(np.isfinite(f)) or np.any(v <= 0):
        raise ValueError("finite flows and positive valuations required")
    returns = (v[1:] - f[1:]) / v[:-1] - 1
    if np.any(returns < -1):
        raise ValueError("pre-flow valuation cannot be negative")
    twr = float(np.prod(1 + returns) - 1)
    # Investor-perspective flows, including terminal liquidation.
    cf = -f.copy()
    cf[0] = -v[0]
    cf[-1] += v[-1]
    years = np.asarray([(d - req.dates[0]).days / 365 for d in req.dates])
    signs = np.sign(cf[cf != 0])
    xirr, reason = None, "ambiguous cash-flow signs"
    # A single sign change supports a unique root. Never choose arbitrarily
    # from multiple possible roots when flows alternate signs.
    if np.count_nonzero(signs[1:] != signs[:-1]) == 1:
        from scipy.optimize import brentq  # slow to import, so only when needed

        def npv(log_rate):
            return float(np.dot(cf, np.exp(-log_rate * years)))
        lo, hi = -13., 13.
        if npv(lo) * npv(hi) < 0:
            xirr, reason = math.expm1(brentq(npv, lo, hi)), None
        else:
            reason = "root outside supported range"
    result = {"timeWeightedReturn": twr, "moneyWeightedAnnualReturn": xirr,
              "xirrUnavailableReason": reason, "periodReturns": returns.tolist(),
              "benchmarkReturn": None, "activeReturn": None,
              "flowConvention": "end_of_period_post_flow_values_actual_365"}
    if req.benchmarkReturns is not None:
        bench = np.asarray(req.benchmarkReturns)
        if len(bench) != n - 1 or not np.all(np.isfinite(bench)) or np.any(bench < -1):
            raise ValueError("benchmark returns must align with valuation periods")
        result["benchmarkReturn"] = float(np.prod(1 + bench) - 1)
        result["activeReturn"] = twr - result["benchmarkReturn"]
    return result
