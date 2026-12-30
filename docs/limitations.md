# Limitations and roadmap

[Back to FinVision](../README.md)

## Honest limitations

This is a portfolio project, not production investment software, and it doesn't give investment advice.

- **Demo data:** Quant Lab uses sample holdings and **simulated prices, not market data**. They come from a correlated price model ([`priceModel.ts`](../src/services/priceModel.ts)): a year of daily history from geometric Brownian motion with realistic volatility per asset and correlations via Cholesky decomposition, ending at fixed seed prices. It's simplified: normal returns (no fat tails or volatility clustering), constant parameters, and holdings held constant over the history. Statistical tests check the realized volatilities and correlations against their targets. The Calculator and Currency risk pages use real daily Bank of Canada rates.
- **Calculator agent:** it works on one made-up company. Your own bills are checked by fixed rules on your device. Its live answers have no score yet, and the checks do not prove that a sentence means the right thing. See [what is not proven](financial-agent-reliability.md#what-is-not-proven).
- **Questions to the agent are not masked:** they reach the AI provider as typed, so leave out private details.
- **Retrieval:** the agent searches six example papers by keyword, without embeddings.
- **MCP:** the server runs locally over stdio.
- **Privacy mode (portfolio and currency questions):** question text still reaches the provider after masking numeric values and redacting recognized identifiers; arbitrary sensitive free text may still reach it. In masked mode the model can only compare values through ranks and size words, so answers are less nuanced than with full data. The MCP server is unchanged: it runs locally and the calling agent's own model sees the portfolio it was given.
- **Guardrails:** the advice, off-topic and injection screens are pattern-based. They catch the common phrasings in the eval set, not every possible rewording; the number check is the stronger guarantee.
- **Dependencies:** React Router is on v7; `npm audit --omit=dev` reported no known vulnerabilities in production dependencies on December 30, 2026.
- **Quant module:** expected returns are historical means, which are noisy estimates, so maximum-Sharpe weights are sensitive to them; the walk-forward backtest shows how they behave out of sample. Gaussian VaR assumes normal returns. The covariance is estimated from the history sent with each request. Quant Lab uses the risk, optimization and backtest routes with simulated prices. The AI assistant does not use them, and its tools still add holding values without currency conversion (the valuation route is the currency-aware path).

**Next up:** see the [README](../README.md#next).
