# FinVision tool catalog

[Agent rules](AGENTS.md) · [Roles](AGENT.md) · [Skills](SKILLS.md)

This is a discovery index, not a permission grant. Actual schemas and availability come from code and configuration.

## Local MCP (implemented)

Registered in [.mcp.json](.mcp.json). Install the documented dependencies ([setup](docs/setup.md)) and run from the repository root:

```bash
python ai-service/run_mcp.py
```

Use synthetic resource `finvision://sample-portfolio` for development. Every tool takes a caller-supplied portfolio; no saved-account lookup or model API key is needed.

| Tool | Additional arguments | Result |
| --- | --- | --- |
| get_portfolio_summary | None | Market value, cost basis, unrealized gain/loss |
| get_allocation | None | Asset-class weights |
| get_concentration | top_n: 1–50, default 5 | Largest position weights |
| get_top_movers | n: 1–20, default 3 | Daily gainers and losers |
| get_recent_activity | limit: 1–100, default 10 | Recent supplied transactions |

Inputs support up to 500 holdings and 2,000 transactions. Fractions represent weights and percentage changes (0.25 means 25%). See [exact schemas](ai-service/app/mcp_server.py) and [shared calculations](ai-service/app/analytics.py).

## Internal capabilities (not additional MCP tools)

| Capability | Source |
| --- | --- |
| Risk | [risk_engine.py](ai-service/app/risk_engine.py) |
| Optimization | [portfolio_optimizer.py](ai-service/app/portfolio_optimizer.py) |
| Backtesting | [risk_backtesting.py](ai-service/app/risk_backtesting.py) |
| FX valuation | [fx_valuation.py](ai-service/app/fx_valuation.py) |
| Market data | [market_catalog.py](ai-service/app/market_catalog.py), [market_archive.py](ai-service/app/market_archive.py) |
| API | [main.py](ai-service/app/main.py), [schemas.py](ai-service/app/schemas.py) |
| Assistant | [llm.py](ai-service/app/llm.py), [privacy.py](ai-service/app/privacy.py), [guardrails.py](ai-service/app/guardrails.py) |
| Optional AWS agent | [agentcore_client.py](ai-service/app/agentcore_client.py) |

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

## Proposed Code Mode (not registered)

- search_tools(query): discover allowed tool names and schemas.
- execute_plan(plan): validate and execute a bounded declarative plan over deterministic tools.

These are proposed names, not callable interfaces. Use synthetic inputs, allowlists, size/step/time limits and existing privacy/numerical checks. No arbitrary code, shell, network, filesystem, environment or DB access. Benchmark against direct MCP before claiming efficiency gains.

## Developer tools

Use Git/GitHub for source and CI, npm for frontend checks, pytest and offline evaluations for backend checks. See [SKILLS.md](SKILLS.md). No credentials, billing or deployment changes without authorization.
