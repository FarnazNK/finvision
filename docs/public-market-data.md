# Free public market data

FinVision separates published official data, simulated portfolio prices, third-party
embedded charts and user-supplied CSV data. None is silently substituted for another.

- Bank of Canada Valet: FX (CAD per USD/EUR/GBP). Daily published data, not live
  executable quotes. [Source](https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/).
- Statistics Canada table 10-10-0139-01: Government of Canada benchmark bond yields,
  vectors V39051/V39053/V39055 (2/5/10 years, percentage points), via the keyless WDS API.
  Open Government Licence; published about two business days after the observation date.
  Weekend rows are null in the source and are not counted as missing.
  [Source](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1010013901).
- U.S. Treasury daily par yield curve: UST2Y/UST5Y/UST10Y (percentage points), keyless
  yearly CSV; US government data is public domain.
  [Source](https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve).
- SEC EDGAR: annual US-GAAP Assets in USD from 10-K filings, AAPL/MSFT/NVDA only.
  The latest filing for a period is selected; restatements may revise prior periods,
  so this is not a point-in-time backtest dataset. Filing dates and accessions are retained.
  [API](https://www.sec.gov/search-filings/edgar-application-programming-interfaces).
- TradingView: opt-in provider-hosted stock/ETF chart. Branding retained; market
  delays and access depend on exchange. No extraction into analytics.
- CSV: local browser-only date,close file (unquoted, ISO date, positive closing
  price, maximum 5,000 unique dates and 512 KiB). User must have permission to use
  the data; no upload to the backend or external provider.

## Archive and schedule

A dedicated archive table stores one bounded JSON snapshot per fixed series plus
the latest ingestion attempt. Atomic upserts deduplicate series and preserve the
last good snapshot on failure. An older concurrent attempt cannot overwrite a newer
one. Daily ranges are limited to one year; SEC retains at most five annual periods.
This is snapshot storage, not an unbounded tick warehouse or historical run ledger.

Use the existing free Neon database or a separate free database within quota.
Configure the same FINVISION_MARKET_DATABASE_URL in the API environment and the
GitHub Actions repository secret, preferably with a restricted market-data-only
database role. Do not put database credentials in the repository. For SEC requests,
set FINVISION_SEC_USER_AGENT in the API environment and as a GitHub Actions
repository variable, using an organization/project name and a real contact email.
No paid API key is required. Without a contact, SEC ingestion is skipped and
on-demand SEC requests return unavailable.

Run the Public market data ingestion workflow manually after review, or run
python -m app.market_ingest from ai-service with the archive URL configured.
The scheduled workflow runs on weekdays on the default branch after merge;
GitHub schedules can be delayed. The job fails clearly when the database URL is
missing or a provider fails. It initializes only the public_market_snapshots table.
If the API archive isn't configured or available, bounded on-demand provider
requests still work. When the provider fails, archived data is labeled as fallback;
no artificial observations are returned. Freshness uses observation age (four
calendar days for daily and 550 for annual), not an exchange calendar guarantee.

Data health reports archive configuration, last recorded attempt/status,
observation dates and counts. A missing row means not recorded, not healthy.
The API caches provider data per process for 15 minutes; distributed rate limiting
and an append-only ingestion history are not implemented. The archive is not
connected to the portfolio risk engine yet. Verify against synthetic fixtures,
then perform live checks after approved configuration and deployment.

## Daily closing prices (Tiingo)

**Deployment gate:** Tiingo's [terms](https://www.tiingo.com/tos/) and [API licensing documentation](https://www.tiingo.com/documentation/general) restrict public redistribution; Starter/trial plans also restrict persistent storage. Do not configure the free key for this public archive or serve archived data to third parties without written permission covering storage, redistribution and downstream use. The following describes implemented behavior, not permission or verified live operation.

The sample portfolio can be valued at provider end-of-day prices when the archive holds authorized Tiingo snapshots. The scheduled ingestion job fetches about two years of daily
`close` and `adjClose` for VTI, VXUS, BND, AAPL, MSFT, GLD, NVDA, TSLA, GOOGL,
BRK.B, SPY and AMZN when the `TIINGO_API_KEY` repository secret is set (a free
Tiingo account key). The key is sent as an `Authorization` header, never in the URL.

GET /api/markets/closing-prices serves the revalidated archive. When the API's own
environment has `TIINGO_API_KEY` and an archive database, it also reads through:
a symbol is eligible for refresh after 12 hours since the last recorded attempt. Concurrent requests or archive failures can defeat this intended throttle; distributed single-flight is not implemented. The key never reaches the browser or responses. Symbols with invalid or missing data are omitted; with no
data it returns HTTP 503. The dashboard switches to these prices only when every
invested holding is covered, so provider and simulated prices are never mixed;
otherwise it stays on simulated prices and says so. Portfolio Lab backtests use
`adjClose` (split and dividend adjusted) when every selected asset is covered.
A personal or commercial internal-use plan alone does not authorize public redistribution. Confirm approved attribution and rights before enabling the feature.

## Read-through archive and native historical equities

The API now lazily initializes only the existing public snapshot table and records
successful recent daily fetches in the configured archive, including the existing
DATABASE_URL fallback. The scheduler may still use a dedicated restricted database
role and explicit URL. Same-day recent archived responses avoid repeated provider
calls; a prior-day snapshot triggers a refresh. Failed requests preserve the
last good data and are labeled as fallback. A regressing observation is rejected.
Archive write failures do not prevent a verified provider response.

GET /api/markets/pipeline-status reports configuration and source capabilities,
not a claim of live provider connectivity. No secrets are returned.

GET /api/markets/equity-history?symbol=AAPL&days=90 returns bounded dated OHLCV,
previous observed close/change, observation range, freshness and provenance.
Supported catalog: AAPL, MSFT, NVDA, TSLA, GOOGL, BRK.B, SPY, VTI, BND, VXUS, GLD,
AMZN. Days: 30, 90, 365. No imported data means HTTP 503, not zeros or simulation.
P/E and market cap remain null. This is historical single-venue IEX research
data, NOT live or consolidated US-market data; daily change is relative to the
previous observed session, not necessarily the previous exchange session.
Unadjusted prices can jump on splits; do not treat as total-return data.
Missing sessions are never filled, and the reported range is the observed range.

The source is IEX Exchange HIST under its [terms](https://www.iex.io/legal/hist-data-terms).
Data provided for free by IEX. By accessing or using IEX Historical Data, you
agree to the [IEX Historical Data Terms of Use](https://www.iex.io/legal/hist-data-terms).
IEX currently reports its direct historical PCAP download unavailable; there is
no confirmed automated equity provider for this deployment. A trusted operator
may supply a vetted, authorized CSV of unadjusted regular-session daily bars
derived from IEX HIST, after processing trade breaks and corrections upstream.
The loader validates fields, OHLC relationships, dates, volume, symbol, span
and SHA-256. The source assertion comes from the operator, not cryptographic
verification by IEX. Use a full replacement snapshot, at most 366 calendar days
and 512 KB, with a single writer; identical file imports are idempotent.

From ai-service, with an explicitly configured archive URL:
    python -m app.equity_history AAPL ./iex-aapl.csv --accept-iex-terms

CSV header: date,open,high,low,close,volume. No test fixture is published as
market data. No credentials, production import, or frontend changes are included
in this implementation. The public endpoint does not call Finnhub or scrape
TradingView. Automated equity ingestion remains blocked until an authorized
source is available; do not claim production equity availability until a real
import and a public endpoint smoke test succeed.
