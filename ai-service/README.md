# FinVision AI Service

FastAPI microservice powering FinVision's **Portfolio Insights** — a grounded,
tool-using LLM assistant that answers natural-language questions about a user's
holdings and transactions.

## Why it's built this way

- **Tool use, not hallucinated math.** The model calls deterministic analytics
  functions (`app/analytics.py`) via Anthropic function calling; financial
  figures are computed in Python and only *reasoned about* by the model.
- **Grounded + auditable.** Every response carries `citations` pointing at the
  metrics/records that produced it.
- **Runs offline.** Without `ANTHROPIC_API_KEY`, `/api/insights` returns a
  deterministic templated answer, so demos and CI need no network or secrets.

## Run

```bash
pip install -r requirements-dev.txt
export ANTHROPIC_API_KEY=sk-...        # optional; omit for offline mode
uvicorn app.main:app --reload          # http://localhost:8000/docs
pytest                                 # tests
```

## MCP server

`app/mcp_server.py` exposes the five analytics tools to coding agents over the
Model Context Protocol, reusing `analytics.TOOLS` (no duplicated logic). It is
stateless: the agent passes the portfolio in each call. `run_mcp.py` starts it
over stdio from any directory; the repo-root `.mcp.json` registers it for
Claude Code. The MCP SDK lives in `requirements-mcp.txt`, so the deployed API
image is unchanged.

```bash
python run_mcp.py                      # stdio server, for agents
pytest tests/test_mcp_server.py        # in-process and real stdio tests
```

Setup for Claude Code and Cursor is in the [root README](../README.md#use-finvision-from-a-coding-agent-mcp).

## Endpoints

| Method | Path            | Description                              |
|--------|-----------------|------------------------------------------|
| GET    | `/health`       | Liveness probe                           |
| GET    | `/metrics` | Prometheus metrics (bearer credential, unless `FINVISION_PUBLIC_METRICS=true`) |
| GET    | `/metrics/requests` | JSON request counters (bearer credential) |
| POST   | `/api/insights` | `{question, portfolio}` → grounded answer|
| GET    | `/api/markets/quote?symbol=AAPL` | Current quote from Finnhub |
| GET    | `/api/markets/history?symbol=AAPL&start=...&end=...` | Historical candles |
| GET    | `/api/markets/search?q=apple` | Symbol search |
| POST   | `/api/insights/way-out` | The agent's next step on the example company |

Market endpoints keep the Finnhub credential on the server and cache responses
in-process to avoid repeated provider requests. Set `FINNHUB_API_KEY` before
starting the service. The API returns `503` when the key is not configured, so
local development remains explicit rather than silently showing fake provider data.

## Storage

`DATABASE_URL` holds published rates and anonymous usage counts. The local default is SQLite. There are no accounts, and no visitor's bills or holdings are stored.
