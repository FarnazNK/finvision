# Limitations and roadmap

[Back to FinVision](../README.md)

## Honest limitations

This is a portfolio project, not production investment software, and it doesn't give investment advice.

- **Demo data:** the public dashboard uses seeded holdings and **simulated prices, not market data**. They come from a correlated price model ([`priceModel.ts`](../src/services/priceModel.ts)): a year of daily history from geometric Brownian motion with realistic volatility per asset and correlations via Cholesky decomposition, plus bounded intraday ticks, so the charts, today's change and the landing page all agree. It's simplified: normal returns (no fat tails or volatility clustering), constant parameters, and holdings held constant over the history. Statistical tests check the realized volatilities and correlations against their targets. Real quotes depend on a Finnhub key.
- **AI context:** for visitors, insights use the demo portfolio snapshot sent by the browser.
- **Retrieval:** the agent searches six example papers by keyword, without embeddings.
- **MCP:** the server runs locally over stdio. A client session hides figures from the AI, but the AI still sees tickers, asset classes, ranks, gain or loss, and the client code. An AI tool that can read files on your computer could open the client's file directly, so keep that folder outside any project you open with it.
- **Privacy mode:** question text still reaches the provider after masking numeric values and redacting recognized identifiers; arbitrary sensitive free text may still reach it. In masked mode the model can only compare values through ranks and size words, so answers are less nuanced than with full data. The MCP server is unchanged: it runs locally and the calling agent's own model sees the portfolio it was given.
- **Guardrails:** the advice, off-topic and injection screens are pattern-based. They catch the common phrasings in the eval set, not every possible rewording; the number check is the stronger guarantee.
- **Dependencies:** React Router is on v7; `npm audit --omit=dev` reports no known vulnerabilities in production dependencies.

- **Quant module:** expected returns are historical means, which are noisy estimates, so maximum-Sharpe weights are sensitive to them; the walk-forward backtest shows how they behave out of sample. Gaussian VaR assumes normal returns. The covariance is estimated from the history sent with each request. The routes are API-only for now: the dashboard and the AI assistant do not use them yet, and the assistant's existing tools still add holding values without currency conversion (the valuation route is the currency-aware path).

**Next up:** see the [README](../README.md#next).
