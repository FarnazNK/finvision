# FinVision: instructions for coding agents

Portfolio tracker with an AI assistant. Two rules define the product, and every change must keep them:

1. **The model never calculates.** Every number in an answer comes from a deterministic tool in
   `ai-service/app/analytics.py`, is checked by code (`guardrails.verify_numbers`) and is cited.
2. **The model never sees customer figures.** In the default masked mode (`privacy.py`), amounts,
   weights, returns and transaction dates are replaced with placeholders before anything reaches
   the model provider, and the server inserts the real values afterwards. Figures the user types
   into the question are masked too (`privacy.mask_question`). Masking covers figures, not free
   text: tickers, structure and the question's words still reach the model.

## Agent instructions and references

@AGENTS.md

The following are on-demand references, not automatically imported instructions. Read the relevant file before working in its area.

- [Agent roles](docs/agents/roles.md): responsibilities and runtime boundaries.
- [SKILLS.md](SKILLS.md): reusable workflows.
- [TOOLS.md](TOOLS.md): implemented tool contracts.

## Free-first operation

Keep the public demo and deterministic assistant usable without paid model credentials. Prefer existing dependencies, official key-free sources and local/offline evaluation. Never enable paid services or upgrade plans without explicit authorization. Label missing data unavailable; never replace published observations with simulated data. State any expected quota or cost impact in the PR, including uncertainty when account usage is not visible; if a change requires spending, stop and request maintainer approval.

Before storing or publicly displaying third-party data, confirm that the provider's licence permits the intended storage and redistribution. Free access does not imply redistribution rights. Record the source and applicable terms; if permission is unclear, do not ingest or publish the data.

## Layout

| Path | What it is |
| --- | --- |
| `src/` | React + TypeScript dashboard (Vite, Zustand, Zod) |
| `src/services/priceModel.ts` | Correlated GBM price simulation for the demo (statistically tested) |
| `ai-service/app/` | FastAPI backend: `llm.py` (tool loop), `privacy.py`, `guardrails.py`, `analytics.py`, `billing.py` (Stripe), `mcp_server.py` |
| `ai-service/app/risk_engine.py`, `portfolio_optimizer.py`, `risk_backtesting.py`, `fx_valuation.py` | Quant module: covariance and risk, Markowitz optimization, out-of-sample backtesting, multi-currency valuation |
| `ai-service/evals/cases.json` | Assistant eval set, run with `python -m evals.run` |
| `.mcp.json` | Registers the FinVision MCP server, so you can call the real analytics tools while working |

## Commands

Run each command from the repository root unless it changes directory.

| Task | Command |
| --- | --- |
| Frontend tests, types, lint, build | `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` |
| Backend tests | `cd ai-service && python -m pytest -q` |
| Assistant evals (offline) | `cd ai-service && python -m evals.run` |
| Release gate | `cd ai-service && python -m evals.release_gate` |
| MCP contracts | `cd ai-service && python -m pytest -q tests/test_mcp_server.py` |
| Claude harness | `cd ai-service && python -m pytest -q tests/test_claude_setup.py` |
| AgentCore regression tests | `pytest aws_agentcore/test_agentcore_readonly.py -q` |

A change is done when the tests, typecheck, lint and evals that touch it pass.

## Rules

- **Model-facing code** (`llm.py`, `privacy.py`, tool outputs): a new value sent to the model must
  be masked in `privacy.mask_tool_output`. `ai-service/tests/test_privacy.py::test_no_customer_figure_reaches_the_model`
  must keep passing; never weaken it to make a change pass.
- **No advice.** The assistant explains the portfolio; it never recommends buying, selling or
  timing. Advice checks live in `guardrails.py`.
- **One implementation, two interfaces.** The in-app assistant and the MCP server call the same
  `analytics` functions; `ai-service/tests/test_mcp_server.py` checks they return identical numbers.
- **Untrusted input everywhere.** API responses are parsed with Zod in the frontend; state restored
  from localStorage goes through `src/app/persistedSchema.ts`; Stripe webhooks are signature-verified
  in `billing.verify_event` before anything is applied.
- **Billing is server-side.** Pro access is decided by `billing.is_pro` on the server, never by the
  client. Never log card data, Stripe secrets or webhook payloads.
- **No look-ahead in backtests.** `risk_backtesting` may only use returns up to each decision date; the look-ahead tests in `ai-service/tests/test_risk_backtesting.py` must keep passing.
- **Simulated prices stay realistic.** Changes to `priceModel.ts` must keep `src/services/priceModel.test.ts`
  passing (volatility, correlation and bounded intraday moves).
- **Secrets and lockfiles.** Never edit `.env` files or keys. Change dependencies with `npm install`,
  not by editing `package-lock.json`. The hooks in `.claude/settings.json` enforce this.

## Subagents and skills

- `privacy-reviewer` (review-only by instruction): checks a diff for customer data reaching the model, logs or the client.
- `quant-reviewer` (review-only by instruction): checks changes to analytics or the price model for financial correctness.
- Both reviewers retain Bash locally for inspection and tests. Their no-edit instructions and omission of edit tools are not a sandbox; Bash can still write files. The optional CI review supplies a narrower command allowlist; see [CI review boundaries](docs/engineering.md#ci-review-boundaries).
- Skill `add-analytics-tool`: adds a tool end to end (analytics, masking, assistant, MCP, tests, evals).
- Skill `add-eval-case`: adds a case to the assistant eval set.

## Pull requests

Branch from `main`. Fill in the release review in the PR template ([guide](docs/release-review.md)). Keep PRs focused, say what was measured, and update the README when behaviour changes.
