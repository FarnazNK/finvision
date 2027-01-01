# FinVision tool catalog

[Agent rules](AGENTS.md) · [Roles](docs/agents/roles.md) · [Skills](SKILLS.md)

This is a discovery index, not a permission grant. Actual schemas and availability come from code and configuration.

## Local MCP (implemented)

Registered in [.mcp.json](.mcp.json). Install the documented dependencies ([setup](docs/setup.md)) and run from the repository root:

```bash
python ai-service/run_mcp.py
```

Use synthetic resource `finvision://sample-portfolio` for development. The tools take a caller-supplied portfolio, or use the client opened with `open_client`. No model API key is needed.

| Tool | Additional arguments | Result |
| --- | --- | --- |
| open_client | client: the client's code | Tickers and asset classes, no figures |
| get_portfolio_summary | None | Market value, cost basis, unrealized gain/loss |
| get_allocation | None | Asset-class weights |
| get_concentration | top_n: 1–50, default 5 | Largest position weights |
| get_top_movers | n: 1–20, default 3 | Daily gainers and losers |
| get_recent_activity | limit: 1–100, default 10 | Recent supplied transactions |

`open_client` loads one client's portfolio from a local folder. The session remembers it, can never open a second client, and returns placeholders instead of figures. After it, call the other tools without `portfolio`. See [client sessions](docs/setup.md#use-finvision-from-a-coding-agent-mcp).

Inputs support up to 500 holdings and 2,000 transactions. Fractions represent weights and percentage changes (0.25 means 25%). See [exact schemas](ai-service/app/mcp_server.py) and [shared calculations](ai-service/app/analytics.py).

## Internal capabilities (not additional MCP tools)

| Capability | Source |
| --- | --- |
| Risk | [risk_engine.py](ai-service/app/risk_engine.py) |
| Optimization | [portfolio_optimizer.py](ai-service/app/portfolio_optimizer.py) |
| Currency risk questions | [currency_risk_agent.py](ai-service/app/currency_risk_agent.py) |
| Backtesting | [risk_backtesting.py](ai-service/app/risk_backtesting.py) |
| FX valuation | [fx_valuation.py](ai-service/app/fx_valuation.py) |
| Market data | [market_catalog.py](ai-service/app/market_catalog.py), [market_archive.py](ai-service/app/market_archive.py) |
| API | [main.py](ai-service/app/main.py), [schemas.py](ai-service/app/schemas.py) |
| Assistant | [llm.py](ai-service/app/llm.py), [privacy.py](ai-service/app/privacy.py), [guardrails.py](ai-service/app/guardrails.py) |
| Optional payables agent (self-hosted, with n8n) | [automation/](automation/agent.py), [guide](docs/payables-automation.md) |

Preserve authentication, entitlement and tenant isolation. No model-generated direct database queries.

## Operational evidence

| Source | Purpose |
| --- | --- |
| GET /health | Basic API response, not database readiness |
| GET /api/system/observability | Retained anonymous request aggregates |
| GitHub Actions | CI, deployment, ingestion and sampled availability |
| PostgreSQL/Neon | Existing persistence; no agent access to private production rows |
| Local Prometheus/Grafana | Optional development monitoring, not production evidence |

See [system monitoring](docs/system-monitoring.md).


## Developer tools

Use Git/GitHub for source and CI, npm for frontend checks, pytest and offline evaluations for backend checks. See [SKILLS.md](SKILLS.md). No credentials, billing or deployment changes without authorization.
