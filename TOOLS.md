# FinVision tool catalog

[Agent rules](AGENTS.md) · [Roles](docs/agents/roles.md) · [Skills](SKILLS.md)

This is a discovery index, not a permission grant. Actual schemas and availability come from code and configuration.

## Local MCP (implemented)

Registered in [.mcp.json](.mcp.json). Install the documented dependencies ([setup](docs/setup.md)) and run from the repository root:

```bash
python ai-service/run_mcp.py
```

Use synthetic resource `finvision://sample-portfolio` for development. Every tool takes a caller-supplied portfolio; no saved data or model API key is needed.

| Tool | Additional arguments | Result |
| --- | --- | --- |
| get_portfolio_summary | None | Market value, cost basis, unrealized gain/loss |
| get_allocation | None | Asset-class weights |
| get_concentration | top_n: 1–50, default 5 | Largest position weights |
| get_top_movers | n: 1–20, default 3 | Daily gainers and losers |
| get_recent_activity | limit: 1–100, default 10 | Recent supplied transactions |

Inputs support up to 500 holdings and 2,000 transactions. Fractions represent weights and percentage changes (0.25 means 25%). See [exact schemas](ai-service/app/mcp_server.py) and [shared calculations](ai-service/app/analytics.py).

## Agent tools (website only)

The agent on the Calculator page can call these, one at a time. They work on the made-up example company and are not MCP tools. See [way_out.py](ai-service/app/way_out.py) and [agent reliability](docs/financial-agent-reliability.md).

| Tool | Result | Used for |
| --- | --- | --- |
| list_items | Bills and customer payments with days until due | Both goals |
| search_documents | Up to four matching paper titles | Both goals |
| read_document | One paper in full | Both goals |
| test_plan | Whether code accepts one payment change | Both goals |
| test_scenario | Whether a late customer or a rate rise leaves a bill short | Questions |
| read_page | The page and chart, without balances | Questions |
| answer | Ends a question, if code accepts it | Questions |
| finish | Stops the search | Finding a way out |

## Internal capabilities (not additional MCP tools)

| Capability | Source |
| --- | --- |
| Risk | [risk_engine.py](ai-service/app/risk_engine.py) |
| Optimization | [portfolio_optimizer.py](ai-service/app/portfolio_optimizer.py) |
| Agent on the example company | [way_out.py](ai-service/app/way_out.py), [browser side](src/features/wayout/agent.ts) |
| Currency risk questions | [currency_risk_agent.py](ai-service/app/currency_risk_agent.py) |
| Backtesting | [risk_backtesting.py](ai-service/app/risk_backtesting.py) |
| FX valuation | [fx_valuation.py](ai-service/app/fx_valuation.py) |
| Market data | [market_catalog.py](ai-service/app/market_catalog.py), [market_archive.py](ai-service/app/market_archive.py) |
| API | [main.py](ai-service/app/main.py), [schemas.py](ai-service/app/schemas.py) |
| Assistant | [llm.py](ai-service/app/llm.py), [privacy.py](ai-service/app/privacy.py), [guardrails.py](ai-service/app/guardrails.py) |
| Optional payables agent (self-hosted, with n8n) | [automation/](automation/agent.py), [guide](docs/payables-automation.md) |

There are no accounts. Keep the API key check on protected routes, the rate limits and the AI limits. No model-generated direct database queries.

## Operational evidence

| Source | Purpose |
| --- | --- |
| GET /health | Basic API response, not database readiness |
| GET /api/system/observability | Retained anonymous request aggregates |
| GET /api/system/slo | Goals for errors, speed and data age |
| GET /api/system/ai-usage | Daily AI calls and tokens |
| GitHub Actions | CI, deployment, ingestion and sampled availability |
| PostgreSQL/Neon | Published rates and usage counts; no agent access to production data |
| Local Prometheus/Grafana | Optional development monitoring, not production evidence |

See [system monitoring](docs/system-monitoring.md).


## Developer tools

Use Git/GitHub for source and CI, npm for frontend checks, pytest and offline evaluations for backend checks. See [SKILLS.md](SKILLS.md). No credentials, billing or deployment changes without authorization.
