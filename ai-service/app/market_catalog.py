"""Public series catalog and bounded, validated provider adapters."""
from __future__ import annotations

import logging
import math
import os
import re
from datetime import date, datetime, timedelta, timezone
from threading import Lock
from zoneinfo import ZoneInfo

import httpx

from .market_data import MarketDataError
from .public_market_data import PublicFxClient

logger = logging.getLogger("finvision.market_catalog")
FX = {"FXUSDCAD": "USD/CAD", "FXEURCAD": "EUR/CAD", "FXGBPCAD": "GBP/CAD"}
YIELDS = {"V39051": "Canada 2-year bond yield", "V39053": "Canada 5-year bond yield",
          "V39055": "Canada 10-year bond yield"}
# Stable FinVision ids mapped to current Valet series; the legacy V-number series now return 404.
YIELD_SOURCE_SERIES = {"V39051": "BD.CDN.2YR.DQ.YLD", "V39053": "BD.CDN.5YR.DQ.YLD",
                       "V39055": "BD.CDN.10YR.DQ.YLD"}
COMPANIES = {"AAPL": "0000320193", "MSFT": "0000789019", "NVDA": "0001045810"}
CATALOG = {**FX, **YIELDS, **{"SEC_" + key: key + " annual total assets" for key in COMPANIES}}
BOC_YIELD_URL = "https://www.bankofcanada.ca/rates/interest-rates/canadian-bonds/"
SEC_URL = "https://www.sec.gov/search-filings/edgar-application-programming-interfaces"


def today() -> date:
    return datetime.now(ZoneInfo("America/Toronto")).date()


def bounded_json(url: str, *, params=None, headers=None, max_bytes=2_000_000) -> object:
    try:
        with httpx.stream("GET", url, params=params, headers=headers, timeout=8.0,
                          follow_redirects=False) as response:
            response.raise_for_status()
            body = bytearray()
            for chunk in response.iter_bytes():
                body.extend(chunk)
                if len(body) > max_bytes:
                    raise MarketDataError("Provider response too large")
        import json
        return json.loads(body)
    except (httpx.HTTPError, ValueError) as exc:
        raise MarketDataError("Provider request failed") from exc


def normalize_yields(payload: object, series: str, start: date, end: date) -> tuple[list[dict], int]:
    """Yield values are percentage points; zero and negative values are legitimate."""
    if not isinstance(payload, dict) or not isinstance(payload.get("observations"), list):
        raise MarketDataError("Invalid yield observations")
    rows = payload["observations"]
    if len(rows) > 366:
        raise MarketDataError("Too many yield observations")
    seen = set()
    result = []
    missing = 0
    for row in rows:
        try:
            day = date.fromisoformat(row["d"])
            if row["d"] != day.isoformat() or day in seen or not start <= day <= end:
                raise ValueError("Invalid date")
            seen.add(day)
            raw = row[series]["v"]
            if raw is None or raw == "":
                missing += 1
                continue
            if isinstance(raw, bool):
                raise ValueError("Invalid value")
            value = float(raw)
            if not math.isfinite(value):
                raise ValueError("Nonfinite value")
            result.append({"date": day.isoformat(), "value": value})
        except (KeyError, TypeError, ValueError, OverflowError) as exc:
            raise MarketDataError("Invalid yield row") from exc
    if not result:
        raise MarketDataError("No yield observations")
    return sorted(result, key=lambda row: row["date"]), missing


def normalize_assets(payload: object, symbol: str, current_day: date) -> list[dict]:
    """Use annual 10-K balance-sheet facts only, preserving filing date and accession."""
    if not isinstance(payload, dict) or str(payload.get("cik", "")).zfill(10) != COMPANIES[symbol]:
        raise MarketDataError("Unexpected SEC company")
    try:
        if payload["tag"] != "Assets":
            raise ValueError("Unexpected concept")
        rows = payload["units"]["USD"]
        if not isinstance(rows, list):
            raise ValueError("Unexpected facts")
    except (KeyError, TypeError, ValueError) as exc:
        raise MarketDataError("Invalid SEC payload") from exc
    chosen = {}
    for row in rows:
        if not isinstance(row, dict) or row.get("form") != "10-K" or row.get("fp") != "FY":
            continue
        try:
            end = date.fromisoformat(row["end"])
            filed = date.fromisoformat(row["filed"])
            value = row["val"]
            accession = row["accn"]
            if not end <= filed <= current_day or not isinstance(value, (float, int)) or isinstance(value, bool) or not math.isfinite(value) or value <= 0:
                raise ValueError("Invalid asset fact")
            if not isinstance(accession, str) or not re.fullmatch(r"\d{10}-\d{2}-\d{6}", accession):
                raise ValueError("Invalid accession")
            fact = {"date": end.isoformat(), "value": value, "filed": filed.isoformat(), "accession": accession}
            previous = chosen.get(end)
            if previous is None or (fact["filed"], fact["accession"]) > (previous["filed"], previous["accession"]):
                chosen[end] = fact
        except (KeyError, TypeError, ValueError, OverflowError) as exc:
            raise MarketDataError("Invalid SEC fact") from exc
    result = [chosen[key] for key in sorted(chosen)[-5:]]
    if not result:
        raise MarketDataError("No annual assets")
    return result


class CatalogProvider:
    def __init__(self):
        self.fx = PublicFxClient()
        self._lock = Lock()
        self._cache = {}
        self._failed_until = {}

    def fetch(self, series: str) -> dict:
        import time
        if series not in CATALOG:
            raise ValueError("Unknown series")
        with self._lock:
            now = time.monotonic()
            cached = self._cache.get(series)
            if cached and now < cached[0]:
                return cached[1]
            if now < self._failed_until.get(series, 0):
                raise MarketDataError("Provider cooldown")
            try:
                data = self._fetch(series)
            except MarketDataError:
                self._failed_until[series] = time.monotonic() + 60
                logger.warning("market_catalog_failure series=%s", series)
                raise
            self._cache[series] = (time.monotonic() + 900, data)
            self._failed_until.pop(series, None)
            logger.info("market_catalog_success series=%s rows=%s", series, len(data["observations"]))
            return data

    def _fetch(self, series: str) -> dict:
        day = today()
        if series in FX:
            fx = self.fx.history(series, "365")
            return {"series": series, "label": CATALOG[series], "source": fx["source"],
                    "sourceUrl": fx["sourceUrl"], "unit": "CAD per " + fx["baseCurrency"],
                    "frequency": "daily", "fetchedAt": fx["fetchedAt"],
                    "missing": fx["missingInFullFetch"], "observations": fx["observations"]}
        if series in YIELDS:
            start = day - timedelta(days=364)
            source_series = YIELD_SOURCE_SERIES[series]
            raw = bounded_json("https://www.bankofcanada.ca/valet/observations/" + source_series + "/json",
                               params={"start_date": start.isoformat(), "end_date": day.isoformat()})
            rows, missing = normalize_yields(raw, source_series, start, day)
            source, url, unit, frequency = "Bank of Canada", BOC_YIELD_URL, "%", "daily"
        else:
            symbol = series[4:]
            contact = os.getenv("FINVISION_SEC_USER_AGENT", "").strip()
            if not contact or "@" not in contact:
                raise MarketDataError("SEC contact not configured")
            raw = bounded_json("https://data.sec.gov/api/xbrl/companyconcept/CIK" + COMPANIES[symbol] + "/us-gaap/Assets.json",
                               headers={"User-Agent": contact, "Accept": "application/json"})
            rows = normalize_assets(raw, symbol, day)
            missing = 0
            source, url, unit, frequency = "SEC EDGAR", SEC_URL, "USD", "annual"
        return {"series": series, "label": CATALOG[series], "source": source, "sourceUrl": url,
                "unit": unit, "frequency": frequency, "fetchedAt": datetime.now(timezone.utc).isoformat(),
                "missing": missing, "observations": rows}


def presentation(data: dict, days: int, *, origin: str, last_attempt=None, status=None) -> dict:
    cutoff = (today() - timedelta(days=days - 1)).isoformat()
    rows = [r for r in data["observations"] if data["frequency"] == "annual" or r["date"] >= cutoff]
    if not rows:
        raise MarketDataError("No observations in range")
    age = (today() - date.fromisoformat(rows[-1]["date"])).days
    return {**data, "observations": rows, "asOf": rows[-1]["date"], "ageDays": age,
            "freshness": "older_than_expected" if age > (4 if data["frequency"] == "daily" else 550) else "recent",
            "origin": origin, "lastAttempt": last_attempt, "lastStatus": status}
