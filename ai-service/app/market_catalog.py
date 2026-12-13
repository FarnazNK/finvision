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
US_YIELDS = {"UST2Y": "US 2-year Treasury yield", "UST5Y": "US 5-year Treasury yield",
             "UST10Y": "US 10-year Treasury yield"}
TREASURY_COLUMNS = {"UST2Y": "2 Yr", "UST5Y": "5 Yr", "UST10Y": "10 Yr"}
COMPANIES = {"AAPL": "0000320193", "MSFT": "0000789019", "NVDA": "0001045810"}
CATALOG = {**FX, **YIELDS, **US_YIELDS, **{"SEC_" + key: key + " annual total assets" for key in COMPANIES}}
# Canada yields: Statistics Canada table 10-10-0139-01 (Open Government Licence); V-ids are its vector ids.
STATCAN_YIELD_URL = "https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1010013901"
STATCAN_WDS = "https://www150.statcan.gc.ca/t1/wds/rest/getDataFromVectorByReferencePeriodRange"
# US Treasury par yield curve rates; US government works are public domain.
TREASURY_URL = "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve"
TREASURY_CSV = "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/{year}/all"
SEC_URL = "https://www.sec.gov/search-filings/edgar-application-programming-interfaces"


def series_source(series: str) -> str:
    if series in FX:
        return "Bank of Canada"
    if series in YIELDS:
        return "Statistics Canada"
    return "U.S. Treasury" if series in US_YIELDS else "SEC EDGAR"


def today() -> date:
    return datetime.now(ZoneInfo("America/Toronto")).date()


def bounded_bytes(url: str, *, params=None, headers=None, max_bytes=2_000_000) -> bytes:
    try:
        with httpx.stream("GET", url, params=params, headers=headers, timeout=8.0,
                          follow_redirects=False) as response:
            response.raise_for_status()
            body = bytearray()
            for chunk in response.iter_bytes():
                body.extend(chunk)
                if len(body) > max_bytes:
                    raise MarketDataError("Provider response too large")
        return bytes(body)
    except httpx.HTTPError as exc:
        raise MarketDataError("Provider request failed") from exc


def bounded_json(url: str, *, params=None, headers=None, max_bytes=2_000_000) -> object:
    import json
    try:
        return json.loads(bounded_bytes(url, params=params, headers=headers, max_bytes=max_bytes))
    except ValueError as exc:
        raise MarketDataError("Provider request failed") from exc


def _yield_value(raw) -> float:
    if isinstance(raw, bool):
        raise ValueError("Invalid value")
    value = float(raw)
    if not math.isfinite(value):
        raise ValueError("Nonfinite value")
    return value


def _finish_yields(result: list[dict]) -> list[dict]:
    if not result:
        raise MarketDataError("No yield observations")
    return sorted(result, key=lambda row: row["date"])


def normalize_yields(payload: object, series: str, start: date, end: date) -> tuple[list[dict], int]:
    """Statistics Canada WDS vector data. Yields are percentage points; zero and negative are legitimate.

    The daily table carries null weekend rows; only weekday nulls count as missing."""
    try:
        (entry,) = payload
        obj = entry["object"]
        if entry["status"] != "SUCCESS" or obj["vectorId"] != int(series[1:]):
            raise ValueError("Unexpected vector")
        rows = obj["vectorDataPoint"]
        if not isinstance(rows, list) or len(rows) > 400:
            raise ValueError("Too many observations")
    except (KeyError, TypeError, ValueError) as exc:
        raise MarketDataError("Invalid yield observations") from exc
    seen = set()
    result = []
    missing = 0
    for row in rows:
        try:
            day = date.fromisoformat(row["refPer"])
            if row["refPer"] != day.isoformat() or day in seen or not start <= day <= end:
                raise ValueError("Invalid date")
            seen.add(day)
            raw = row["value"]
            if raw is None or raw == "":
                missing += day.weekday() < 5
                continue
            result.append({"date": day.isoformat(), "value": _yield_value(raw)})
        except (KeyError, TypeError, ValueError, OverflowError) as exc:
            raise MarketDataError("Invalid yield row") from exc
    return _finish_yields(result), missing


def normalize_treasury(texts: list[str], series: str, start: date, end: date) -> tuple[list[dict], int]:
    """US Treasury daily par yield curve CSV (one file per calendar year)."""
    import csv
    column = TREASURY_COLUMNS[series]
    seen = set()
    result = []
    missing = 0
    for text in texts:
        reader = csv.DictReader(text.splitlines())
        if "Date" not in (reader.fieldnames or []) or column not in reader.fieldnames:
            raise MarketDataError("Unexpected Treasury columns")
        for row in reader:
            try:
                day = datetime.strptime(row["Date"], "%m/%d/%Y").date()
                if day in seen:
                    raise ValueError("Duplicate date")
                seen.add(day)
                if not start <= day <= end:
                    continue
                raw = (row[column] or "").strip()
                if raw == "":
                    missing += 1
                    continue
                result.append({"date": day.isoformat(), "value": _yield_value(raw)})
            except (KeyError, TypeError, ValueError, OverflowError) as exc:
                raise MarketDataError("Invalid Treasury row") from exc
    if len(result) > 366:
        raise MarketDataError("Too many yield observations")
    return _finish_yields(result), missing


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
            raw = bounded_json(STATCAN_WDS, params={"vectorIds": series[1:], "startRefPeriod": start.isoformat(),
                                                   "endReferencePeriod": day.isoformat()})
            rows, missing = normalize_yields(raw, series, start, day)
            source, url, unit, frequency = "Statistics Canada", STATCAN_YIELD_URL, "%", "daily"
        elif series in US_YIELDS:
            start = day - timedelta(days=364)
            texts = []
            for year in range(start.year, day.year + 1):
                body = bounded_bytes(TREASURY_CSV.format(year=year), params={
                    "type": "daily_treasury_yield_curve", "field_tdr_date_value": year, "_format": "csv"})
                try:
                    texts.append(body.decode("utf-8-sig"))
                except UnicodeDecodeError as exc:
                    raise MarketDataError("Invalid Treasury response") from exc
            rows, missing = normalize_treasury(texts, series, start, day)
            source, url, unit, frequency = "U.S. Treasury", TREASURY_URL, "%", "daily"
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
    # Statistics Canada normally publishes two business days after observation.
    # A weekend or holiday can extend the ordinary calendar-day delay.
    max_age = 550 if data["frequency"] == "annual" else (6 if data.get("source") == "Statistics Canada" else 4)
    return {**data, "observations": rows, "asOf": rows[-1]["date"], "ageDays": age,
            "freshness": "older_than_expected" if age > max_age else "recent",
            "origin": origin, "lastAttempt": last_attempt, "lastStatus": status}
