# FinVision — Applied AI & Quantitative Research Workbench

**Quantitative finance · Published market data · Governed financial AI · Measured system health**

[![CI](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml)
[![Security](https://github.com/FarnazNK/finvision/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/security.yml)
[![Deploy](https://github.com/FarnazNK/finvision/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/pages.yml)
[![MIT License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

FinVision is an open-source, full-stack research workbench for investment analytics, numerical risk modeling, constrained portfolio construction, statistical backtesting and grounded financial AI. It separates published market observations, hypothetical portfolios and authenticated saved holdings. Deterministic software calculates financial results; optional AI explains them using masked inputs and numerical verification.

**[Open the workbench](https://farnaznk.github.io/finvision/) · [Quant Lab](https://farnaznk.github.io/finvision/portfolio-lab) · [AI Research Analyst](https://farnaznk.github.io/finvision/research) · [System Health](https://farnaznk.github.io/finvision/system-health) · [API documentation](https://finvision-api.vercel.app/docs)**

FinVision is a research and human decision-support application, not a brokerage, trade execution system, live account ledger or investment adviser.

## Contents

- [The workbench](#the-workbench)
- [Quantitative finance](#quantitative-finance)
- [Market data and q analytics](#market-data-and-q-analytics)
- [Financial AI and governance](#financial-ai-and-governance)
- [Accounts and security](#accounts-and-security)
- [System health and observability](#system-health-and-observability)
- [Architecture and engineering](#architecture-and-engineering)
- [Validation and evidence](#validation-and-evidence)
- [Run locally](#run-locally)
- [Limitations](#limitations)
- [Documentation](#documentation)

## The workbench

The application opens directly into Market Explorer. The December 24, 2026 [workbench redesign](https://github.com/FarnazNK/finvision/pull/143) replaces the marketing landing page and simulated brokerage-style overview, holdings, transactions and watchlist pages with four research destinations. Existing links to those retired pages redirect to the workbench home.

| Workspace | Capabilities | Data boundary |
| --- | --- | --- |
| [Market Explorer](https://farnaznk.github.io/finvision/) (`/`, also `/markets`) | Stock/ETF research, FX history and comparison, government yields, SEC company facts, local CSV charts | Published observations, opt-in provider-hosted widgets or user-supplied data |
| [Quant Lab](https://farnaznk.github.io/finvision/portfolio-lab) | Check what the biggest drop in published USD, EUR and GBP rates would have cost on your own amount; edit hypothetical weights, save and duplicate models locally, configure and run walk-forward backtests, export research, explore fixed risk/review/performance examples | Bank of Canada daily rates for the currency check; seeded synthetic USD prices for the rest; not linked to a real account |
| [AI Research Analyst](https://farnaznk.github.io/finvision/research) | Cited portfolio and published-market answers, calculation sources, model identity and measured execution outcome | Synthetic sample or authenticated saved holdings; no invented current account prices |
| [System Health](https://farnaznk.github.io/finvision/system-health) | API activity, latency, sampled availability, public deployment evidence, database and market ingestion status | Measured or explicitly unavailable operational evidence |
| [Account](https://farnaznk.github.io/finvision/account) | Authenticated creation, editing and deletion of saved USD positions | Quantities and unit purchase cost; not a trade or transaction ledger |

The responsive React interface supports light/dark themes, keyboard navigation, a command palette, reduced-motion preferences and a mobile navigation drawer. The source of truth for navigation is [App.tsx](src/App.tsx).

### Workbench screenshots

Actual Chromium captures from the [December 24, 2026 browser CI run](https://github.com/FarnazNK/finvision/actions/runs/51643680777), using the redesigned application at commit [`d5f05d9`](https://github.com/FarnazNK/finvision/commit/d5f05d9ba41bacd6213321a8f57f324487160d72). External provider requests were blocked in these tests; the screenshots demonstrate the interface and responsive layout, not live market data or production provider availability.

**Market Explorer**

![Market Explorer — current workbench, desktop](docs/screenshots/workbench-market-explorer.png)

| Quant Lab | AI Research Analyst |
| --- | --- |
| ![Quant Lab](docs/screenshots/workbench-quant-lab.png) | ![AI Research Analyst](docs/screenshots/workbench-ai-research.png) |

**System Health**

![System Health — desktop](docs/screenshots/workbench-system-health.png)

<details>
<summary>Mobile workbench, navigation and published FX</summary>

| Mobile workbench | Navigation | Published FX |
| --- | --- | --- |
| ![Mobile workbench](docs/screenshots/workbench-mobile.png) | ![Mobile navigation](docs/screenshots/workbench-mobile-navigation.png) | ![Published FX](docs/screenshots/workbench-fx.png) |

</details>

### Research workflow

1. Inspect published observations in Market Explorer, including their date, source and freshness.
2. Define a hypothetical allocation in Quant Lab, select the test period, rebalancing frequency, capital and transaction costs, and run the calculation.
3. Compare fixed-weight and equal-weight walk-forward strategies; save the model in this browser or export the model and available results.
4. Explore separate fixed synthetic risk, investment-review and cash-flow performance examples.
5. Ask AI Research Analyst about the sample portfolio, authenticated saved holdings or supported published market datasets. Inspect citations, source tools, outcome and model.

**Important:** the additional risk, investment review and performance panels use their own fixed synthetic examples, not the editable weights from the Quant Lab backtest. The broader quantitative APIs accept caller-supplied research inputs.

## Quantitative finance

The Python numerical engines use NumPy and SciPy to support reproducible portfolio research and independent numerical validation.

| Discipline | Models and methods |
| --- | --- |
| Risk estimation | Sample covariance, RiskMetrics EWMA, Ledoit–Wolf shrinkage, covariance conditioning |
| Portfolio construction | Constrained Markowitz optimization, analytic gradients, feasibility checks, minimum variance, maximum Sharpe and efficient frontier |
| Performance and exposure | Annualized return and volatility, Sharpe, Sortino, beta, Jensen's alpha, tracking error, information ratio |
| Downside risk | Historical and parametric VaR, expected shortfall (CVaR), drawdown and recovery |
| Risk decomposition | Euler marginal/component risk contributions, diversification ratio, effective risk contributors |
| Model validation | Walk-forward testing, turnover, transaction costs, Kupiec and Christoffersen tests, Basel-style traffic light, predicted versus realized volatility |
| Currency valuation | Base-currency normalization, FX consistency and conversion round-trip checks |
| Market simulation | Seeded correlated geometric Brownian motion, Cholesky factorization and mean-reverting intraday simulation |
| Investment process | Dated price and weight validation, investment-policy exceptions, batch scenarios, time-weighted return (TWR), annualized money-weighted return (XIRR) and benchmark-relative return |

The optimizer supports per-asset and group constraints. Walk-forward backtests use trailing observations; regression tests check that changing future prices does not alter earlier forecasts or allocations. Risk and performance outputs depend on input quality and model assumptions.

### Quantitative API

| Endpoint | Output |
| --- | --- |
| `POST /api/analytics/risk` | Risk metrics, covariance, benchmark measures and risk contributions |
| `POST /api/analytics/optimize` | Minimum-variance and maximum-Sharpe allocations, efficient frontier |
| `POST /api/analytics/backtest` | Out-of-sample strategies and risk-model validation |
| `POST /api/portfolio/valuation` | Base-currency valuation and currency exposure |
| `POST /api/investment/review` | Data quality, risk limits, batched scenarios and human-review report |
| `POST /api/investment/performance` | TWR, XIRR and benchmark-relative return from dated valuations and cash flows |
| `POST /api/insights/risk` | Deterministic risk explanation with figure-level citations |
| `GET /api/analytics/published-fx-risk` | Risk analytics for an indicative published FX basket |
| `GET /api/analytics/published-yield-curve` | Canadian benchmark yield spreads |
| `POST /api/analytics/cad-portfolio-risk` | Dated user-supplied asset prices converted with aligned published FX |
| `POST /api/analytics/cad-portfolio-research` | In-sample optimization, separate walk-forward strategies, optional benchmark and historical stress-window replay |

The published-data research APIs reuse the deterministic risk and FX engines, align dated observations, reject stale or unavailable required inputs and return provenance. Availability of every provider and endpoint in production is not inferred from source implementation or CI alone.

[Risk engine](ai-service/app/risk_engine.py) · [Optimizer](ai-service/app/portfolio_optimizer.py) · [Backtesting](ai-service/app/risk_backtesting.py) · [FX valuation](ai-service/app/fx_valuation.py) · [Investment review and performance](ai-service/app/investment_process.py) · [Methodology](docs/quantitative-finance.md)

## Market data and q analytics

Market Explorer has three URL-selectable tabs: **Stocks & ETFs** (default), **Exchange rates** (`/?tab=fx`) and **Yields & filings** (`/?tab=datasets`).

| Data source | Use and boundary |
| --- | --- |
| Bank of Canada Valet | Daily USD/CAD, EUR/CAD and GBP/CAD observations; no API key |
| Statistics Canada WDS | Canadian 2-, 5- and 10-year benchmark government bond yields |
| U.S. Treasury | US 2-, 5- and 10-year daily par yields |
| SEC EDGAR | Annual total assets for AAPL, MSFT and NVDA; requires a valid contact User-Agent |
| TradingView | Opt-in provider-hosted quote, chart, market snapshot and fundamentals for a fixed instrument catalog; data may be delayed |
| User CSV | Local charting of authorized `date,close` files, up to 5,000 unique observations and 512 KiB; no server upload |
| Finnhub | Optional server-side quote, historical candle and symbol-search adapter; not a public-demo requirement |
| Alpaca Basic IEX | Optional bounded local historical trades; equity-history API serves only verified, explicitly imported licensed data |

The FX workspace supports date-aligned comparison and source-attributed CSV export. Official observations include source, dates, freshness and ingestion status. A read-through PostgreSQL archive stores bounded snapshots with explicit last-good fallback. Scheduled weekday ingestion uses validated data and atomic upserts. Supported Bank of Canada data can also fall back to validated direct browser retrieval when appropriate.

TradingView data remains inside third-party widgets, with remembered and revocable browser consent; its values are not extracted into FinVision's quantitative calculations. Missing published observations are not replaced by simulated prices. Public Tiingo ingestion/serving and the retired native closing-price implementation have been removed or disabled; no paid stock-price feed is required. Imported historical equity data remains unavailable without a verified operator import and appropriate data rights.

[Dataset catalog](ai-service/app/market_catalog.py) · [Archive](ai-service/app/market_archive.py) · [Finnhub adapter](ai-service/app/market_data.py) · [Market data operations](docs/public-market-data.md) · [Quantitative integration](docs/market-quant-integration.md)

### Optional local market-data lab

The separate [market-data lab](docs/market-data-lab.md) computes one-minute OHLCV, VWAP and trade counts from synthetic trades or a bounded read-only Alpaca Basic IEX historical request. An optional KDB-X/PyKX adapter executes a fixed q query and checks results against independent Python calculations.

```bash
python -m market_lab
python -m unittest market_lab.test_market_lab -v
```

The default Python engine requires no extra dependency. KDB-X is proprietary and requires its own community license. Licensed q execution and live Alpaca access require separate verification; this lab is not a live streaming tick database or a public equity redistribution service.

## Financial AI and governance

**AI generates explanations; deterministic software calculates and verifies; humans govern.**

The assistant supports portfolio summary, allocation, concentration, top movers and recent activity, as well as deterministic research into supported published FX, Canadian yield curves and indicative FX-basket risk. Historical risk, optimization and backtesting require dated research inputs; the assistant does not infer historical risk from a holdings snapshot.

```mermaid
flowchart LR
    Q["Research question"] --> G["Scope, advice and injection checks"]
    G --> T["Deterministic routing and analytics"]
    T --> M["Optional masked Workers AI explanation"]
    M --> V["Restore figures and verify"]
    V --> A["Cited answer"]
    T --> F["Deterministic answer"]
    M --> F
    V --> F
    F --> A
```

### Inference providers and free-mode design

| Mode | Behavior |
| --- | --- |
| Deterministic (default) | No remote model required; calculated, cited answers |
| Cloudflare Workers AI (explicit opt-in) | One bounded, masked request to the fixed Granite model; local figure restoration and verification; deterministic fallback on failure |
| Local Ollama evaluation | Explicit local provider via Anthropic-compatible loopback at `127.0.0.1:11434`; Qwen2.5 evaluation workflow |
| Anthropic-compatible tool loop | Existing bounded tool-calling implementation retained for injected clients and explicit local evaluation; a real Anthropic API key alone does not activate paid inference |

The [Workers AI client](ai-service/app/cloudflare_ai.py) uses direct Chat Completions, not AI Gateway, with `@cf/ibm-granite/granite-4.0-h-micro`, a combined input budget of 12,000 characters, at most 384 output tokens and a timeout capped at 15 seconds. It does not automatically retry, follow redirects or fall back to paid Anthropic/OpenAI inference. Missing credentials, malformed or incomplete responses, quota errors, timeouts and failed numerical verification fall back to deterministic answers.

Recent fixes normalize copied bearer tokens and account IDs, reject malformed credentials, suppress HTTP client logs containing account IDs, and log sanitized outcome diagnostics rather than prompts, tokens or provider response bodies. The [recent-activity fix](https://github.com/FarnazNK/finvision/pull/145) handles ISO timestamps in deterministic fallback and avoids repeated percent signs in model explanations.

### Governance controls

| Control | Implementation |
| --- | --- |
| Financial grounding | Deterministic calculations, source tools and figure-level citations |
| Numeric integrity | Placeholder restoration, unsupported-number rejection and deterministic fallback |
| Data minimization | Redact recognized identifiers; mask customer figures before Workers AI inference |
| Advice and injection boundaries | Pattern-based screening and refusal before model invocation; output checks |
| Data availability | No synthetic replacement for missing official data or verified account marks |
| Execution evidence | Model identity, calculation sources, measured server processing time and outcome when provided; not a full tool-span trace |

Masking is not anonymization: symbols, asset classes, ranks and remaining question text may reach the optional provider. Pattern matching and numeric citation checks do not guarantee semantic correctness or protection against every adversarial input.

### Financial MCP tools

The local read-only MCP server exposes five shared deterministic tools: `get_portfolio_summary`, `get_allocation`, `get_concentration`, `get_top_movers` and `get_recent_activity`. They accept caller-supplied portfolio data; no saved-account lookup or model key is needed.

```bash
python ai-service/run_mcp.py
```

See [MCP implementation](ai-service/app/mcp_server.py), [tool catalog](TOOLS.md) and [setup](docs/setup.md).

### Optional AgentCore and research retrieval

- `POST /api/agentcore/portfolio/ask` is a separate authenticated, feature-gated, read-only AWS Bedrock AgentCore adapter. It sends bounded asset symbols and names without balances, quantities or cost basis to a server-configured runtime. It is disabled by default and blocked in Cloudflare free-only mode. Live AWS runtime execution has not been independently verified.
- `POST /api/research/ingest` and `POST /api/research` implement service-key-protected ingestion and authenticated lexical retrieval with overlapping chunks, optional symbol filtering and source excerpts. This is an in-memory baseline, not a persistent multi-tenant embedding/vector system.

[Assistant](ai-service/app/llm.py) · [Privacy](ai-service/app/privacy.py) · [Guardrails](ai-service/app/guardrails.py) · [AgentCore](ai-service/app/agentcore_client.py) · [Retrieval](ai-service/app/rag.py) · [Evaluations](ai-service/evals/run.py) · [Financial AI design](docs/financial-ai.md)

## Accounts and security

Saved positions are separate from the synthetic Quant Lab. Authenticated users can add, edit and delete USD holdings. Server-side account insights (`POST /api/insights/account`) load only the caller's positions and attempt to obtain validated USD quotes. If quotes are unavailable, the deterministic [cost-basis fallback](ai-service/app/cost_basis.py) reports what the user paid and concentration by purchase cost, explicitly withholding current market value, gains and daily moves. It makes no model call. Actual account transaction history is not persisted.

| Capability | Implementation |
| --- | --- |
| Authentication | Scrypt password hashing, short-lived HS256 JWTs and user-scoped data |
| Startup configuration | Private `FINVISION_JWT_SECRET` required in production or with a non-SQLite database; ephemeral secret only in local development when not configured |
| Holdings API | Authenticated GET/POST `/api/portfolio/holdings`, PUT/DELETE `/api/portfolio/holdings/{holding_id}`; ownership checks |
| Input validation | Typed Pydantic requests, valid emails, finite numeric values, sanitized validation errors; Zod response validation on frontend |
| Persistence | SQLAlchemy, PostgreSQL in configured deployments, local SQLite for development, connection pre-ping |
| GraphQL | Authenticated bounded read-only portfolio API; mutation, introspection and oversized query rejection |
| Billing | Optional Stripe test-mode checkout/portal, signed and deduplicated webhooks, server-selected pricing, entitlement checks |
| Metrics | Credential-protected `/metrics` by default; local monitoring can explicitly opt in to public scraping |

[API](ai-service/app/main.py) · [Security](ai-service/app/security.py) · [Persistence](ai-service/app/persistence.py) · [GraphQL](ai-service/app/graphql_portfolio.py) · [Billing](ai-service/app/billing.py)

## System health and observability

System Health presents measured evidence, not simulated monitoring dashboards.

- **API activity:** seven-day aggregate request count, server-side latency, nearest-rank P95 and 5xx rate from anonymous route templates, statuses, durations and UTC timestamps. The existing PostgreSQL database stores best-effort observations, periodically trimming to 50,000 rows and seven days. Persistence is awaited after sending the response body; serverless termination can still affect capture.
- **Sampled availability:** an independent GitHub Actions workflow probes `/health` every two hours. Successful versus completed success/failure checks are reported for the last seven days, not continuous uptime.
- **Infrastructure:** public GitHub Actions evidence, including available deployment status, with a ten-minute origin cache, CDN caching and explicitly stale last-good fallback for up to 24 hours. This is not independent proof of current Vercel or provider health.
- **Database and ingestion:** PostgreSQL database size (not a billing-quota measure), anonymous telemetry counts and last write, market archive counts, source freshness and last recorded ingestion attempt. No private account rows, request bodies, tokens or user identifiers are published.

`GET /api/system/observability` exposes aggregate measurements; `GET /api/system/infrastructure` provides public infrastructure evidence. Provider configuration is not connectivity, and archive ingestion status is not a live probe. Failures occurring before the application starts cannot be captured by application middleware.

[Monitoring design](docs/system-monitoring.md) · [Request telemetry](ai-service/app/request_telemetry.py) · [Infrastructure evidence](ai-service/app/infrastructure.py) · [Observability middleware](ai-service/app/observability.py) · [Availability workflow](.github/workflows/api-availability.yml)

## Architecture and engineering

```mermaid
flowchart TD
    UI["React + TypeScript workbench / GitHub Pages"] --> API["FastAPI / Vercel"]
    UI --> TV["Opt-in TradingView widgets"]
    UI --> CSV["Local CSV charting"]
    API --> Quant["NumPy / SciPy quantitative engines"]
    API --> AI["Deterministic analyst + verification"]
    AI -. "Optional masked inference" .-> CF["Cloudflare Workers AI"]
    API --> DB["PostgreSQL / SQLAlchemy"]
    API --> Data["Official datasets / optional licensed providers"]
    API --> Ops["Anonymous telemetry + public GitHub evidence"]
    MCP["Local read-only MCP"] --> Quant
    CI["GitHub Actions"] --> UI
    CI --> API
```

| Layer | Stack and source |
| --- | --- |
| Frontend | React 18, TypeScript, Zustand/Immer, Zod, React Router, styled-components, Recharts, Vite |
| Backend | Python 3.12, FastAPI, Pydantic, NumPy, SciPy, SQLAlchemy, PostgreSQL, read-only GraphQL |
| AI | Deterministic tool routing, masked Workers AI inference, numerical guardrails, local MCP and optional AgentCore |
| Delivery | GitHub Actions, GitHub Pages frontend, Vercel API, Docker Compose, GHCR container publishing |
| Local infrastructure | Kubernetes manifest validation and optional Prometheus/Grafana monitoring; not proof of a production cluster |
| Agentic engineering | Documented roles, reusable skills, tool contracts, privacy and quantitative review, and a Code Mode design proposal (not an implemented runtime) |

[Engineering guide](docs/engineering.md) · [Agent roles](docs/agents/roles.md) · [Skills](SKILLS.md) · [Tools](TOOLS.md) · [Code Mode proposal](docs/code-mode-proposal.md) · [Kubernetes](k8s/README.md) · [Local monitoring](k8s/MONITORING.md)

## Validation and evidence

**Verified application baseline: December 24, 2026, commit [`d5f05d9`](https://github.com/FarnazNK/finvision/commit/d5f05d9ba41bacd6213321a8f57f324487160d72).** Counts below come from the completed GitHub Actions job logs for that source commit.

| Evidence | Result |
| --- | --- |
| [Application CI](https://github.com/FarnazNK/finvision/actions/runs/51643680783) | **564 application tests passed** (174 frontend in 30 suites + 390 backend; one backend test skipped); TypeScript, ESLint, build and container checks passed |
| [Offline AI evaluations](https://github.com/FarnazNK/finvision/actions/runs/51643680783) | **20/20**: 10/10 grounded tool/number cases, 4/4 advice refusals, 3/3 off-topic refusals and 3/3 injection refusals |
| [AgentCore regression tests](https://github.com/FarnazNK/finvision/actions/runs/51643680783) | **11/11** separate tests and offline demonstration passed |
| [Browser journeys](https://github.com/FarnazNK/finvision/actions/runs/51643680777) | Passed for the redesigned workbench; external calls blocked in the demo journey |
| [Security](https://github.com/FarnazNK/finvision/actions/runs/51643680822) | Workflow passed |
| [Public demo deployment](https://github.com/FarnazNK/finvision/actions/runs/51643680834) | Workflow passed |
| [Docker publishing](https://github.com/FarnazNK/finvision/actions/runs/51643680818) | Workflow passed |
| [Kubernetes validation](https://github.com/FarnazNK/finvision/actions/runs/51643680788) | Workflow passed |

Earlier evidence includes a [20/20 local Qwen2.5 7B evaluation](https://github.com/FarnazNK/finvision/actions/runs/47593258181) (10/10 grounded cases, 10/10 code-enforced refusals), and a privacy regression fixture reducing matching customer figures from 38 to zero. These are bounded evaluations, not general accuracy or privacy guarantees. Cloudflare provider tests use mocked HTTP in CI; a successful live production inference or comprehensive provider audit is not established by these results.

[CI history](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml) · [Security history](https://github.com/FarnazNK/finvision/actions/workflows/security.yml) · [Offline results](ai-service/evals/results-offline.md)

## Run locally

Prerequisites: Git, Node.js 20+ and Python 3.12.

```bash
git clone https://github.com/FarnazNK/finvision.git
cd finvision
npm ci
npm run dev
```

In a separate terminal, from the repository root:

```bash
cd ai-service
python -m venv .venv
# Activate .venv using the command for your operating system.
pip install -r requirements-dev.txt
uvicorn app.main:app --reload
```

Frontend: `http://localhost:3000` · API: `http://localhost:8000/docs`. Set `VITE_AI_SERVICE_URL=http://localhost:8000` in the frontend environment if needed. Alternatively, use `docker compose up`.

Checks:

```bash
# Repository root
npm run typecheck
npm run lint
npm test
npm run build

# Backend, with the virtual environment active
cd ai-service
pytest
python -m evals.run
```

No paid model key is needed for deterministic research. For production accounts or PostgreSQL, configure a private random JWT secret before startup. Configure database, optional market providers, Stripe test mode and AgentCore only when needed; never commit credentials.

### Optional Cloudflare Workers AI

Use an account on **Workers Free**, not Workers Paid. Confirm the current [free allocation and pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) in Cloudflare before enabling inference. The free allocation is shared across applications on the account; the local opt-in flag is an acknowledgement, not an independent check of the subscription. Do not upgrade the plan or purchase gateway credits merely to enable this integration.

Create an account-scoped token with only Workers AI inference permissions. Set these variables on the API server or in the hosting dashboard and redeploy; never include them in frontend bundles, commits, chat or PR comments.

```dotenv
CLOUDFLARE_ACCOUNT_ID=<account-id>
CLOUDFLARE_API_TOKEN=<scoped-token>
CLOUDFLARE_FREE_ONLY=true
FINVISION_LLM_PROVIDER=cloudflare
FINVISION_ENABLE_AGENTCORE=false
```

To disable remote inference, set `FINVISION_LLM_PROVIDER=deterministic` and remove the token. For the separate loopback-only Ollama evaluation, run `python -m evals.run --local` from `ai-service` with the documented local model setup.

## Limitations

- **Financial scope:** no trade execution, brokerage integration, live account transaction ledger, certified compliance or personalized investment advice. Mixed-currency assistant snapshots are rejected; use currency-aware valuation APIs. Historical FX cost basis and ledger-based cash-flow reconstruction are not established.
- **Research integration:** editable Quant Lab models drive the synthetic backtest; extra risk, review and cash-flow panels use independent fixed examples. More advanced quantitative and historical CAD portfolio research remains API-side.
- **Data:** synthetic portfolio prices are distinct from published observations and TradingView displays. Public real-time equity redistribution is not implemented. Optional provider access depends on credentials, data rights and availability.
- **Model risk:** estimated returns and covariance are uncertain; Gaussian VaR simplifies tails; historical results are not forecasts. Backtests exclude initial establishment costs.
- **AI:** numerical verification is not semantic verification. Masking is not anonymization. Bounded offline and local-model evaluations do not establish live-model accuracy. Live Workers AI, AgentCore and licensed q operation require independent runtime checks.
- **Operations:** monitoring reports bounded measurements and public evidence, not continuous uptime, full traces or billing-quota usage. Telemetry writes and probes consume database resources within configured quotas. Local Kubernetes/Grafana demonstrations are not production deployments.
- **Retrieval:** in-memory lexical research retrieval is not persistent, user-isolated vector storage.

## Documentation

| Guide | Contents |
| --- | --- |
| [Quantitative finance](docs/quantitative-finance.md) | Mathematical models, assumptions and validation |
| [Investment process](docs/investment-process.md) | Policy checks, scenarios and cash-flow-aware returns |
| [Market-data integration](docs/market-quant-integration.md) | Published FX risk, yield spreads and historical CAD research |
| [Public market data](docs/public-market-data.md) | Dataset provenance, archive, scheduling and licensing |
| [Market-data lab](docs/market-data-lab.md) | Local q analytics and optional IEX historical trades |
| [Financial AI](docs/financial-ai.md) | Grounding, privacy, MCP and evaluation architecture |
| [Financial agent reliability](docs/financial-agent-reliability.md) | Deterministic routing and fallback |
| [System monitoring](docs/system-monitoring.md) | Measured API activity and infrastructure evidence |
| [Engineering](docs/engineering.md) | Architecture, validation and delivery |
| [Agent roles](docs/agents/roles.md), [skills](SKILLS.md), [tools](TOOLS.md) | Agentic engineering workflows and capability contracts |
| [Setup](docs/setup.md) | Additional configuration and local integrations; use this README for the current inference-provider selection |
| [Limitations](docs/limitations.md) | Additional model and infrastructure constraints |
| [Security policy](SECURITY.md) | Security reporting |

MIT licensed. Built by **Farnaz Nasehi** · [LinkedIn](https://www.linkedin.com/in/farnaz-nasehi/) · [GitHub](https://github.com/FarnazNK)
