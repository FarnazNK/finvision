# Installation and integrations

[Back to FinVision](../README.md)

## Run it locally

**Frontend** (Node 20+)
```bash
npm install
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

Optional environment variables: `ANTHROPIC_API_KEY` (real model answers; without it you get offline answers), `FINVISION_MODEL` (model ID, default `claude-sonnet-5-5`), `FINVISION_MODEL_DATA` (`masked`, the default, keeps customer figures away from the model; `full` sends them), `VITE_AI_SERVICE_URL` (API address for the frontend). Or start everything with `docker compose up`.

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

### Optional: MCP Code Mode

Use the same local dependencies and add the `--code-mode` launcher flag:

```bash
claude mcp add --transport stdio finvision-code -- python3 /path/to/finvision/ai-service/run_mcp.py --code-mode
```

For Cursor or other stdio clients append `"--code-mode"` to the launcher's
`args`. The default server and existing five tools are unchanged. Code Mode
exposes just one tool, `execute_code`, plus the synthetic sample resource.
Pass the portfolio once and use the following string as its `code` argument:

```python
summary = get_portfolio_summary()
top = get_concentration(top_n=3)
{"value": summary["marketValue"], "largest": top["positions"]}
```

The final expression is returned under `result`. Tool arguments and their
bounds are documented in the tool description. Code can assign variables,
select dictionary fields and list indices, and compose lists and dictionaries.
This is a deliberately restricted interpreter, not general Python: no
arithmetic, imports, attributes, loops, filesystem, shell, network, credentials
or database access. It limits source to 4096 UTF-8 bytes, 256 AST nodes,
24 statements, 8 tool calls and 64 KiB of result JSON. Calculations still use
the original deterministic analytics. The external agent sees the data it
supplies and the selected results; use synthetic data for demonstrations.
No new dependencies, hosted services or API credentials are required.

Run the relevant tests with:

```bash
cd ai-service
python -m pytest tests/test_mcp_code_mode.py tests/test_mcp_server.py -q
```

## Turn on Stripe billing (test mode)

Free, with no real charges:

1. In the [Stripe dashboard](https://dashboard.stripe.com/test/products) (test mode), create a product with a monthly recurring price. Copy its `price_...` ID.
2. Set these on the API (Vercel environment variables, or `ai-service/.env` locally):
   ```bash
   STRIPE_SECRET_KEY=sk_test_...
   STRIPE_PRICE_ID=price_...
   STRIPE_WEBHOOK_SECRET=whsec_...    # from step 3 or 4
   FINVISION_APP_URL=https://farnaznk.github.io/finvision/app
   ```
3. **Local:** forward webhooks with the [Stripe CLI](https://docs.stripe.com/stripe-cli): `stripe listen --forward-to localhost:8000/api/billing/webhook` (it prints the `whsec_...` secret).
4. **Deployed:** add a webhook endpoint at `https://<your-api>/api/billing/webhook` for `checkout.session.completed` and `customer.subscription.*` events.
5. Sign in, ask an AI question, click **Upgrade to Pro**, and pay with test card `4242 4242 4242 4242`.
