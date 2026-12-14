# Dashboard and market workspace

Current presentation and data boundaries. See the [project README](../README.md) for validation evidence, including the known mobile browser regression.

## Mobile dashboard
On phones, the portfolio snapshot uses two columns, the performance chart comes before secondary research shortcuts, and a hamburger button in the header opens a left-side navigation drawer with all eight destinations. No bottom navigation is rendered. The compact header remains accessible while scrolling; the drawer closes on navigation, Escape, or backdrop click. Desktop navigation and the public landing page are unchanged.

## Market Explorer presentation
The native research view shows a compact saved watchlist, closing-price chart with trading-period ranges and indexed comparison, a market snapshot and CSV export from the existing deterministic synthetic seed. Missing volume, P/E and market cap remain unavailable. Published datasets, optional provider charts and local licensed CSV prices remain separate. The sample workspace is separate from the published FX workspace.

## Watchlist quote availability

The public Watchlist uses opt-in TradingView-hosted quote widgets for a fixed catalog of instruments, independent of the demo simulator and FINNHUB_API_KEY. The provider displays latest prices and daily changes where licensed and available; quotes can be delayed. Links are provided for other symbols. No raw provider prices are extracted or simulated, and no more than the first 20 watchlist rows load widgets. The existing Finnhub backend adapter remains optional and is not a public-demo dependency.

The Market Explorer's opt-in TradingView displays include a selected-instrument quote/summary, price chart, multi-instrument market snapshot and company fundamentals for a fixed catalog including the default watchlist. These are provider-hosted displays, not a native historical price or fundamentals feed. Availability, delays and applicable terms remain provider-dependent. Finnhub remains an optional backend integration; the public demo does not depend on it. Its personal-use free plan does not itself authorize public redistribution.

Bank of Canada daily FX may also be fetched directly by the browser when the API is unavailable or stale. This key-free fallback validates observations and labels provenance; it does not generate synthetic substitutes.

## Market data pipeline

The public market API uses a read-through archive for recent official data and provides `/api/markets/pipeline-status` plus `/api/markets/equity-history` for explicitly imported, licensed IEX historical daily OHLCV. The equity endpoint returns unavailable until a verified operator import exists; it is not a real-time feed. See [pipeline and ingestion instructions](public-market-data.md). No new paid data feed is enabled.

## Published FX research

Market Explorer opens on the genuine published Bank of Canada FX workspace. Three currency pairs share the existing validated dataset API, with observation dates, range controls, date-aligned indexed comparisons and CSV export. Stock and ETF sample research is a separate explicit mode. No equity prices or intraday data are inferred from currency rates.
