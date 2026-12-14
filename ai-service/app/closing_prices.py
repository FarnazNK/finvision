"""Daily closing prices from Tiingo's end-of-day API.

A free Tiingo account key is required for ingestion only; the API serves the archived,
revalidated snapshot and never calls Tiingo or substitutes simulated prices.
"""
from __future__ import annotations

import math
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from .market_archive import utc_now
from .market_catalog import bounded_json
from .market_data import MarketDataError

SYMBOLS = ("VTI", "VXUS", "BND", "AAPL", "MSFT", "GLD", "NVDA", "TSLA", "GOOGL", "BRK.B", "SPY", "AMZN")
SOURCE = "Tiingo"
SOURCE_URL = "https://www.tiingo.com/"
ATTRIBUTION = "End-of-day prices provided by Tiingo."
API_URL = "https://api.tiingo.com/tiingo/daily/{ticker}/prices"
MAX_SESSIONS = 520
HISTORY_DAYS = 760


def market_day() -> date:
    return datetime.now(ZoneInfo("America/New_York")).date()


def series_key(symbol: str) -> str:
    if symbol not in SYMBOLS:
        raise ValueError("Unsupported symbol")
    return "EOD_" + symbol.replace(".", "_")


def _price(raw) -> float:
    if isinstance(raw, bool) or raw is None:
        raise ValueError("Invalid price")
    value = float(raw)
    if not math.isfinite(value) or not 0 < value <= 1e7:
        raise ValueError("Invalid price")
    return value


def _rows(items, today: date) -> list[dict]:
    if not isinstance(items, list):
        raise ValueError("Expected a list of sessions")
    rows = []
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("Invalid session")
        day = date.fromisoformat(str(item["date"])[:10])
        if day > today or day.weekday() >= 5:
            raise ValueError("Invalid session date")
        rows.append({"date": day.isoformat(), "close": _price(item["close"]), "adjClose": _price(item["adjClose"])})
    rows.sort(key=lambda row: row["date"])
    if len(rows) < 2 or any(a["date"] >= b["date"] for a, b in zip(rows, rows[1:])):
        raise ValueError("Need at least two distinct sessions")
    return rows[-MAX_SESSIONS:]


def normalize(symbol: str, raw, *, now: date | None = None) -> dict:
    series_key(symbol)
    try:
        rows = _rows(raw, now or market_day())
    except (KeyError, TypeError, ValueError, OverflowError) as exc:
        raise MarketDataError("Invalid Tiingo response") from exc
    return {"symbol": symbol, "source": SOURCE, "sourceUrl": SOURCE_URL, "attribution": ATTRIBUTION,
            "currency": "USD", "frequency": "daily", "retrievedAt": utc_now(), "observations": rows}


def fetch(symbol: str, api_key: str, *, now: date | None = None) -> dict:
    today = now or market_day()
    raw = bounded_json(API_URL.format(ticker=symbol.replace(".", "-")),
                       params={"startDate": (today - timedelta(days=HISTORY_DAYS)).isoformat()},
                       headers={"Authorization": "Token " + api_key, "Content-Type": "application/json"})
    return normalize(symbol, raw, now=today)


def present(payloads: dict[str, dict | None], *, now: date | None = None) -> dict:
    """Revalidate archived snapshots; symbols with invalid or missing data are omitted, never filled."""
    today = now or market_day()
    series = {}
    for symbol, payload in payloads.items():
        if not payload:
            continue
        try:
            if (payload["symbol"] != symbol or payload["source"] != SOURCE or
                    payload["currency"] != "USD" or payload["frequency"] != "daily"):
                raise ValueError("Invalid source")
            rows = _rows(payload["observations"], today)
        except (KeyError, TypeError, ValueError, OverflowError):
            continue
        series[symbol] = {"asOf": rows[-1]["date"], "observations": rows}
    if not series:
        raise MarketDataError("No closing prices archived")
    return {"source": SOURCE, "sourceUrl": SOURCE_URL, "attribution": ATTRIBUTION, "currency": "USD",
            "asOf": max(item["asOf"] for item in series.values()), "series": series}
