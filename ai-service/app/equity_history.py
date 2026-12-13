"""Bounded, explicitly sourced IEX historical daily OHLCV snapshots.

No credential-dependent public feed, scraping, synthetic bars or brokerage access.
Only a trusted operator may import already licensed historical data.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import math
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from .market_archive import MarketArchive, utc_now
from .market_data import MarketDataError

SYMBOLS = frozenset({"AAPL", "MSFT", "NVDA", "TSLA", "GOOGL", "BRK.B",
                     "SPY", "VTI", "BND", "VXUS", "GLD", "AMZN"})
SOURCE = "IEX Exchange HIST"
TERMS = "https://www.iex.io/legal/hist-data-terms"
ATTRIBUTION = ("Data provided for free by IEX. By accessing or using IEX Historical Data, "
               "you agree to the IEX Historical Data Terms of Use.")
MAX_BYTES = 512_000
FIELDS = ("date", "open", "high", "low", "close", "volume")


def market_day() -> date:
    return datetime.now(ZoneInfo("America/New_York")).date()


def series_key(symbol: str) -> str:
    if symbol not in SYMBOLS:
        raise ValueError("Unsupported equity symbol")
    return "IEX_" + symbol


def _bar(row: dict, day_limit: date) -> dict:
    if set(row) != set(FIELDS):
        raise ValueError("Unexpected bar fields")
    day = date.fromisoformat(row["date"])
    if row["date"] != day.isoformat() or day >= day_limit or day.weekday() >= 5:
        raise ValueError("Invalid historical session date")
    prices = {}
    for key in ("open", "high", "low", "close"):
        raw = row[key]
        if isinstance(raw, bool):
            raise ValueError("Invalid price")
        value = float(raw)
        if not math.isfinite(value) or not 0 < value <= 1e9:
            raise ValueError("Invalid price")
        prices[key] = value
    if not prices["low"] <= min(prices["open"], prices["close"]) <= max(prices["open"], prices["close"]) <= prices["high"]:
        raise ValueError("Inconsistent OHLC")
    raw_volume = row["volume"]
    if isinstance(raw_volume, bool) or not isinstance(raw_volume, (int, str)) or not str(raw_volume).isascii() or not str(raw_volume).isdigit():
        raise ValueError("Volume must be an integer share count")
    volume = int(raw_volume)
    if not 0 < volume <= 10**12:
        raise ValueError("Invalid observed volume")
    return {"date": day.isoformat(), **prices, "volume": volume}


def normalize_csv(symbol: str, content: bytes, *, now: date | None = None) -> dict:
    series_key(symbol)
    if not 0 < len(content) <= MAX_BYTES:
        raise ValueError("Invalid file size")
    today = now or market_day()
    reader = csv.DictReader(io.StringIO(content.decode("utf-8-sig"), newline=""))
    if reader.fieldnames != list(FIELDS):
        raise ValueError("Expected date,open,high,low,close,volume")
    rows = []
    seen = set()
    for row in reader:
        bar = _bar(row, today)
        if bar["date"] in seen or len(rows) >= 366:
            raise ValueError("Duplicate date or too many bars")
        seen.add(bar["date"])
        rows.append(bar)
    rows.sort(key=lambda b: b["date"])
    if len(rows) < 2:
        raise ValueError("At least two observed sessions required")
    if (date.fromisoformat(rows[-1]["date"]) - date.fromisoformat(rows[0]["date"])).days > 365:
        raise ValueError("Snapshot span exceeds 366 calendar days")
    return {"symbol": symbol, "source": SOURCE, "sourceUrl": TERMS,
            "attribution": ATTRIBUTION, "currency": "USD", "frequency": "daily",
            "coverage": "IEX exchange only; historical, not consolidated or live",
            "adjustment": "unadjusted", "session": "regular trading hours",
            "importedAt": utc_now(), "inputSha256": hashlib.sha256(content).hexdigest(),
            "observations": rows}


def present_equity(payload: dict, symbol: str, days: int, *, now: date | None = None) -> dict:
    """Revalidate persisted data, never extrapolate or fill absent sessions."""
    today = now or market_day()
    try:
        if (payload["symbol"] != symbol or payload["source"] != SOURCE or
                payload["sourceUrl"] != TERMS or payload["currency"] != "USD" or
                payload["frequency"] != "daily" or payload["adjustment"] != "unadjusted" or
                payload["session"] != "regular trading hours" or
                payload["attribution"] != ATTRIBUTION):
            raise ValueError("Invalid source")
        rows = [_bar(row, today) for row in payload["observations"]]
        if not 2 <= len(rows) <= 366 or any(a["date"] >= b["date"] for a, b in zip(rows, rows[1:])):
            raise ValueError("Invalid snapshot ordering")
        if (date.fromisoformat(rows[-1]["date"]) - date.fromisoformat(rows[0]["date"])).days > 365:
            raise ValueError("Invalid snapshot span")
        digest = payload["inputSha256"]
        if not isinstance(digest, str) or len(digest) != 64 or any(ch not in "0123456789abcdef" for ch in digest):
            raise ValueError("Invalid provenance digest")
        imported = datetime.fromisoformat(payload["importedAt"])
        if imported.tzinfo is None or imported > datetime.now(timezone.utc) + timedelta(minutes=1):
            raise ValueError("Invalid import timestamp")
        if days not in (30, 90, 365):
            raise ValueError("Invalid range")
        cutoff = (today - timedelta(days=days)).isoformat()
        visible = [row for row in rows if row["date"] >= cutoff]
        if not visible:
            raise ValueError("No observations in requested range")
        last = rows[-1]
        prior = rows[-2]
        age = (today - date.fromisoformat(last["date"])).days
        return {"symbol": symbol, "source": SOURCE, "sourceUrl": TERMS, "attribution": ATTRIBUTION,
                "coverage": "IEX exchange only; historical, not consolidated or live",
                "currency": "USD", "frequency": "daily", "adjustment": "unadjusted",
                "session": "regular trading hours", "dataMode": "published_historical",
                "importedAt": payload["importedAt"], "inputSha256": digest,
                "asOf": last["date"], "ageDays": age,
                "freshness": "older_than_expected" if age > 4 else "recent",
                "observations": visible, "firstObservation": visible[0]["date"],
                "count": len(visible), "latest": last, "previousObservedClose": prior["close"],
                "previousObservation": prior["date"],
                "changeSincePreviousObservation": last["close"] - prior["close"],
                "changePercentSincePreviousObservation": (last["close"] / prior["close"] - 1) * 100,
                "observedLow": min(row["low"] for row in visible),
                "observedHigh": max(row["high"] for row in visible),
                "marketCap": None, "peRatio": None}
    except (KeyError, TypeError, ValueError, OverflowError) as exc:
        raise MarketDataError("Invalid or unavailable historical equity snapshot") from exc


def import_snapshot(archive: MarketArchive, symbol: str, content: bytes) -> dict:
    """Explicit full snapshot replacement; never replace a newer observation."""
    payload = normalize_csv(symbol, content)
    key = series_key(symbol)
    old = archive.get(key)
    if old and old["payload"]:
        previous = old["payload"]
        if previous["observations"][-1]["date"] > payload["observations"][-1]["date"]:
            raise ValueError("Cannot replace newer historical snapshot")
        if previous["inputSha256"] == payload["inputSha256"]:
            return previous
    archive.record(key, payload, payload["importedAt"])
    return payload


def main():
    parser = argparse.ArgumentParser(description="Import a vetted, unadjusted regular-session IEX HIST daily CSV")
    parser.add_argument("symbol", choices=sorted(SYMBOLS))
    parser.add_argument("csv_file", type=Path)
    parser.add_argument("--accept-iex-terms", action="store_true", required=True,
                        help="Confirm source provenance, historical-only IEX rights and attribution")
    args = parser.parse_args()
    url = os.getenv("FINVISION_MARKET_DATABASE_URL")
    if not url:
        raise SystemExit("FINVISION_MARKET_DATABASE_URL required; no implicit database writes")
    with args.csv_file.open("rb") as stream:
        content = stream.read(MAX_BYTES + 1)
    # Validate before touching any database.
    normalize_csv(args.symbol, content)
    archive = MarketArchive(url)
    archive.initialize()
    payload = import_snapshot(archive, args.symbol, content)
    print(f"{args.symbol}: {len(payload['observations'])} historical IEX observations; "
          f"last={payload['observations'][-1]['date']} sha256={payload['inputSha256']}")


if __name__ == "__main__":
    main()
