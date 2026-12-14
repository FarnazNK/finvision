# Published market data and quantitative analytics

The backend consumes the same validated daily dataset service used by Market Explorer.
No UI, model, account, billing or deployment configuration changes are required.

| Endpoint | Purpose |
| --- | --- |
| GET /api/analytics/published-fx-risk?days=90 | Equal-weight USD/EUR/GBP rate basket in CAD: return, volatility, covariance, correlation, drawdown and historical VaR/CVaR using the existing risk engine |
| GET /api/analytics/published-yield-curve?days=90 | Aligned 2-, 5- and 10-year benchmark yields, 10y-2y and 10y-5y spreads in basis points, per-observation yield change dispersion |
| POST /api/analytics/cad-portfolio-risk | Historical CAD-denominated risk for submitted local-currency prices and same-date published FX |

GET ranges: 30, 90 or 365 calendar days. At least 20 common observations are
required, except the 30-day Canadian yield report requires 15 to accommodate
publication lag. FX uses a four-calendar-day freshness threshold; Statistics
Canada yields use six calendar days. All series must be fresh; archived fallback
is rejected. Intersection counts are reported.
Provenance includes source, retrieval date, observation date, archive/provider
origin and a SHA-256 fingerprint of the exact aligned observation mapping
(serialized as sorted compact JSON). No prices are simulated or imputed.

POST body: dates (20–366 increasing unique weekday ISO dates, no future dates),
assets (1–12 unique symbols, currency CAD/USD/EUR/GBP, one positive finite price
per date), optional nonnegative fractional weights, optional covariance_method
(sample, ewma, ledoit_wolf). Prices must be authorized user-supplied observations.
Foreign prices are converted using the existing FX valuation module, with exact
same-date rates from the bounded one-year catalog. Missing FX dates fail rather
than dropping user rows or filling with later quotes. CAD-only inputs need no
external provider. Inputs are not independently verified or persisted by this
feature. No model receives the inputs.

The FX basket describes indicative exchange-rate changes, not a funded currency
strategy (no carry, fees, spreads or transactions). Historical risk uses a
constant-weight model and the existing 252-observation annualization assumption;
irregular gaps can distort annualized metrics. Yields are not security prices:
yield-level ratios are never used as bond returns. The yield curve is a benchmark
yield comparison, not a fitted zero-coupon curve. These are retrospective analytics
on latest published data, not point-in-time backtesting or investment advice.

## Portfolio research

POST /api/analytics/cad-portfolio-research extends the dated risk body with an
optional benchmark (same DatedAsset structure, distinct symbol), lookback
(20–250 observations, default 60), rebalance_every (10–90, default 21),
cost_bps (0–100, default 10) and stress_periods (1–20, default 5).
Requires two or more investable assets and at least 20 price observations
from the first out-of-sample decision onward. Maximum 12 total series including
benchmark. All prices use identical dates; benchmark is converted to CAD too,
but never enters the optimized investment universe.

Returns full-sample risk and optional benchmark comparison (alpha, beta,
tracking error), long-only in-sample minimum variance/max Sharpe and 15-point
frontier, separate trailing-window walk-forward strategies with turnover and
transaction costs, and worst observed constant-weight historical window with
per-asset cumulative changes. No initial establishment cost; no dividends
unless present in supplied adjusted prices. Historical stress is not a forward
scenario forecast. No free equity-feed redistribution is claimed; callers supply
authorized dated prices. No UI or model changes. No new dependencies or paid providers.
