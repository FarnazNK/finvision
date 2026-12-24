# Local market data and q analytics

New to q? Start with the [currency drop exercise](kdb-fx-exercise.md).

This isolated research module does not change the public dashboard, the financial risk engine or the deployed API. Python runs with the standard library, without credentials or paid services. KDB-X Community Edition is an optional proprietary runtime with a free license subject to KX terms (including memory limits). Obtain and install it locally using the [official installation guide](https://code.kx.com/kdb-x/get_started/kdb-x-install.html) and [license restrictions](https://code.kx.com/licensing/usage-restrictions.html). Do not commit or redistribute licenses or proprietary binaries.

```bash
python -m unittest market_lab.test_market_lab -v
python -m market_lab
```

For q, create a separate virtual environment, install market_lab/requirements-kx.txt and complete the official Community Edition license setup. Then run:

```bash
python -m market_lab --engine kx
```

The fixed q query computes one-minute OHLCV, VWAP and trade counts in-process and checks its results against an independent Python implementation. No q IPC server or remote query endpoint is opened. The q runtime has not been executed in CI; the license must be installed locally. This is not a persistent historical database or streaming ingestion service yet.

## Actual equities data

Create a free Alpaca Basic account (paper trading is sufficient), obtain API credentials and set APCA_API_KEY_ID and APCA_API_SECRET_KEY in your local environment using a secret manager or shell session. Never paste credentials into source, browser bundles, GitHub issues or chat. Do not subscribe to a paid plan. The adapter calls only the HTTPS market-data trades endpoint with feed=iex, never order or account endpoints. It bounds requests to one page (up to 10,000 records), a historical interval of at most 24 hours and a 10-second network timeout; it disables redirects and proxies. It reports pagination rather than representing a partial response as a complete market history.

```bash
python -m market_lab --source alpaca --symbol SPY --start 2026-12-10T14:30:00+00:00 --end 2026-12-10T14:35:00+00:00 --limit 1000
```

Add --engine kx to run the same records through q. The Python-only path needs no KX license. Live provider access requires credentials and was not verified by this implementation. IEX covers one exchange, not consolidated US market activity. Check [Alpaca data plan and terms](https://docs.alpaca.markets/us/docs/about-market-data-api) before storing or redistributing data. Do not publish provider data in the public demo without permission; it remains synthetic. Partial-page bars are not complete exchange bars. No continuous polling, trading, or automatic subscription is implemented. Dependency bounds are not hash locks; audit the optional environment before use.
