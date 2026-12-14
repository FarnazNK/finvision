"""Scheduled public-data ingestion. Requires an explicit archive database URL."""
from __future__ import annotations

import os
import time

from . import closing_prices
from .market_archive import MarketArchive, utc_now
from .market_catalog import CATALOG, CatalogProvider
from .market_data import MarketDataError


def ingest(archive: MarketArchive, provider: CatalogProvider, *, include_sec: bool) -> int:
    failures = 0
    for series in CATALOG:
        if series.startswith("SEC_") and not include_sec:
            continue
        attempted = utc_now()
        try:
            data = provider.fetch(series)
        except MarketDataError:
            archive.record(series, None, attempted)
            failures += 1
            print(f"{series}: failed (last good snapshot retained)")
        else:
            archive.record(series, data, attempted)
            print(f"{series}: {len(data['observations'])} validated observations")
        time.sleep(1)
    return failures


def ingest_closing_prices(archive: MarketArchive, api_key: str) -> int:
    failures = 0
    for symbol in closing_prices.SYMBOLS:
        key = closing_prices.series_key(symbol)
        attempted = utc_now()
        try:
            data = closing_prices.fetch(symbol, api_key)
        except MarketDataError:
            archive.record(key, None, attempted)
            failures += 1
            print(f"{key}: failed (last good snapshot retained)")
        else:
            archive.record(key, data, attempted)
            print(f"{key}: {len(data['observations'])} validated sessions")
        time.sleep(1)
    return failures


def main():
    url = os.getenv("FINVISION_MARKET_DATABASE_URL")
    if not url:
        raise SystemExit("FINVISION_MARKET_DATABASE_URL is required; no implicit production connection")
    archive = MarketArchive(url)
    archive.initialize()
    failures = ingest(archive, CatalogProvider(), include_sec=bool(os.getenv("FINVISION_SEC_USER_AGENT")))
    tiingo_key = os.getenv("TIINGO_API_KEY")
    if tiingo_key:
        failures += ingest_closing_prices(archive, tiingo_key)
    raise SystemExit(1 if failures else 0)


if __name__ == "__main__":
    main()
