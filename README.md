# FinVision

**Quantitative finance · Investment analytics · Governed financial AI · Agentic software engineering**

[![CI](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml)
[![Security](https://github.com/FarnazNK/finvision/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/security.yml)
[![Deploy](https://github.com/FarnazNK/finvision/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/pages.yml)
[![MIT License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

FinVision is an open-source investment analytics and financial AI platform built around a deterministic Python, NumPy and SciPy quantitative engine. It implements numerical risk models, constrained portfolio optimization, out-of-sample backtesting and cash-flow-aware performance measurement, with market-data adapters, a full-stack dashboard and governed tool-calling AI. Financial calculations are performed by code, not by the language model. A separate LangGraph/Ollama software factory orchestrates architecture, implementation, security review and QA with independent validation.

**[Live demo](https://farnaznk.github.io/finvision/) · [Open dashboard](https://farnaznk.github.io/finvision/app) · [Explore API](https://finvision-api.vercel.app/docs)**

## Engineering at a glance

| Domain | Implementation and source |
| --- | --- |
| Statistical risk and portfolio construction | [NumPy risk engine](ai-service/app/risk_engine.py): custom Ledoit–Wolf shrinkage, EWMA, VaR/CVaR and Euler risk decomposition; [SciPy optimizer](ai-service/app/portfolio_optimizer.py): constrained Markowitz optimization, SLSQP, analytic gradients, feasibility checks and efficient frontiers. |
| Out-of-sample research and performance | [Walk-forward backtesting](ai-service/app/risk_backtesting.py): trailing-window estimation, weight drift, rebalancing costs and Kupiec/Christoffersen tests; [FX valuation](ai-service/app/fx_valuation.py), [investment review and TWR/XIRR](ai-service/app/investment_process.py). |
| Market data | [Finnhub quotes, candles and search](ai-service/app/market_data.py), [Alpaca IEX historical trades](market_lab/alpaca.py), [KDB-X/PyKX q analytics](market_lab/kx_engine.py), [reproducible price simulation](src/services/priceModel.ts) |
| Financial AI | [Anthropic tool calling](ai-service/app/llm.py), [placeholder-based privacy masking](ai-service/app/privacy.py), [numerical verification and refusal](ai-service/app/guardrails.py), [MCP tools](ai-service/app/mcp_server.py), [read-only AWS Bedrock AgentCore adapter](ai-service/app/agentcore_client.py), [research retrieval](ai-service/app/rag.py) |
| Agentic software engineering | [LangGraph multi-agent orchestration](scripts/factory_graph.py), [local Qwen/Ollama inference](scripts/factory_model.py), [isolated Git worktrees](scripts/factory_worktree.py), [opt-in Claude Code PR review](.github/workflows/ai-review.yml) |
| Application and security | [React/TypeScript/Zustand state](src/app/store.ts), [FastAPI REST](ai-service/app/main.py), [authenticated read-only GraphQL](ai-service/app/graphql_portfolio.py), [SQLAlchemy persistence](ai-service/app/persistence.py), [Stripe subscriptions](ai-service/app/billing.py) |
| Infrastructure and validation | [CI](.github/workflows/ci.yml), [browser journeys](.github/workflows/ui-browser.yml), [security](.github/workflows/security.yml), [Docker publishing](.github/workflows/docker-publish.yml), [Kubernetes](k8s/README.md), [Prometheus/Grafana](k8s/MONITORING.md) |

The public demo illustrates the investment workflow using reproducible simulated inputs; separate APIs accept supplied financial data and optional provider integrations. See [deployment boundaries](#architecture) and [limitations](#limitations-and-next-priorities) for what is and is not verified.

**Numerical verification:** [Risk tests](ai-service/tests/test_risk_engine.py) compare the custom Ledoit–Wolf estimator with scikit-learn (when installed); [optimizer tests](ai-service/tests/test_portfolio_optimizer.py) compare against closed-form solutions and brute-force grids; [backtesting tests](ai-service/tests/test_risk_backtesting.py) check that changing future prices does not change earlier allocations or forecasts. The [earlier verified CI run](https://github.com/FarnazNK/finvision/actions/runs/47595659443) documents 79 quantitative tests within 371 passing application tests. See [quantitative methodology](docs/quantitative-finance.md) for assumptions and limitations.

![FinVision portfolio dashboard](docs/screenshots/dashboard.png)

## Contents

- [Financial decision support](#financial-decision-support)
- [Quantitative finance](#quantitative-finance)
- [Market data and q analytics](#market-data-and-q-analytics)
- [Financial AI and governance](#financial-ai-and-governance)
- [Application experience](#application-experience)
- [Architecture](#architecture)
- [Agentic software factory](#agentic-software-factory)
- [Validation and evidence](#validation-and-evidence)
- [Run locally](#run-locally)
- [Limitations and next priorities](#limitations-and-next-priorities)
- [Documentation](#documentation)

## Financial decision support

**A typical review:** validate prices and weights → assess portfolio risk → compare policy limits → stress-test exposures → review exceptions → export a decision-support report.

| Management question | FinVision capability | Availability |
| --- | --- | --- |
| What is the portfolio worth? | Holdings, cost basis, unrealized gains and allocation | Dashboard |
| Where is capital concentrated? | Position weights, asset-class exposure, largest holdings | Dashboard / AI tools |
| What are the main sources of investment risk? | Volatility, covariance, risk contributions, diversification | Synthetic dashboard / API |
| What is the potential downside? | Historical and Gaussian VaR, expected shortfall, maximum drawdown | Synthetic dashboard / API |
| How can capital be allocated under constraints? | Minimum variance, maximum Sharpe, target return, efficient frontier | Synthetic dashboard / API |
| How does a strategy perform out of sample? | Walk-forward testing, transaction costs, turnover and VaR calibration | Quantitative API |
| How does currency exposure affect value? | Base-currency valuation, consistent FX quotes and historical price conversion | Quantitative API |
| Are investment limits breached? | Data-quality gates, position and risk limits, exception reporting | Synthetic dashboard / API |
| What happens under adverse market conditions? | Equity, bond and combined shocks; batch asset-level scenarios | Synthetic dashboard / API |
| How did investments perform after external cash flows? | Time-weighted return (TWR), annualized money-weighted return (XIRR) | Synthetic dashboard / API |
| How did performance compare with a benchmark? | Benchmark-relative return | API |
| Can AI explain the figures reliably? | Deterministic analytics, figure citations, privacy masking and fallback | Dashboard / API |

FinVision focuses on investment portfolios, not corporate budgeting, general ledger accounting or FP&A.

### Investment review workflow

A deterministic review pipeline validates dated prices and portfolio weights, computes risk, flags investment-policy exceptions and evaluates batched scenarios. The synthetic dashboard exports a review report with a reproducibility fingerprint; the performance API computes TWR and XIRR from supplied dated valuations and cash flows, and the dashboard's synthetic performance panel shows both for an account with illustrative deposits and withdrawals. See [investment process methodology](docs/investment-process.md). [Application CI passed on the merged implementation](https://github.com/FarnazNK/finvision/actions/runs/47595659443). Live transaction and real-account workflows are not independently verified.

## Quantitative finance

| Discipline | Models and methods |
| --- | --- |
| Risk estimation | Sample covariance, RiskMetrics EWMA, Ledoit–Wolf shrinkage; covariance conditioning |
| Portfolio construction | Constrained Markowitz optimization, analytic gradients, feasibility checks, efficient frontier |
| Performance and exposure | Annualized return and volatility, Sharpe, Sortino, beta, Jensen's alpha, tracking error, information ratio |
| Downside risk | Historical VaR and CVaR, parametric VaR, drawdown and recovery |
| Risk decomposition | Euler marginal/component contributions, diversification ratio, effective risk contributors |
| Model validation | Walk-forward strategy testing, Kupiec and Christoffersen tests, Basel-style traffic light, predicted vs. realized volatility |
| Currency valuation | Base-currency normalization, triangular consistency, conversion round-trip checks |
| Market simulation | Seeded correlated geometric Brownian motion, Cholesky factorization, mean-reverting intraday prices |

The optimizer supports per-asset and group constraints. Backtests use trailing observations only and include transaction costs; tests verify that changing future prices does not alter earlier forecasts or allocations.

| API endpoint | Output |
| --- | --- |
| `POST /api/analytics/risk` | Risk report, covariance, benchmark metrics and risk contributions |
| `POST /api/analytics/optimize` | Minimum-variance and maximum-Sharpe portfolios, efficient frontier |
| `POST /api/analytics/backtest` | Out-of-sample strategies and risk model backtesting |
| `POST /api/portfolio/valuation` | Base-currency valuation and currency exposure |
| `POST /api/investment/review` | Data quality, risk limits, scenarios and human-review report |
| `POST /api/investment/performance` | TWR, XIRR and benchmark-relative return |
| `POST /api/insights/risk` | Deterministic risk explanation with figure-level citations |

[Quantitative methodology, assumptions and numerical validation](docs/quantitative-finance.md)

## Market data and q analytics

The FastAPI [Finnhub adapter](ai-service/app/market_data.py) provides server-side quote, candle-history and symbol-search endpoints with bounded caching. Authenticated account insights retrieve saved holdings and provider quotes on the server; invalid or unavailable quotes fail explicitly rather than substituting demo prices.

An optional [local market-data lab](docs/market-data-lab.md) computes one-minute OHLCV, VWAP and trade counts using synthetic trades or a bounded, read-only Alpaca Basic IEX request. The default Python engine needs no additional dependencies. An optional KDB-X Community Edition / PyKX adapter runs a fixed q query and checks the result against independent Python calculations.

```bash
python -m market_lab
python -m unittest market_lab.test_market_lab -v
```

KDB-X is proprietary and requires a free community license; no licensed runtime is bundled or required by the public application. Actual market data requires locally configured provider credentials and is not redistributed through the public demo. The adapter is historical single-page ingestion, not a live streaming or persistent tick database. Licensed q execution and live provider access remain unverified.

## Financial AI and governance

**AI generates; deterministic software validates; humans govern.**

FinVision's financial assistant uses five deterministic Python tools for portfolio summary, allocation, concentration, movers and recent activity. The [Anthropic integration](ai-service/app/llm.py) implements a bounded tool-call loop, per-request deadlines, figure-level citations, verification retries and deterministic fallbacks. In the default masked mode, the model receives placeholders rather than customer-derived numeric values; the application restores and validates the figures after generation. Without a configured model key, the deterministic assistant remains available.

The [evaluation harness](ai-service/evals/run.py) supports deterministic offline evaluation, a configured Anthropic provider and local Ollama inference with Qwen2.5 7B. It checks expected tool selection, unsupported figures and refusal behavior independently of the assistant's own checks. These bounded tests measure specific behaviors, not general model accuracy.

```mermaid
flowchart LR
    Q["Portfolio question"] --> G["Scope and safety checks"]
    G --> T["Deterministic analytics"]
    T --> M["Optional AI explanation with masked figures"]
    M --> V["Restore and verify figures"]
    V --> A["Cited answer"]
    T --> F["Deterministic fallback"]
    F --> A
```

| Control | Implementation |
| --- | --- |
| Numerical integrity | Reject unsupported numbers; retry or fall back to deterministic output |
| Data minimization | Mask customer figures by default; redact recognized identifiers |
| Advice boundary | Pattern-based screening of advice and out-of-scope requests |
| Prompt injection | Screen user questions and portfolio text; bounded model calls |
| Authorization | JWT, user-scoped persisted holdings, rate limits and server-side billing entitlement |
| Reproducibility | Shared calculations across the assistant and local read-only MCP server |

Privacy masking is not anonymization: ticker symbols, ranks, asset classes and remaining question text can still reach the optional provider. Pattern-based guardrails do not cover every adversarial input.

### Financial MCP tools

The local read-only Model Context Protocol (MCP) server exposes the same deterministic portfolio analytics used by the assistant: summary, allocation, concentration, top movers and recent activity.

### Authenticated financial AI and AWS Bedrock AgentCore

- `POST /api/insights` answers questions over a supplied portfolio snapshot. The authenticated `POST /api/insights/account` path loads user-scoped holdings and validated USD quotes server-side, without trusting client-supplied marks or quantities.
- `POST /api/agentcore/portfolio/ask` is a separate, feature-gated read-only AWS Bedrock AgentCore integration. It requires authentication, applies billing entitlement when enabled, selects only the caller's holdings, and sends a bounded list of asset symbols and names without balances, quantities or cost basis. The runtime ARN is server-configured; the client cannot select a runtime.
- AgentCore is optional and disabled by default. The adapter and endpoint are implemented; live AWS runtime execution has not been independently verified. See [API implementation](ai-service/app/main.py) and [AgentCore adapter](ai-service/app/agentcore_client.py).

### Research retrieval

The [research service](ai-service/app/rag.py) implements overlapping document chunks, deterministic lexical ranking, optional symbol filtering and source excerpts. Service-key-protected ingestion (`POST /api/research/ingest`) and authenticated retrieval (`POST /api/research`) are implemented. This is an in-memory retrieval baseline with a pluggable retriever interface, not an embedding-based or persistent multi-tenant RAG system.

[Assistant architecture, privacy details, MCP and evaluations](docs/financial-ai.md)

## Application experience

The React dashboard provides portfolio performance charts, allocation, sortable holdings, transaction activity, market movers, watchlists and a cited AI insights panel. It supports responsive layouts, light/dark themes, keyboard navigation and reduced-motion preferences.

| Holdings | AI insights |
| --- | --- |
| ![Holdings and returns](docs/screenshots/holdings.png) | ![Cited financial insights](docs/screenshots/ai-insights.png) |

The frontend uses Zustand/Immer state slices, Zod-validated API responses and persisted user state, charting with Recharts, a three.js portfolio visualization, and Vite code splitting. The backend uses FastAPI/Pydantic, SQLAlchemy persistence and authenticated read-only GraphQL.

### Application services and security

| Capability | Implementation |
| --- | --- |
| Identity and accounts | Scrypt password hashing, short-lived JWTs, user-scoped holdings and server-side authentication |
| REST and GraphQL | Typed REST endpoints plus authenticated, bounded read-only GraphQL; mutation, introspection and oversized query rejection |
| Billing | Optional Stripe test-mode hosted checkout and customer portal, server-selected price, idempotency keys, signed webhook validation, event deduplication and subscription-state reconciliation |
| Entitlements | Server-enforced Pro access when billing is enabled; cancellation and failed-renewal handling |
| Observability | Request IDs, structured request logs, route-level counters and latency histograms |

[Authentication](ai-service/app/security.py) · [GraphQL](ai-service/app/graphql_portfolio.py) · [Billing](ai-service/app/billing.py) · [Observability](ai-service/app/observability.py)

### Financial data

| Source | Use and availability |
| --- | --- |
| Seeded synthetic market history | Public demo, risk analysis and investment review |
| User-supplied prices, FX rates and dated cash flows | Quantitative and performance APIs |
| Finnhub | Optional market-data adapter for quotes, candles and search; provider availability requires configuration |
| Saved holdings | Authenticated account analysis; live valuation requires configured market quotes |

The public demo is not a live brokerage account.

## Architecture

FinVision separates the investment management interface, financial calculation engine, governed AI assistant and supporting services. Financial results are calculated in Python; the optional language model explains verified analytics rather than acting as a pricing or risk engine.

```mermaid
flowchart TD
    U["Investment manager"] --> UI

    subgraph FE["Presentation · GitHub Pages"]
        UI["React / TypeScript dashboard"]
        UI --- P["Holdings · allocation · performance"]
        UI --- R["Risk · optimization · investment review"]
        UI --- I["Financial AI insights"]
    end

    UI -->|HTTPS / JSON| API

    subgraph BE["Application services · FastAPI / Vercel"]
        API["REST / read-only GraphQL"]
        API --> C["Authentication · input validation · rate limits"]
        C --> INV["Investment review and performance APIs"]
        C --> Q["Quantitative analytics APIs"]
        C --> A["Portfolio insights"]
        C --> H["Account and holdings services"]
        C --> M["Market data adapter"]
        C --> D["Document retrieval prototype"]
        C --> B["Optional test-mode billing"]
    end

    subgraph FIN["Deterministic financial engine · NumPy / SciPy"]
        INV --> V["Data quality · FX normalization"]
        V --> K["Risk limits · scenarios · report fingerprint"]
        INV --> T["TWR · XIRR"]
        Q --> E["Risk · covariance · attribution of risk"]
        Q --> O["Constrained optimization · efficient frontier"]
        Q --> W["Walk-forward backtesting · FX valuation"]
        K --> E
        K -.->|Optional| O
    end

    subgraph AI["Governed financial AI"]
        A --> G["Question screening"]
        G --> F["Five portfolio analytics tools"]
        F --> S["Privacy masking"]
        S -.-> L["Optional language model"]
        L --> N["Numerical verification"]
        F --> X["Deterministic fallback"]
        N --> Y["Cited financial response"]
        N -->|Verification failure| X
        X --> Y
    end

    H --> DB[("PostgreSQL · users and holdings")]
    M -.-> MD["Finnhub · optional"]
    AG["External AI client"] --> MCP["Local read-only MCP server"]
    MCP --> F
    C -.-> AC["Optional read-only AgentCore route"]
    AC -.-> AR["Configured AWS AgentCore runtime"]
```

| Architectural layer | Responsibility | Technology |
| --- | --- | --- |
| Presentation | Portfolio dashboard, risk visualization, investment review and report export | React, TypeScript, Zustand, Zod, Recharts, styled-components, three.js |
| Application services | Typed APIs, authentication, account isolation, validation and rate limiting | Python, FastAPI, Pydantic, JWT, read-only GraphQL |
| Investment process | Input-quality gates, policy exceptions, vectorized scenario analysis, TWR and XIRR | [Investment workflow](docs/investment-process.md) |
| Quantitative engine | Portfolio risk, covariance estimation, constrained optimization, backtesting and FX valuation | NumPy, SciPy |
| Financial AI | Tool-based analysis, privacy masking, numerical citations and deterministic fallback; separate gated read-only agent | Python analytics, optional Anthropic model, local MCP, AWS Bedrock AgentCore |
| Data and persistence | Synthetic demo history, submitted financial inputs, saved holdings and optional market quotes | PostgreSQL, Finnhub adapter |
| Delivery and engineering | Automated tests, security checks, deployment and separately governed software factory | GitHub Actions, GitHub Pages, Vercel, Docker/GHCR, LangGraph, Ollama, Git worktree |
| Local infrastructure | Container orchestration and monitoring demonstrations | Kubernetes, Prometheus, Grafana; optional AWS AgentCore demonstration |

**Deployment boundaries:** GitHub Pages hosts the frontend and Vercel hosts the API. The local MCP server, market-data lab and runner-local software factory are separate from the public application. The dashboard connects to risk, optimization, investment review and performance APIs; backtesting and currency valuation remain API-only. The investment review is for human decision support, not trade execution or certified compliance. Optional market-data providers, billing and AgentCore require configuration.

### Infrastructure and delivery

Docker Compose defines local web/API services; GitHub Actions builds and publishes images to GHCR. Local Kubernetes manifests and validators demonstrate deployment configuration, service exposure and security constraints. Prometheus/Grafana manifests provide a local monitoring setup; they are not evidence of a production cluster. GitHub Actions also runs browser journeys, dependency and CodeQL checks, and deployment workflows. See [Kubernetes](k8s/README.md), [monitoring](k8s/MONITORING.md) and [engineering details](docs/engineering.md).

[Engineering details](docs/engineering.md) · [Quantitative methodology](docs/quantitative-finance.md) · [Financial AI](docs/financial-ai.md) · [API reference](https://finvision-api.vercel.app/docs)

## Agentic software factory

A separate engineering subsystem proposes repository changes from scoped maintainer issues. LangGraph orchestrates architect, developer, security and QA roles using runner-local Qwen2.5-Coder 3B through Ollama.

```mermaid
flowchart LR
    I["Approved issue and files"] --> P["Architect / developer"]
    P --> R["Security + QA review"]
    R --> T["Independent validation"]
    T -->|Pass| B["Candidate branch"]
    T -->|Fail| X["Bounded repair or stop"]
    X --> T
    B --> H["Human PR and merge review"]
```

Disposable Git worktrees isolate candidate validation and branch publication from the original checkout. The factory restricts writable files, checks base-file hashes, uses fixed validation commands and separates inference from write-enabled publication. LangGraph runs security and QA reviews in parallel with bounded repair. A separate [planning workflow](.github/workflows/factory-plan.yml) produces planning artifacts; the [implementation workflow](.github/workflows/factory-implementation.yml) generates, validates and publishes scoped candidate branches. An optional [Claude Code PR-review workflow](.github/workflows/ai-review.yml) uses privacy and quantitative reviewer subagents only on explicitly opted-in pull requests. Model review is not a hardened sandbox or a replacement for independent human review.

**Demonstrated outcome:** [Issue #79](https://github.com/FarnazNK/finvision/issues/79) produced a reviewed and validated documentation-only change. The branch was pushed, but automatic PR creation was blocked by repository permissions. [PR #82](https://github.com/FarnazNK/finvision/pull/82) was created manually. The historical [factory run](https://github.com/FarnazNK/finvision/actions/runs/47464652043) remains unsuccessful; a fully green end-to-end execution is pending. Model API charges for that pilot were $0.

[Factory operating procedure](docs/agentic-factory.md) · [Workflow](.github/workflows/factory-implementation.yml) · [Graph](scripts/factory_graph.py) · [Engineering evidence](docs/engineering.md)

## Validation and evidence

| Evidence | What it establishes |
| --- | --- |
| Current reviewed source commit | [Application CI](https://github.com/FarnazNK/finvision/actions/runs/48876909959), [security](https://github.com/FarnazNK/finvision/actions/runs/48876909927), [browser journeys](https://github.com/FarnazNK/finvision/actions/runs/48876909904), [Kubernetes manifest validation](https://github.com/FarnazNK/finvision/actions/runs/48876909909), [public demo deployment](https://github.com/FarnazNK/finvision/actions/runs/48876909898) and [Docker publishing](https://github.com/FarnazNK/finvision/actions/runs/48876909869) passed for commit `8990a06` |
| 371 application tests (earlier merged run) | [Verified merged CI run](https://github.com/FarnazNK/finvision/actions/runs/47595659443): 119 frontend and 252 backend passed; 1 backend test skipped |
| 79 quantitative tests (included in backend count) | Independent numerical references, analytical solutions, statistical checks and no-look-ahead tests |
| 20/20 offline AI evaluations | Deterministic tool grounding and tested refusal cases |
| 20/20 live local-model evaluations | [Verified Qwen2.5 7B run](https://github.com/FarnazNK/finvision/actions/runs/47593258181): 10/10 grounded cases and 10/10 code-enforced refusals; $0 model API charges |
| 38 → 0 matching customer figures | Before/after privacy regression fixture; not a universal privacy guarantee |
| CI, dependency audits and delivery checks | Automated TypeScript/Python validation, CodeQL, audits, build and deployment workflows |

[CI history](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml) · [Security history](https://github.com/FarnazNK/finvision/actions/workflows/security.yml) · [Deployment history](https://github.com/FarnazNK/finvision/actions/workflows/pages.yml) · [Offline evaluation results](ai-service/evals/results-offline.md) · [Quantitative tests](ai-service/tests/test_portfolio_optimizer.py)

## Run locally

Frontend (Node.js 20+):

```bash
npm ci
npm run dev
npm test
```

Backend (Python 3.12, separate terminal):

```bash
cd ai-service
pip install -r requirements-dev.txt
uvicorn app.main:app --reload
pytest
```

Frontend: `http://localhost:3000` · API: `http://localhost:8000/docs`

No paid model key is required for deterministic assistant responses. Optional integrations require configuration. See the [setup guide](docs/setup.md) for environment variables, MCP clients, Docker and Stripe test-mode instructions.

## Limitations and next priorities

- **Financial correctness:** The legacy dashboard does not normalize mixed-currency holdings; the assistant rejects mixed-currency inputs rather than summing nominal amounts. Use the currency-aware API for valuation. Historical FX cost basis is not established. Cash-flow-aware returns are available through the performance API, not reconstructed from the account ledger.
- **Product integration:** A synthetic risk and optimization panel is implemented; backtesting and currency valuation remain API-only. A synthetic TWR/XIRR performance panel uses the performance API; ledger-based returns, historical account reconciliation and attribution remain priorities.
- **Data and models:** Demo history is simulated, with constant parameters and static holdings. Historical mean return estimates are noisy; Gaussian VaR simplifies tail risk.
- **AI and privacy:** The runner-local Qwen2.5 7B evaluation passed all 20 cases in the linked validation run; this is a bounded synthetic evaluation, not a production accuracy guarantee. Optional paid AI review requires explicit opt-in. Signed-in insights load saved holdings and verified USD quotes server-side; anonymous demo snapshots are browser-supplied. Free-text exposure and pattern-based screening limit assurance.
- **Research:** In-memory retrieval prototype without persistent, user-isolated document storage.
- **External services:** Live AgentCore, licensed q and market-data provider execution require separately verified credentials and environments. The local market-data lab is bounded historical ingestion, not a live tick database. Numeric citation validation is not a proof of semantic correctness; backtesting excludes initial establishment costs.
- **Engineering:** Factory publication now stops at a validated branch and provides a manual PR link; updated dependency constraints are audited separately. A fully green factory run is still pending. Billing is optional test mode.

[Full limitations and development priorities](docs/limitations.md)

## Documentation

| Guide | Contents |
| --- | --- |
| [Investment process](docs/investment-process.md) | Data quality, policy checks, scenario analysis and cash-flow returns |
| [Quantitative finance](docs/quantitative-finance.md) | Model assumptions, methods, tests and API contracts |
| [Financial AI](docs/financial-ai.md) | Assistant internals, privacy, MCP and evaluation design |
| [Engineering](docs/engineering.md) | Architecture, agent harness, factory controls, billing and evidence |
| [Factory operating procedure](docs/agentic-factory.md) | Workflow, scope and trust boundaries |
| [Market data lab](docs/market-data-lab.md) | Local q analytics, free IEX feed and licensing boundaries |
| [Setup](docs/setup.md) | Installation, integrations and test-mode billing |
| [Limitations](docs/limitations.md) | Detailed constraints, local infrastructure and roadmap |
| [Security policy](SECURITY.md) | Security reporting |

MIT licensed. Built by **Farnaz Nasehi** · [LinkedIn](https://www.linkedin.com/in/farnaz-nasehi/) · [GitHub](https://github.com/FarnazNK)
