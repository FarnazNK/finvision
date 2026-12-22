# Limitations and roadmap

[Back to FinVision](../README.md)

## Honest limitations

This is a portfolio project, not production investment software, and it doesn't give investment advice.

- **Demo data:** the public dashboard uses seeded holdings and **simulated prices, not market data**. They come from a correlated price model ([`priceModel.ts`](../src/services/priceModel.ts)): a year of daily history from geometric Brownian motion with realistic volatility per asset and correlations via Cholesky decomposition, plus bounded intraday ticks, so the charts, today's change and the landing page all agree. It's simplified: normal returns (no fat tails or volatility clustering), constant parameters, and holdings held constant over the history. Statistical tests check the realized volatilities and correlations against their targets. Real quotes depend on a Finnhub key.
- **Billing:** implemented and tested, but off on the live demo until Stripe test keys are configured. It is test mode only; no real payments are taken.
- **AI context:** for visitors, insights use the demo portfolio snapshot sent by the browser. For signed-in users the server reads their saved holdings; if verified quotes are unavailable (for example, no Finnhub key), the answer uses purchase cost and says so.
- **Retrieval:** research documents are stored in memory, without embeddings, persistence or per-user isolation.
- **MCP:** the server runs locally over stdio and doesn't read saved accounts. A hosted version would need OAuth and per-user scoping.
- **Privacy mode:** question text still reaches the provider after masking numeric values and redacting recognized identifiers; arbitrary sensitive free text may still reach it. In masked mode the model can only compare values through ranks and size words, so answers are less nuanced than with full data. The MCP server is unchanged: it runs locally and the calling agent's own model sees the portfolio it was given.
- **Guardrails:** the advice, off-topic and injection screens are pattern-based. They catch the common phrasings in the eval set, not every possible rewording; the number check is the stronger guarantee.
- **Dependencies:** React Router is on v7; `npm audit --omit=dev` reports no known vulnerabilities in production dependencies.

- **Quant module:** expected returns are historical means, which are noisy estimates, so maximum-Sharpe weights are sensitive to them; the walk-forward backtest shows how they behave out of sample. Gaussian VaR assumes normal returns. The covariance is estimated from the history sent with each request. The routes are API-only for now: the dashboard and the AI assistant do not use them yet, and the assistant's existing tools still add holding values without currency conversion (the valuation route is the currency-aware path).

**Next up:** the risk metrics as masked AI tools, ledger-based TWR/XIRR from saved transactions, a live-model eval baseline in this README, server-side portfolio snapshots for AI, pgvector-based retrieval, and evals that run coding agents against the MCP tools.

<details>
<summary><strong>Optional extras: GraphQL, AWS AgentCore, Kubernetes, Prometheus/Grafana</strong></summary>

None of these need a paid account. All run locally.

- **GraphQL (read-only):** `POST /api/graphql` with a JWT returns only the user's own holdings. Mutations, introspection, fragments and oversized requests are rejected. Tests: `pytest ai-service/tests/test_graphql.py`.
- **AWS AgentCore demo:** a disabled-by-default, read-only portfolio assistant behind a mockable runtime. It only shares asset names and symbols with the model, never balances. Run `python aws_agentcore/demo_offline.py`. Details in [`aws_agentcore/PORTFOLIO.md`](../aws_agentcore/PORTFOLIO.md). Not deployed to AWS.
- **Kubernetes:** manifests for a local kind cluster with resource limits and secret references, validated in CI. See [`k8s/README.md`](../k8s/README.md).
- **Prometheus + Grafana:** local-only monitoring of the API's HTTP metrics. See [`k8s/MONITORING.md`](../k8s/MONITORING.md).

</details>
