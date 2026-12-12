"""Key-free daily FX ingestion from Bank of Canada Valet."""
from __future__ import annotations

import logging
import math
import time
from datetime import date, datetime, timedelta, timezone
from threading import Lock
from typing import Literal
from zoneinfo import ZoneInfo

import httpx

from .market_data import MarketDataError

FxSeries = Literal["FXUSDCAD", "FXEURCAD", "FXGBPCAD"]
FxDays = Literal["30", "90", "365"]
SERIES = {"FXUSDCAD": "USD", "FXEURCAD": "EUR", "FXGBPCAD": "GBP"}
SOURCE_URL = "https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/"
logger = logging.getLogger("finvision.market_data")


def normalize_fx(payload: object, series: str, start: date, end: date) -> tuple[list[dict], int]:
    if not isinstance(payload, dict) or not isinstance(payload.get("observations"), list):
        raise MarketDataError("Invalid Valet observations")
    rows = payload["observations"]
    if len(rows) > 366:
        raise MarketDataError("Too many observations")
    seen: set[date] = set()
    result: list[dict] = []
    missing = 0
    for row in rows:
        try:
            day = date.fromisoformat(row["d"])
            if row["d"] != day.isoformat() or day in seen or not start <= day <= end:
                raise ValueError("Invalid or duplicate date")
            seen.add(day)
            raw = row[series]["v"]
            if raw is None or raw == "":
                missing += 1
                continue
            if isinstance(raw, bool) or not isinstance(raw, (str, int, float)):
                raise ValueError("Invalid type")
            value = float(raw)
            if not math.isfinite(value) or value <= 0:
                raise ValueError("Invalid rate")
            result.append({"date": day.isoformat(), "value": value})
        except (KeyError, TypeError, ValueError, OverflowError) as exc:
            raise MarketDataError("Invalid Valet observation") from exc
    if not result:
        raise MarketDataError("No usable observations")
    return sorted(result, key=lambda row: row["date"]), missing


class PublicFxClient:
    """Three bounded series, one-year history, per-process cache and failure cooldown."""
    def __init__(self) -> None:
        self._cache: dict = {}
        self._failed_until: dict[str, float] = {}
        self._lock = Lock()

    def history(self, series: FxSeries, days: FxDays) -> dict:
        if series not in SERIES or days not in ("30", "90", "365"):
            raise ValueError("Unsupported series or range")
        today = datetime.now(ZoneInfo("America/Toronto")).date()
        with self._lock:
            now = time.monotonic()
            cached = self._cache.get(series)
            if cached and cached[0] > now and cached[1] == today:
                _, _, observations, missing, fetched_at = cached
                cache_hit = True
            else:
                if self._failed_until.get(series, 0) > now:
                    raise MarketDataError("Valet temporarily unavailable")
                try:
                    start = today - timedelta(days=364)
                    response = httpx.get(
                        f"https://www.bankofcanada.ca/valet/observations/{series}/json",
                        params={"start_date": start.isoformat(), "end_date": today.isoformat()},
                        timeout=8.0, follow_redirects=False,
                    )
                    response.raise_for_status()
                    if len(response.content) > 512_000:
                        raise MarketDataError("Valet response too large")
                    observations, missing = normalize_fx(response.json(), series, start, today)
                except (httpx.HTTPError, ValueError, MarketDataError) as exc:
                    self._failed_until[series] = time.monotonic() + 60
                    logger.warning("public_fx_fetch_failed series=%s", series)
                    raise MarketDataError("Valet temporarily unavailable") from exc
                fetched_at = datetime.now(timezone.utc).isoformat()
                self._cache[series] = (time.monotonic() + 900, today, observations, missing, fetched_at)
                self._failed_until.pop(series, None)
                cache_hit = False
                logger.info("public_fx_fetch_ok series=%s rows=%s missing=%s", series, len(observations), missing)
        cutoff = (today - timedelta(days=int(days) - 1)).isoformat()
        selected = [row.copy() for row in observations if row["date"] >= cutoff]
        if not selected:
            raise MarketDataError("No observations in requested range")
        latest = selected[-1]["date"]
        age = (today - date.fromisoformat(latest)).days
        return {
            "series": series, "baseCurrency": SERIES[series], "quoteCurrency": "CAD",
            "source": "Bank of Canada", "sourceUrl": SOURCE_URL, "frequency": "daily",
            "dataMode": "published", "asOf": latest, "fetchedAt": fetched_at,
            "ageDays": age, "freshness": "older_than_4_days" if age > 4 else "recent",
            "cacheHit": cache_hit, "missingInFullFetch": missing, "observations": selected,
        }
