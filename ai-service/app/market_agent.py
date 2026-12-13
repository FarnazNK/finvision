"""Bounded, deterministic public-market research for the financial assistant.

No portfolio snapshot, model, account data or arbitrary URL reaches these tools.
The response is assembled from typed, fixed fields rather than model prose.
"""
from __future__ import annotations

import math
import re

from .market_catalog import FX
from .market_data import MarketDataError
from .market_quant import DatasetLoader, _validated_series, fx_basket_risk, yield_curve_report
from .risk_engine import RiskInputError
from .schemas import Citation, InsightsResponse
from .public_market_data import SOURCE_URL
from .market_catalog import STATCAN_YIELD_URL

_PAIR = re.compile(r"\b(USD|EUR|GBP)\s*[/ -]\s*CAD\b", re.I)
_HISTORY = re.compile(r"\b(history|historical|trend|change|return|volatility|risk|backtest|forecast|predict|compare|since|between|ago|yesterday|last|previous|past)\b", re.I)
_PORTFOLIO_HISTORY = re.compile(r"\b(var|cvar|value at risk|expected shortfall|drawdown|backtest\w*|sharpe|sortino|volatility|efficient frontier|tracking error|historical returns?|optimi[sz]\w*)\b", re.I)


def market_intent(question: str) -> str | None:
    # Fixed, narrow allowlist. Never use a model to choose provider/URL/arguments.
    q = question.casefold()
    # Do not imply that public rate analytics revalue the caller's actual holdings.
    if re.search(r"\b(my|our)\s+(portfolio|holdings|account|positions|returns|risk)\b", q):
        return None
    if re.search(r"\b(?:canadian|canada|bank of canada|government of canada)\b", q) and re.search(r"\byield curve\b", q):
        return "yield_curve"
    if re.search(r"\b(?:fx|currency|exchange[- ]rate)\s+basket\b", q):
        return "fx_basket"
    pairs = set(_PAIR.findall(question.upper()))
    if len(pairs) == 1 and not _HISTORY.search(q) and not re.search(r"\b\d{4}-\d{2}-\d{2}\b|\b20\d{2}\b", q):
        return "FX" + pairs.pop() + "CAD"
    return None


def unsupported_history(question: str) -> bool:
    return bool(_PORTFOLIO_HISTORY.search(question))


def _cite(ref: str, path: str, value: float, display: str, source: str) -> Citation:
    if not math.isfinite(value):
        raise MarketDataError("Nonfinite research metric")
    return Citation(kind="figure", ref=ref, path=path, value=value, text=display, source=source)


def market_answer(intent: str, loader: DatasetLoader) -> InsightsResponse:
    """Only allow-listed reports, with source/date and field-level citations."""
    try:
        if intent in FX:
            data = loader(intent, 30)
            rows = _validated_series(intent, data)
            day = next(reversed(rows))
            value = rows[day]
            shown = f"{value:.6g} CAD"
            body = f"Bank of Canada published {FX[intent]} at {shown} per unit of {intent[2:5]} on {day}. This is an indicative daily exchange rate, not a live executable quote."
            cites = [_cite(intent, f"observations[{day}].value", value, shown, SOURCE_URL)]
            sources = [(intent, SOURCE_URL)]
        elif intent == "yield_curve":
            report = yield_curve_report(90, loader)
            latest = report["latest"]
            fields = [("yield2yPct", "two-year yield", "%"), ("yield5yPct", "five-year yield", "%"),
                      ("yield10yPct", "ten-year yield", "%"), ("spread10y2yBps", "ten-minus-two spread", " bps")]
            cites, parts = [], []
            for field, label, unit in fields:
                value = latest[field]
                shown = f"{value:.2f}{unit}"
                parts.append(f"{label}: {shown}")
                cites.append(_cite(intent, "latest."+field, value, shown, STATCAN_YIELD_URL))
            body = f"Government of Canada benchmark yields (Statistics Canada) on {report['asOf']}: " + "; ".join(parts) + ". These are yields and a yield spread, not bond returns."
            sources = [(p["series"], STATCAN_YIELD_URL) for p in report["provenance"]]
        elif intent == "fx_basket":
            report = fx_basket_risk(90, loader)
            risk = report["risk"]["portfolio"]
            fields = [("totalReturn", "sample rate change"), ("annualizedVolatility", "annualized volatility"),
                      ("maxDrawdown", "maximum drawdown")]
            cites, parts = [], []
            for field, label in fields:
                value = risk[field]
                shown = f"{value*100:.2f}%"
                parts.append(f"{label}: {shown}")
                cites.append(_cite(intent, "risk.portfolio."+field, value, shown, SOURCE_URL))
            body = (f"Equal-weight USD/EUR/GBP indicative FX basket in CAD, trailing ninety calendar days, "
                    f"aligned sample {report['dates'][0]} to {report['dates'][-1]}: " + "; ".join(parts)
                    + ". Historical rate analysis only; excludes carry, transaction costs and executable quotes.")
            sources = [(p["series"], SOURCE_URL) for p in report["provenance"]]
        else:
            raise MarketDataError("Unknown market research intent")
        return InsightsResponse(answer=body, model="deterministic-market",
                                citations=[Citation(kind="metric", ref=intent),
                                           *[Citation(kind="document", ref=key, source=url) for key, url in sources],
                                           *cites])
    except (MarketDataError, RiskInputError, OverflowError, KeyError, TypeError, ValueError):
        return InsightsResponse(answer="Reliable published market data is unavailable or insufficient for this analysis. No simulated or stale values were substituted.",
                                model="deterministic-market", guardrail="unavailable:market_data")
