# Free public market data

FinVision separates published official data, simulated portfolio prices, third-party
embedded charts and user-supplied CSV data. None is silently substituted for another.

- Bank of Canada Valet: FX (CAD per USD/EUR/GBP), benchmark government bond yields
  V39051/V39053/V39055 (2/5/10 years, percentage points). Daily published data,
  not live executable quotes. [Source](https://www.bankofcanada.ca/rates/interest-rates/canadian-bonds/).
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
