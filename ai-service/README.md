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
| POST   | `/api/auth/register` | Create a user account |
| POST   | `/api/auth/login` | Issue a short-lived access token |
| GET    | `/api/auth/me` | Return the authenticated user |
| GET    | `/api/portfolio/holdings` | List the authenticated user's holdings |
| POST   | `/api/portfolio/holdings` | Add a holding to the authenticated user's portfolio |
| PUT    | `/api/portfolio/holdings/{id}` | Replace one of the user's holdings |
| DELETE | `/api/portfolio/holdings/{id}` | Delete one of the user's holdings |
| POST   | `/api/research/ingest` | Index a document into the retrieval store |
| POST   | `/api/research` | Retrieve relevant passages with citations |

Market endpoints keep the Finnhub credential on the server and cache responses
in-process to avoid repeated provider requests. Set `FINNHUB_API_KEY` before
starting the service. The API returns `503` when the key is not configured, so
local development remains explicit rather than silently showing fake provider data.

## Persistence and authentication

Set `DATABASE_URL` to a PostgreSQL connection string in deployed environments.
The local default is SQLite so the API can be tested without external services.
Users authenticate with a short-lived JWT issued by `/api/auth/login`; portfolio
queries derive ownership from that token and never accept a browser-supplied
`user_id`. Set `FINVISION_JWT_SECRET` to a long random value in production;
the service refuses to start without it when it runs in production or uses PostgreSQL.

## Research Assistant and RAG seam

The Research Assistant provides a document-grounded retrieval path separate from portfolio analytics. `app/rag.py` performs bounded overlapping chunking, preserves document metadata, and exposes a `Retriever` protocol. The current `InMemoryRetriever` is deterministic for demos and CI; a production deployment can replace it with a PostgreSQL/pgvector implementation without changing the API schemas.

Example workflow:

```bash
curl -X POST http://localhost:8000/api/research/ingest \
  -H 'Content-Type: application/json' \
  -d '{"document":{"documentId":"nvda-10k","title":"NVIDIA annual report","sourceUrl":"https://example.test/nvda-10k","symbol":"NVDA","text":"NVIDIA describes supply chain risks and manufacturing dependencies."}}'

curl -X POST http://localhost:8000/api/research \
  -H 'Content-Type: application/json' \
  -d '{"question":"What supply chain risks did NVIDIA discuss?","symbol":"NVDA"}'
```

Every result includes the document URL, chunk ID, retrieval score, and excerpt so answers can be audited. Before production use, add authenticated per-user document ownership, durable storage, embedding generation, pgvector indexing, ingestion workers, and retrieval/grounding evaluation datasets.
## Local invoice ledger

The optional FastAPI ledger records reviewed invoice fields and payments already made. It moves no funds. The public browser calculator keeps its own state. The ledger is disabled by default and intended for synthetic data while account recovery, verification, retention and deletion controls are incomplete.

From `ai-service`, install `requirements-dev.txt` and use an isolated development database. Set `DATABASE_URL` to a SQLAlchemy SQLite or PostgreSQL (psycopg) URL. PostgreSQL requires a private `FINVISION_JWT_SECRET`. Initialize the existing account tables with `python -c "import app.persistence"`, then run `alembic upgrade head`. Only the two ledger tables use Alembic. Enable `FINVISION_ENABLE_ACCOUNTS=true` and `FINVISION_ENABLE_LEDGER=true` locally and run `uvicorn app.main:app`. Check `GET /api/ledger/ready` for database and table availability. The existing `/health` reports process liveness.

Use the local API docs to register a synthetic account. Send its bearer token with every invoice request. Each POST needs a new UUID in the `Idempotency-Key` header. Save it before sending and reuse it with the identical request on timeout or 503.

1. POST `/api/ledger/invoices` with `{"reference":"SUP-1","currency":"CAD","direction":"bill","due":"2027-01-10","amount_cents":100000}`. References are unique within each account.
2. POST `/api/ledger/invoices/{id}/payments` with `{"amount_cents":30000}` in the invoice currency. The balance and history entry commit together. A retry returns the original receipt with 70000 cents outstanding. A conflicting key or overpayment returns 409.
3. GET either path to list invoices or payment history in ID order, 100 per page. Use `?after=` with the last ID to continue. Read the invoice list for the current balance.

Run `python -m pytest -q tests/test_ledger.py` for SQLite. For PostgreSQL set `LEDGER_TEST_DATABASE_URL` to a disposable local psycopg database with schema creation rights. Tests simulate simultaneous payments, retries after disconnect, interrupted writes and access by another account. Disable the feature to roll back without erasing history.
