# FinVision AI Service

FastAPI service behind FinVision. It chooses the Calculator agent's next step, answers currency and portfolio questions, serves published market data, and runs the risk and portfolio calculations.

## Why it's built this way

- **Code calculates, the model does not.** Figures come from Python or from the browser's calculator.
- **Code checks the model.** Portfolio answers must pass a number check. The browser checks the agent's quotes, dates, numbers and plans. See [agent reliability](../docs/financial-agent-reliability.md).
- **It works without AI.** Remote AI is off unless `FINVISION_LLM_PROVIDER=cloudflare` is set. Without it, code answers portfolio and currency questions, and the website's shortfall search uses fixed rules. An Anthropic key alone turns nothing on.

## Run

```bash
pip install -r requirements-dev.txt
uvicorn app.main:app --reload          # http://localhost:8000/docs
python -m pytest -q                    # tests
python -m evals.run                    # offline assistant evals
python -m evals.release_gate           # five safety checks
```

To turn on Workers AI, see [setup](../docs/setup.md#optional-cloudflare-workers-ai).

## MCP server

`app/mcp_server.py` exposes the five analytics tools to coding agents over the Model Context Protocol, using the same functions as the API. It is stateless: the agent passes the portfolio in each call. `run_mcp.py` starts it over stdio from any directory, and the repo-root `.mcp.json` registers it for Claude Code. The MCP SDK lives in `requirements-mcp.txt`, so the deployed API does not include it.

```bash
python run_mcp.py                      # stdio server, for agents
pytest tests/test_mcp_server.py        # in-process and real stdio tests
```

Setup for Claude Code and Cursor is in the [setup guide](../docs/setup.md#use-finvision-from-a-coding-agent-mcp).

## Endpoints

The [API reference](https://finvision-api.vercel.app/docs) has the exact request and response formats.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/health` | The process is running. It does not check the database |
| POST | `/api/insights/way-out` | The agent's next step on the example company |
| POST | `/api/insights/currency-risk` | Answers a question about currency drops |
| POST | `/api/insights` | Answers a portfolio question. The demo portfolio is open; any other needs the API key |
| POST | `/api/insights/risk` | Describes a risk report in words, written by code |
| POST | `/api/analytics/risk` | Risk metrics |
| POST | `/api/analytics/optimize` | Minimum-variance and maximum-Sharpe portfolios |
| POST | `/api/analytics/backtest` | Walk-forward backtest |
| POST | `/api/analytics/cad-portfolio-risk` | Risk of submitted prices, converted to CAD |
| POST | `/api/analytics/cad-portfolio-research` | The same, with optimization, backtest and stress |
| GET | `/api/analytics/published-fx-risk` | Risk of a USD, EUR and GBP basket in CAD |
| GET | `/api/analytics/published-yield-curve` | Canadian 2-, 5- and 10-year yields and spreads |
| POST | `/api/portfolio/valuation` | Holdings valued in one currency |
| POST | `/api/investment/review` | Risk, limits and scenarios for submitted prices |
| POST | `/api/investment/performance` | Time- and money-weighted returns |
| GET | `/api/markets/catalog` | Published series that can be requested |
| GET | `/api/markets/dataset` | One published series |
| GET | `/api/markets/public-fx` | One Bank of Canada rate series |
| GET | `/api/markets/equity-history` | Imported daily prices, if any |
| GET | `/api/markets/data-health` | Age and last result of each saved series |
| GET | `/api/markets/pipeline-status` | Which data sources are configured |
| GET | `/api/markets/quote`, `/api/markets/history`, `/api/markets/search` | Finnhub data. Returns 503 without `FINNHUB_API_KEY` |
| GET | `/api/system/slo` | Goals for errors, speed and data age |
| GET | `/api/system/observability` | Anonymous request totals |
| GET | `/api/system/ai-usage` | Daily AI calls and tokens |
| GET | `/api/system/infrastructure` | Public build and deployment evidence |
| GET | `/metrics` | Prometheus metrics. Needs the API key, unless `FINVISION_PUBLIC_METRICS=true` |
| GET | `/metrics/requests` | Request counters. Needs the API key |

## Settings

Everything is optional for local use. Keep keys on the server, never in the browser build or in Git.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Not set | Published rates, request totals and shared limits. Without it, limits are kept in memory |
| `FINVISION_MARKET_DATABASE_URL` | `DATABASE_URL` | Separate database for published data. The import jobs require it |
| `FINVISION_ALLOWED_ORIGINS` | Local addresses | Websites that may call the API |
| `FINVISION_API_KEY` | Not set | Bearer key for protected routes. Not set means nobody is accepted |
| `FINVISION_RATE_LIMIT` | `30` | Requests a minute for each visitor |
| `FINVISION_LLM_PROVIDER` | `deterministic` | `cloudflare` turns on Workers AI |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_FREE_ONLY` | Not set | Needed for Workers AI |
| `FINVISION_AI_DAILY_LIMIT` | `280` | AI calls a day, for all visitors together |
| `FINVISION_MODEL_DATA` | `masked` | Leave as is. `full` is only for comparing the local tool loop |
| `FINVISION_MODEL`, `FINVISION_REQUEST_TIMEOUT`, `FINVISION_TOTAL_BUDGET` | Set in `llm.py` | Local tool loop only: model, seconds for a call, seconds for a run |
| `FINNHUB_API_KEY`, `FINVISION_MARKET_TIMEOUT`, `FINVISION_MARKET_CACHE_TTL` | Not set, `8`, `30` | Optional quotes: key, seconds to wait, seconds to cache |
| `FINVISION_SEC_USER_AGENT` | Not set | Contact that SEC requires for its data |
| `FINVISION_PUBLIC_METRICS` | Not set | `true` opens `/metrics` to everyone |

## Storage

The database holds published market data, anonymous request totals, AI usage totals and short-lived limit counters. There are no accounts, and no visitor's bills, holdings, questions or answers are stored. [What is kept, and for how long](../docs/release-review.md#data-finvision-keeps).
