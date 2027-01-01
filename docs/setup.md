# Installation and integrations

[Back to FinVision](../README.md)

## Run it locally

**Frontend** (Node 20+)
```bash
npm ci
npm run dev            # http://localhost:3000
npm test               # Jest + React Testing Library
```

**Backend** (Python 3.12)
```bash
cd ai-service
pip install -r requirements-dev.txt
uvicorn app.main:app --reload     # http://localhost:8000/docs
pytest
```

Set `VITE_AI_SERVICE_URL=http://localhost:8000` in the frontend environment if needed. The backend defaults to deterministic answers without remote credentials. Use a Python 3.12 virtual environment for local development. Never commit credentials.

Alternatively run `docker compose up --build` from the repository root (web: port 8080, API: port 8000).

### Optional Cloudflare Workers AI

Deterministic inference is the default; an Anthropic API key alone does not enable remote inference. Workers AI is explicit opt-in. Confirm that the account is on Workers Free and check the [current allocation and pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) before enabling it. The local free-only flag acknowledges the plan; it cannot verify the subscription or remaining quota. Do not upgrade the plan or purchase credits just to use FinVision.

Create an account-scoped token with Workers AI inference permission. Configure these variables server-side only:

```dotenv
CLOUDFLARE_ACCOUNT_ID=<account-id>
CLOUDFLARE_API_TOKEN=<scoped-token>
CLOUDFLARE_FREE_ONLY=true
FINVISION_LLM_PROVIDER=cloudflare
```

To disable remote inference, set `FINVISION_LLM_PROVIDER=deterministic` and remove the token. Cloudflare inference uses a fixed model, one bounded masked request and deterministic fallback; see [financial AI](financial-ai.md). For an explicit local Ollama evaluation, use `python -m evals.run --local` from `ai-service` with the local model running.

### Validation commands

```bash
# Repository root
npm run typecheck
npm run lint
npm test
npm run build
# Backend (virtual environment active)
cd ai-service
pytest
python -m evals.run
```

Do not enable optional market providers unless needed. See the [deployment guide](vercel-deployment.md) for hosting configuration.

## Use FinVision from a coding agent (MCP)

```bash
cd ai-service && pip install -r requirements-dev.txt   # includes the MCP SDK
```

**Claude Code:** open the repo folder and run `claude`. The project's [`.mcp.json`](../.mcp.json) registers the `finvision` server; approve it when prompted, then check with `/mcp`. To add it to another project instead:

```bash
claude mcp add --transport stdio finvision -- python3 /path/to/finvision/ai-service/run_mcp.py
```

**Cursor and other MCP clients:** add the same command to the client's MCP config, for example in `.cursor/mcp.json`:

```json
{ "mcpServers": { "finvision": { "command": "python3", "args": ["/path/to/finvision/ai-service/run_mcp.py"] } } }
```

**Client sessions.** Put one file per client, such as `client-a.json`, in a folder outside your projects, in the format of [`example_clients`](../ai-service/example_clients), and set `FINVISION_CLIENTS_DIR` to that folder for the MCP server. Without it, the two made-up example clients are used. Use codes, not names. Then ask "Use FinVision to open client-a and tell me the largest position". The session stays with that client, and the AI gets placeholders such as `{{F3}}`. To see the real figures, paste the answer into:

```bash
python ai-service/run_mcp.py fill client-a
```

It also warns about any figure the AI made up.

If your dependencies are in a virtual environment, use that environment's `python` as the command.

**Try these prompts:**
- "Use FinVision's sample portfolio. What is it worth and am I up or down?"
- "With FinVision, what are my three largest positions? I hold 35 AAPL bought at $148, now $198, and 142 VTI bought at $198.40, now $246.10."
- "Using FinVision, how is the sample portfolio split between stocks, bonds and cash?"

| Tool | Answers | Optional inputs |
| --- | --- | --- |
| `get_portfolio_summary` | Market value, cost basis, unrealized gain/loss | none |
| `get_allocation` | Share of value per asset class | none |
| `get_concentration` | Largest positions by weight | `top_n` (1–50) |
| `get_top_movers` | Best and worst holdings today | `n` (1–20) |
| `get_recent_activity` | Latest transactions | `limit` (1–100) |

Every tool takes a `portfolio` with `holdings` (`symbol`, `quantity`, `costBasis` per unit, `price`) and optional `transactions`. Weights are fractions (0.25 = 25%). The resource `finvision://sample-portfolio` returns a ready-made demo portfolio.
