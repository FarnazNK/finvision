"""Deterministic research over official daily market observations.

Only retrospective samples are analyzed. Published daily FX is indicative,
not an executable price or a funded currency strategy. Yields are not prices.
"""
from __future__ import annotations

import hashlib
import json
import math
from datetime import date
from statistics import stdev
from typing import Annotated, Callable, Literal

from pydantic import BaseModel, ConfigDict, Field, FiniteFloat

from .fx_valuation import to_base_prices
from .market_catalog import FX, YIELDS, series_source
from .market_data import MarketDataError
from .risk_engine import RiskInputError, risk_report, returns_matrix, normalize_weights, portfolio_returns
from .portfolio_optimizer import optimization_report
from .risk_backtesting import walk_forward_backtest

MIN_OBSERVATIONS = 20
FX_IDS = tuple(FX)
YIELD_IDS = tuple(YIELDS)
CURRENCY_SERIES = {"USD": "FXUSDCAD", "EUR": "FXEURCAD", "GBP": "FXGBPCAD"}
DatasetLoader = Callable[[str, int], dict]


class DatedAsset(BaseModel):
    model_config = ConfigDict(extra="forbid")
    symbol: str = Field(min_length=1, max_length=20, pattern=r"^[A-Za-z0-9._:-]+$")
    currency: Literal["CAD", "USD", "EUR", "GBP"]
    prices: list[FiniteFloat] = Field(min_length=MIN_OBSERVATIONS, max_length=366)


class CurrencyRiskInsightRequest(BaseModel):
    """A visitor's question, amount and limit, in CAD. Used for one answer and never stored."""
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    question: str = Field(min_length=1, max_length=300)
    # Earlier questions, oldest first, sent by the browser so follow-ups make sense. Never stored.
    history: list[Annotated[str, Field(min_length=1, max_length=300)]] = Field(default_factory=list, max_length=3)
    amount: FiniteFloat = Field(ge=1, le=1e9)
    limit: FiniteFloat = Field(ge=0, le=1e9)
    days: Literal[90, 365] = 365


class PublishedFxRiskRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    dates: list[date] = Field(min_length=MIN_OBSERVATIONS, max_length=366)
    assets: list[DatedAsset] = Field(min_length=1, max_length=12)
    weights: dict[str, FiniteFloat] | None = Field(default=None, max_length=12)
    covariance_method: Literal["sample", "ewma", "ledoit_wolf"] = "ledoit_wolf"


def _validated_series(series: str, data: dict, *, fresh: bool = True) -> dict[str, float]:
    expected_unit = "CAD per " + series[2:5] if series in FX else "%"
    try:
        if (series not in FX and series not in YIELDS) or data["series"] != series or (
            data["source"] != series_source(series) or data["frequency"] != "daily" or data["unit"] != expected_unit
        ):
            raise ValueError("Unexpected dataset identity")
        if fresh and (data["freshness"] != "recent" or data["origin"] == "archive_fallback"):
            raise ValueError("Dataset stale or fallback")
        rows = data["observations"]
        if not isinstance(rows, list) or not 1 <= len(rows) <= 366:
            raise ValueError("Invalid observation count")
        result = {}
        previous = ""
        for row in rows:
            day = row["date"]
            if date.fromisoformat(day).isoformat() != day or day <= previous:
                raise ValueError("Unordered or invalid observation date")
            value = row["value"]
            if isinstance(value, bool) or not isinstance(value, (float, int)) or not math.isfinite(value):
                raise ValueError("Invalid observation")
            if series in FX and not 0 < value < 1000:
                raise ValueError("Invalid FX rate")
            if series in YIELDS and abs(value) > 1000:
                raise ValueError("Invalid yield")
            result[day] = float(value)
            previous = day
        if data["asOf"] != previous:
            raise ValueError("Observation date mismatch")
        return result
    except (KeyError, TypeError, ValueError, OverflowError) as exc:
        raise MarketDataError("Unusable published dataset") from exc


def _load(ids: tuple[str, ...], days: int, loader: DatasetLoader):
    datasets = {key: loader(key, days) for key in ids}
    values = {key: _validated_series(key, data) for key, data in datasets.items()}
    return datasets, values


def _provenance(datasets: dict, values: dict) -> list[dict]:
    result = []
    for key, data in datasets.items():
        # Hash only the exact observations used, not the retrieval clock or user data.
        encoded = json.dumps(values[key], sort_keys=True, separators=(",", ":"), allow_nan=False)
        result.append({**{field: data.get(field) for field in (
            "series", "source", "sourceUrl", "unit", "frequency", "fetchedAt", "asOf", "origin", "freshness"
        )}, "observationSha256": hashlib.sha256(encoded.encode()).hexdigest()})
    return result


def _common_dates(values: dict) -> list[str]:
    dates = sorted(set.intersection(*(set(rows) for rows in values.values())))
    if len(dates) < MIN_OBSERVATIONS:
        raise MarketDataError("Insufficient aligned published observations")
    return dates


def fx_basket_risk(days: int, loader: DatasetLoader) -> dict:
    datasets, values = _load(FX_IDS, days, loader)
    dates = _common_dates(values)
    aligned = {key: {d: rows[d] for d in dates} for key, rows in values.items()}
    prices = {FX[key]: list(rows.values()) for key, rows in aligned.items()}
    return {
        "dataMode": "published", "baseCurrency": "CAD", "dates": dates,
        "droppedObservationCounts": {key: len(values[key]) - len(dates) for key in values},
        "provenance": _provenance(datasets, aligned),
        "methodology": "Equal-weight indicative FX-rate basket, constant weights each observation; no interest, costs or executable trade prices. Annualization assumes 252 observation periods; gaps are not filled.",
        "risk": risk_report(prices),
    }


CURRENCY_NAMES = {"USD": "US dollar", "EUR": "euro", "GBP": "British pound"}


def fx_loss_check(report: dict, amount: float, limit: float) -> dict:
    """Largest published drop per currency, scaled to an amount and compared with a limit."""
    rows = []
    for code, series in CURRENCY_SERIES.items():
        asset = report["risk"]["assets"][FX[series]]
        drop = abs(asset["maxDrawdown"])
        rows.append({"symbol": code, "name": CURRENCY_NAMES[code], "change": asset["totalReturn"], "biggestDrop": drop,
                     "loss": amount * drop, "aboveLimit": amount * drop > limit})
    rows.sort(key=lambda row: row["loss"], reverse=True)
    return {"amount": amount, "limit": limit, "currencies": rows}


def yield_check(report: dict) -> dict:
    """Latest Canadian government bond yields and how far each moved, in percent and percentage points."""
    latest = report["latest"]
    rows = [{"symbol": f"{n}Y", "name": f"{n}-year", "level": latest[f"yield{n}yPct"],
             "change": report["changes"][series]["netChangeBps"] / 100} for n, series in zip((2, 5, 10), YIELD_IDS)]
    return {"asOf": report["asOf"], "yields": rows, "gap": latest["spread10y2yBps"] / 100}


def yield_curve_report(days: int, loader: DatasetLoader) -> dict:
    datasets, values = _load(YIELD_IDS, days, loader)
    dates = _common_dates(values)
    aligned = {key: {d: rows[d] for d in dates} for key, rows in values.items()}
    history = []
    for d in dates:
        y2, y5, y10 = (aligned[key][d] for key in YIELD_IDS)
        history.append({"date": d, "yield2yPct": y2, "yield5yPct": y5, "yield10yPct": y10,
                        "spread10y2yBps": (y10-y2)*100, "spread10y5yBps": (y10-y5)*100})
    changes = {}
    for key, rows in aligned.items():
        levels = list(rows.values())
        moves = [(b-a)*100 for a, b in zip(levels, levels[1:])]
        changes[key] = {"netChangeBps": (levels[-1]-levels[0])*100,
                        "sampleChangeStdDevBps": stdev(moves)}
    return {
        "dataMode": "published", "asOf": dates[-1], "history": history, "latest": history[-1],
        "changes": changes, "droppedObservationCounts": {key: len(values[key])-len(dates) for key in values},
        "provenance": _provenance(datasets, aligned),
        "methodology": "Yields are percentage points; changes and spreads are basis points. Change dispersion is per aligned observation interval, not annualized. Not bond total returns or a zero-coupon curve.",
    }


def _cad_inputs(req: PublishedFxRiskRequest, loader: DatasetLoader, as_of: date) -> tuple[dict, dict]:
    """Require exact date alignment; never use a future quote or forward fill."""
    dates = [d.isoformat() for d in req.dates]
    if dates != sorted(set(dates)) or req.dates[-1] > as_of:
        raise RiskInputError("Dates must be unique, increasing and not in the future")
    if any(d.weekday() >= 5 for d in req.dates):
        raise RiskInputError("Use weekday market observation dates")
    prices = {}
    currencies = {}
    for asset in req.assets:
        if asset.symbol in prices or len(asset.prices) != len(dates):
            raise RiskInputError("Unique symbols and one price per date are required")
        if any(not 1e-10 <= p <= 1e12 for p in asset.prices):
            raise RiskInputError("Prices must be positive and within supported numeric bounds")
        prices[asset.symbol] = asset.prices
        currencies[asset.symbol] = asset.currency
    if req.weights is not None and any(w < 0 or w > 1 for w in req.weights.values()):
        raise RiskInputError("Weights must be fractions between zero and one")
    required = tuple(sorted({CURRENCY_SERIES[c] for c in currencies.values() if c != "CAD"}))
    datasets, values = _load(required, 365, loader) if required else ({}, {})
    aligned = {}
    for key, rows in values.items():
        if any(d not in rows for d in dates):
            raise RiskInputError("Exact published FX observations are required for every supplied date")
        aligned[key] = {d: rows[d] for d in dates}
    rates = {key[2:5]: list(rows.values()) for key, rows in aligned.items()}
    converted = to_base_prices(prices, currencies, rates, "CAD")
    return converted, {
        "dataMode": "user_supplied_prices_with_published_fx" if required else "user_supplied_prices",
        "baseCurrency": "CAD", "dates": dates, "assetCurrencies": currencies,
        "provenance": _provenance(datasets, aligned),
        "methodology": "User-supplied prices are not independently verified. Exact same-date indicative FX conversion; constant-weight historical risk with 252 observation periods per year. Not a point-in-time backtest or executable valuation.",
    }


def cad_portfolio_risk(req: PublishedFxRiskRequest, loader: DatasetLoader, as_of: date) -> dict:
    converted, metadata = _cad_inputs(req, loader, as_of)
    return {**metadata, "risk": risk_report(converted, req.weights, covariance_method=req.covariance_method)}


class PublishedPortfolioResearchRequest(PublishedFxRiskRequest):
    benchmark: DatedAsset | None = None
    lookback: int = Field(default=60, ge=20, le=250)
    rebalance_every: int = Field(default=21, ge=10, le=90)
    cost_bps: FiniteFloat = Field(default=10, ge=0, le=100)
    stress_periods: int = Field(default=5, ge=1, le=20)


def historical_stress(prices: dict, dates: list[str], weights: dict | None, periods: int) -> dict:
    """Replay the worst observed contiguous return window for fixed initial weights.

    Constant-weight daily rebalancing, no costs; overlapping windows allowed.
    This is descriptive sample selection, not a scenario forecast.
    """
    symbols, returns = returns_matrix(prices)
    w = normalize_weights(symbols, weights)
    portfolio = portfolio_returns(returns, w)
    if not 1 <= periods <= len(portfolio):
        raise RiskInputError("Stress window exceeds available observations")
    windows = [(math.prod(1 + float(r) for r in portfolio[i:i+periods])-1, i)
               for i in range(len(portfolio)-periods+1)]
    loss, start = min(windows)
    return {"startDate": dates[start], "endDate": dates[start+periods],
            "periods": periods, "portfolioReturn": loss, "windowsExamined": len(windows),
            "assetReturns": {symbol: math.prod(1+float(r) for r in returns[start:start+periods, j])-1
                             for j, symbol in enumerate(symbols)},
            "methodology": "Worst observed compounded constant-weight portfolio window, not a forecast; no trading costs."}


def cad_portfolio_research(req: PublishedPortfolioResearchRequest, loader: DatasetLoader, as_of: date) -> dict:
    if len(req.assets) < 2 or len(req.dates) - req.lookback < 20:
        raise RiskInputError("Research needs two assets and at least twenty observations after lookback")
    if len(req.assets) > 11 and req.benchmark is not None:
        raise RiskInputError("At most eleven assets plus benchmark")
    if req.benchmark and req.benchmark.symbol in {a.symbol for a in req.assets}:
        raise RiskInputError("Benchmark needs a distinct symbol")
    # Validate weights against the investable universe, not the benchmark.
    normalize_weights([a.symbol for a in req.assets], req.weights)
    combined = req.model_copy(update={"assets": req.assets + ([req.benchmark] if req.benchmark else [])})
    prices, metadata = _cad_inputs(combined, loader, as_of)
    benchmark = prices.pop(req.benchmark.symbol) if req.benchmark else None
    risk = risk_report(prices, req.weights, benchmark=benchmark, covariance_method=req.covariance_method)
    optimized = optimization_report(prices, current_weights=req.weights, covariance_method=req.covariance_method,
                                    frontier_points=15)
    strategies = ("equal_weight", "min_variance", "max_sharpe") + (("fixed",) if req.weights is not None else ())
    backtest = walk_forward_backtest(prices, strategies=strategies, weights=req.weights, lookback=req.lookback,
                                     rebalance_every=req.rebalance_every, cost_bps=req.cost_bps,
                                     covariance_method=req.covariance_method)
    backtest["dates"] = metadata["dates"][backtest["outOfSampleStartIndex"]:]
    backtest["initialEstablishmentCostsIncluded"] = False
    return {**metadata, "methodology": "User-supplied price histories, exact-date published FX where needed. In-sample optimization is separate from trailing-window walk-forward simulation. No initial establishment costs, no dividends unless reflected in input prices, no executable prices or advice.",
            "benchmarkSymbol": req.benchmark.symbol if req.benchmark else None,
            "risk": risk, "optimization": optimized, "backtest": backtest,
            "historicalStress": historical_stress(prices, metadata["dates"], req.weights, req.stress_periods)}
