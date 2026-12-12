# FinVision

**Investment analytics, quantitative risk management and governed financial AI**

[![CI](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml)
[![Security](https://github.com/FarnazNK/finvision/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/security.yml)
[![Deploy](https://github.com/FarnazNK/finvision/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/pages.yml)
[![MIT License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

FinVision is an open-source investment analytics platform for portfolio monitoring, performance measurement, risk assessment and AI-assisted financial analysis. It combines reproducible quantitative models with numerical verification and human oversight.

**[Live demo](https://farnaznk.github.io/finvision/) · [Open dashboard](https://farnaznk.github.io/finvision/app) · [Explore API](https://finvision-api.vercel.app/docs)**

![FinVision portfolio dashboard](docs/screenshots/dashboard.png)

> **Scope:** The deployed dashboard uses simulated market data. A synthetic risk and optimization panel connects the dashboard to the quantitative API, with an efficient-frontier chart and deterministic, cited risk insights, plus a synthetic TWR/XIRR performance panel; backtesting and currency valuation remain API-only. FinVision is a reference project, not a brokerage, investment advisory service or production financial system.

## Contents

- [Financial decision support](#financial-decision-support)
- [Quantitative finance](#quantitative-finance)
- [Market data and q analytics](#market-data-and-q-analytics)
- [Financial AI and governance](#financial-ai-and-governance)
- [Application experience](#application-experience)
- [Architecture](#architecture)
- [AWS verification lab](#aws-verification-lab)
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

[Quantitative methodology, assumptions and numerical validation](docs/quantitative-finance.md)

## Market data and q analytics

An optional [local market-data lab](docs/market-data-lab.md) computes one-minute OHLCV, VWAP and trade counts using synthetic trades or a bounded, read-only Alpaca Basic IEX request. The default Python engine needs no additional dependencies. An optional KDB-X Community Edition / PyKX adapter runs a fixed q query and checks the result against independent Python calculations.

```bash
python -m market_lab
python -m unittest market_lab.test_market_lab -v
```

KDB-X is proprietary and requires a free community license; no licensed runtime is bundled or required by the public application. Actual market data requires locally configured provider credentials and is not redistributed through the public demo. The adapter is historical single-page ingestion, not a live streaming or persistent tick database. Licensed q execution and live provider access remain unverified.

## Financial AI and governance

**AI generates; deterministic software validates; humans govern.**

FinVision's financial assistant uses five deterministic Python tools for portfolio summary, allocation, concentration, movers and recent activity. An optional language model explains the results; code checks figures against source values and attaches citations. Without a model key, the deterministic fallback remains available.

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

[Assistant architecture, privacy details, MCP and evaluations](docs/financial-ai.md)

## Application experience

The React dashboard provides portfolio performance charts, allocation, sortable holdings, transaction activity, market movers, watchlists and a cited AI insights panel. It supports responsive layouts, light/dark themes, keyboard navigation and reduced-motion preferences.

| Holdings | AI insights |
| --- | --- |
| ![Holdings and returns](docs/screenshots/holdings.png) | ![Cited financial insights](docs/screenshots/ai-insights.png) |

The backend provides typed REST and read-only GraphQL APIs, authentication, an optional Finnhub market adapter, a document retrieval prototype and optional Stripe **test-mode** subscriptions.

### Financial data

| Source | Use and availability |
| --- | --- |
| Seeded synthetic market history | Public demo, risk analysis and investment review |
| User-supplied prices, FX rates and dated cash flows | Quantitative and performance APIs |
| Finnhub | Optional market-data adapter; production quote requests returned HTTP 503 because its key was not configured during live testing |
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
```

| Architectural layer | Responsibility | Technology |
| --- | --- | --- |
| Presentation | Portfolio dashboard, risk visualization, investment review and report export | React, TypeScript, Zustand, Zod, Recharts, styled-components, three.js |
| Application services | Typed APIs, authentication, account isolation, validation and rate limiting | Python, FastAPI, Pydantic, JWT, read-only GraphQL |
| Investment process | Input-quality gates, policy exceptions, vectorized scenario analysis, TWR and XIRR | [Investment workflow](docs/investment-process.md) |
| Quantitative engine | Portfolio risk, covariance estimation, constrained optimization, backtesting and FX valuation | NumPy, SciPy |
| Financial AI | Tool-based analysis, privacy masking, numerical citations and deterministic fallback | Python analytics, optional Anthropic model, local MCP |
| Data and persistence | Synthetic demo history, submitted financial inputs, saved holdings and optional market quotes | PostgreSQL, Finnhub adapter |
| Delivery and engineering | Automated tests, security checks, deployment and separately governed software factory | GitHub Actions, GitHub Pages, Vercel, Docker/GHCR, LangGraph, Ollama, Git worktree |
| Local infrastructure | Container orchestration and monitoring demonstrations | Kubernetes, Prometheus, Grafana |
| Offline AWS verification | Synthetic evidence checks, serverless handler and mocked storage SDK contracts | AWS Lambda-compatible Python, S3, DynamoDB, Botocore Stubber; separate optional AgentCore adapter |

**Deployment boundaries:** GitHub Pages hosts the frontend and Vercel hosts the API. The local MCP server and runner-local software factory are separate from the public application. The investment review uses synthetic or submitted inputs; its report is for human review, not trade execution or certified compliance. Optional market data and billing require configuration.

[Engineering details](docs/engineering.md) · [Quantitative methodology](docs/quantitative-finance.md) · [Financial AI](docs/financial-ai.md) · [API reference](https://finvision-api.vercel.app/docs)

## AWS verification lab

FinVision includes a separate **offline-only AWS engineering and evidence-verification module**. It demonstrates AWS programming contracts without provisioning resources or connecting to a cloud account.

| Capability | Implementation |
| --- | --- |
| AWS Lambda | Local Python handler with Lambda-compatible event/response contract |
| Evidence verification | Deterministic comparison of synthetic registry and filing identifiers; conflicting or missing evidence requires human review |
| Amazon S3 | Content-addressed synthetic reports and conditional object writes, tested with Botocore Stubber |
| Amazon DynamoDB | Conditional index writes and retry behavior, tested with Botocore Stubber |
| Observability | Bounded operational logs with outcome, HTTP status and duration; CloudWatch collection is not connected |
| AWS AgentCore | Existing separately documented read-only invocation adapter; no live runtime verification |
| Kubernetes | Existing local container orchestration and monitoring demonstration, independent of AWS Lambda |

```mermaid
flowchart LR
    E["Synthetic scenario"] --> H["Lambda-compatible local handler"]
    H --> V["Deterministic evidence checks"]
    V --> R["Reproducible report"]
    V --> X["Human review on conflicts or missing evidence"]
    R -.-> S["S3 SDK contract · stubbed"]
    S -.-> D["DynamoDB SDK contract · stubbed"]
    H --> L["Local operational logs"]
```

Run from the repository root:

```bash
python -m aws_verification match
python -m aws_verification conflict
python -m aws_verification missing
python -m pip install -r ai-service/requirements-dev.txt
python -m pytest aws_verification/test_verification.py -q
```

**Verified evidence:** [10 AWS module tests passed in 0.37 seconds](https://github.com/FarnazNK/finvision/actions/runs/49008817497/job/150742723564) on [commit 1194283](https://github.com/FarnazNK/finvision/commit/119428362448e1007c11068f48658e12c637d40b). All ten reported CI checks completed successfully on that commit. These are local SDK contract tests, not live AWS integration tests.

**Cost boundary:** No AWS account, credentials, cloud provisioning or paid model calls are required for the supported offline path. The module is not deployed, is not a production KYB/KYC service, and accepts synthetic fixtures only. Airflow/PySpark pipelines, LangGraph verification orchestration, repeated model evaluations and optional tracing/UI remain future work. No Terraform infrastructure is necessary for this local lab.

[Module guide and limitations](aws_verification/README.md) · [Existing AgentCore adapter](aws_agentcore/README.md) · [Local Kubernetes](k8s/README.md) · [Local monitoring](k8s/MONITORING.md)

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

Disposable Git worktrees isolate candidate validation and branch publication from the original checkout. The factory restricts writable files, checks base-file hashes, uses fixed validation commands and separates inference from write-enabled publication. Model review is not a hardened sandbox or a replacement for independent human review.

**Demonstrated outcome:** [Issue #79](https://github.com/FarnazNK/finvision/issues/79) produced a reviewed and validated documentation-only change. The branch was pushed, but automatic PR creation was blocked by repository permissions. [PR #82](https://github.com/FarnazNK/finvision/pull/82) was created manually. The historical [factory run](https://github.com/FarnazNK/finvision/actions/runs/47464652043) remains unsuccessful; a fully green end-to-end execution is pending. Model API charges for that pilot were $0.

[Factory operating procedure](docs/agentic-factory.md) · [Workflow](.github/workflows/factory-implementation.yml) · [Graph](scripts/factory_graph.py) · [Engineering evidence](docs/engineering.md)

## Validation and evidence

| Evidence | What it establishes |
| --- | --- |
| 371 application tests | [Verified merged CI run](https://github.com/FarnazNK/finvision/actions/runs/47595659443): 119 frontend and 252 backend passed; 1 backend test skipped |
| 79 quantitative tests (included in backend count) | Independent numerical references, analytical solutions, statistical checks and no-look-ahead tests |
| 20/20 offline AI evaluations | Deterministic tool grounding and tested refusal cases |
| 20/20 live local-model evaluations | [Verified Qwen2.5 7B run](https://github.com/FarnazNK/finvision/actions/runs/47593258181): 10/10 grounded cases and 10/10 code-enforced refusals; $0 model API charges |
| 38 → 0 matching customer figures | Before/after privacy regression fixture; not a universal privacy guarantee |
| 10 offline AWS verification tests | [Verified backend job](https://github.com/FarnazNK/finvision/actions/runs/49008817497/job/150742723564): handler validation, evidence outcomes, SDK contracts and retry/error behavior |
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
| [AWS verification lab](aws_verification/README.md) | Offline Lambda handler, evidence validation, S3/DynamoDB contract tests and roadmap |
| [Local Kubernetes](k8s/README.md) | Local container orchestration |
| [Local monitoring](k8s/MONITORING.md) | Prometheus and Grafana configuration (end-to-end monitoring not verified) |
| [Setup](docs/setup.md) | Installation, integrations and test-mode billing |
| [Limitations](docs/limitations.md) | Detailed constraints, local infrastructure and roadmap |
| [Security policy](SECURITY.md) | Security reporting |

MIT licensed. Built by **Farnaz Nasehi** · [LinkedIn](https://www.linkedin.com/in/farnaz-nasehi/) · [GitHub](https://github.com/FarnazNK)

