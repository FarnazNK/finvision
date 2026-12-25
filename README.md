# FinVision

**Quantitative Finance & Applied AI Research Workbench**

FinVision is a full-stack financial research platform for portfolio risk modeling, constrained optimization, statistical backtesting and grounded financial AI. It combines published financial datasets with reproducible numerical methods, keeping calculations independent of language models and preserving data provenance.

**[Live Demo](https://farnaznk.github.io/finvision/) · [Risk Check](https://farnaznk.github.io/finvision/) · [Quant Lab](https://farnaznk.github.io/finvision/portfolio-lab) · [API Reference](https://finvision-api.vercel.app/docs) · [Architecture](#architecture)**

[![CI](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml)
[![Security](https://github.com/FarnazNK/finvision/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/security.yml)
[![Deploy](https://github.com/FarnazNK/finvision/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/pages.yml)
[![MIT License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[![Quant Lab — portfolio research and allocation modeling](docs/screenshots/workbench-quant-lab.png)](https://farnaznk.github.io/finvision/portfolio-lab)

*Browser-tested workbench; captures use isolated test fixtures and blocked external provider requests.*

## Engineering highlights

| Verified result | Evidence |
| --- | --- |
| **564 application tests passed** | [174 frontend + 390 backend tests](https://github.com/FarnazNK/finvision/actions/runs/51643680783), one backend test skipped |
| **20/20 offline AI evaluation cases** | [10 grounded financial cases and 10 refusal cases](ai-service/evals/results-offline.md) |
| **No-look-ahead regression tests** | [Backtesting tests](ai-service/tests/test_risk_backtesting.py) verify that future data cannot change earlier forecasts or allocations |
| **38 → 0 matching customer figures** | [Privacy regression fixture](ai-service/tests/test_privacy.py) comparing unmasked and masked model requests |

Test counts refer to the completed [December 24, 2026 CI baseline](https://github.com/FarnazNK/finvision/commit/d5f05d9ba41bacd6213321a8f57f324487160d72). The same source revision passed [browser journeys](https://github.com/FarnazNK/finvision/actions/runs/51643680777), [security checks](https://github.com/FarnazNK/finvision/actions/runs/51643680822) and [deployment](https://github.com/FarnazNK/finvision/actions/runs/51643680834).

## What you can do

| Workspace | Capabilities |
| --- | --- |
| **[Risk Check](https://farnaznk.github.io/finvision/)** | Enter an amount and a loss limit, see what the biggest drop in published USD, EUR and GBP rates would have cost, and ask questions about the result. Code calculates; the AI explains and its answers are checked. |
| **[Market Explorer](https://farnaznk.github.io/finvision/markets)** | Research stocks and ETFs through opt-in market widgets; explore official FX, government yields, SEC filings and local CSV price series. |
| **[Quant Lab](https://farnaznk.github.io/finvision/portfolio-lab)** | Build and save hypothetical allocations, compare walk-forward strategies with transaction costs, export results and explore risk and performance examples. Also shows a saved [kdb+/q check](docs/kdb-fx-exercise.md) of the currency results next to Python's. |
| **[System Health](https://farnaznk.github.io/finvision/system-health)** | Inspect daily AI calls and tokens, aggregate API latency, errors, sampled availability, deployment evidence and dataset ingestion health. |

No sign-in is needed, and the site stores no personal accounts. The API contains an account and saved-holdings module with ownership checks, off by default (`FINVISION_ENABLE_ACCOUNTS`).

## Architecture

```mermaid
flowchart LR
    UI["React / TypeScript"] --> API["FastAPI"]
    API --> Q["Numerical engines"]
    API --> A["Financial analyst"]
    A --> Q
    A --> V["Mask / verify / cite"]
    V -. "Optional inference" .-> L["Workers AI"]
    API --> D["PostgreSQL"]
    API --> P["Official data sources"]
    API --> O["Telemetry"]
    MCP["Read-only MCP tools"] --> Q
```

**Stack:** React, TypeScript, Vite, Python, FastAPI, NumPy, SciPy, PostgreSQL, SQLAlchemy and Cloudflare Workers AI. The frontend is hosted on GitHub Pages; the API is deployed on Vercel. GitHub Actions automates tests, security checks and delivery; Docker supports reproducible local environments.

## Key engineering decisions

| Decision | Engineering rationale |
| --- | --- |
| **Deterministic financial calculations** | Use covariance estimation, constrained Markowitz optimization, VaR/CVaR, risk contributions, TWR and XIRR in numerical code rather than relying on an LLM for arithmetic. [Risk engine](ai-service/app/risk_engine.py) · [Optimizer](ai-service/app/portfolio_optimizer.py) |
| **Out-of-sample validation** | Estimate from trailing observations and model turnover and transaction costs to reduce look-ahead bias. [Backtesting](ai-service/app/risk_backtesting.py) |
| **Bounded, privacy-aware AI** | Mask financial values before optional inference, restore and verify figures locally, enforce scope checks and fall back to deterministic answers on failure. [Assistant](ai-service/app/llm.py) · [Guardrails](ai-service/app/guardrails.py) |
| **Provenance-first data pipelines** | Align dated observations, validate data, archive bounded snapshots and disclose stale or unavailable values instead of silently substituting simulated prices. [Data catalog](ai-service/app/market_catalog.py) · [Archive](ai-service/app/market_archive.py) |
| **Observable, isolated services** | Keep accounts off by default, with typed API contracts, anonymous request telemetry and independent availability probes to make failures diagnosable. [Security](ai-service/app/security.py) · [Monitoring](docs/system-monitoring.md) |

The read-only [MCP server](ai-service/app/mcp_server.py) exposes five reusable portfolio tools using the same deterministic analytics as the application. Optional integrations include a local q market-data lab and a feature-gated AgentCore adapter.

## Screenshots

| Risk Check | Market Explorer |
| --- | --- |
| [![Risk Check](docs/screenshots/workbench-risk-check.png)](https://farnaznk.github.io/finvision/) | [![Market Explorer](docs/screenshots/workbench-market-explorer.png)](https://farnaznk.github.io/finvision/markets) |

[![System Health](docs/screenshots/workbench-system-health.png)](https://farnaznk.github.io/finvision/system-health)

<details>
<summary>Mobile workbench and FX research</summary>

| Mobile workbench | Mobile navigation |
| --- | --- |
| ![Mobile workbench](docs/screenshots/workbench-mobile.png) | ![Mobile navigation](docs/screenshots/workbench-mobile-navigation.png) |

![Published FX test fixture](docs/screenshots/workbench-fx.png)

</details>

*The Risk Check capture shows published rates with a sample answer. The other captures are from the [December 24 Chromium browser tests](https://github.com/FarnazNK/finvision/actions/runs/51643680777), with isolated or synthetic data where applicable.*

## Quick start

With Docker installed:

```bash
git clone https://github.com/FarnazNK/finvision.git
cd finvision
docker compose up --build
```

Open [localhost:8080](http://localhost:8080) for the workbench or [localhost:8000/docs](http://localhost:8000/docs) for the API. No model credentials are required for deterministic research.

For native development, environment configuration, tests and optional inference, see the [setup guide](docs/setup.md).

## Scope and documentation

FinVision is a research platform, not a brokerage or investment adviser. Risk Check uses Bank of Canada daily rates; Quant Lab backtests use synthetic prices; the additional risk, review and cash-flow panels use separate fixed examples. Advanced research APIs accept caller-supplied inputs. Offline evaluations demonstrate bounded behavior, not general live-model accuracy; masking is not anonymization. Operational metrics are sampled and aggregate measurements.

| Technical guide | Topics |
| --- | --- |
| [Quantitative finance](docs/quantitative-finance.md) · [Investment process](docs/investment-process.md) | Models, assumptions, validation, scenarios and performance |
| [Market data](docs/public-market-data.md) · [Quant integration](docs/market-quant-integration.md) · [q lab](docs/market-data-lab.md) | Data ingestion, provenance, FX and tick aggregation |
| [Financial AI](docs/financial-ai.md) · [Agent reliability](docs/financial-agent-reliability.md) | Inference, privacy, guardrails, MCP and evaluations |
| [Engineering](docs/engineering.md) · [Observability](docs/system-monitoring.md) · [Limitations](docs/limitations.md) | Architecture, delivery, agent-assisted development and constraints |

MIT licensed · Project by **Farnaz Nasehi** · [LinkedIn](https://www.linkedin.com/in/farnaz-nasehi/) · [GitHub](https://github.com/FarnazNK)
