# FinVision: instructions for coding agents

Cash-flow calculator for foreign-currency bills, with an AI agent that investigates a made-up example
company. A portfolio assistant remains in the API and MCP server. Two rules define the product, and every
change must keep them:

1. **The model never calculates, and code decides.** Amounts come from deterministic code. Code checks
   an answer about the company or a portfolio before it is shown, and only code can accept a plan.
   Answers from general knowledge are labelled as not checked.
2. **The model never receives a visitor's bills, papers or balances.** Bills stay in the browser. Each
   path that calls a model has its own boundary:

| Path | What the model gets |
| --- | --- |
| Agent (`way_out.py`) | The example company's papers and dates, never its balances from the page. The question and the last two questions and answers are sent **as written, not masked** |
| Currency questions (`currency_risk_agent.py`) | Fact names and the question, with figures masked |
| Portfolio assistant (`llm.py`) | Masked tool results and a masked question, in the default mode (`privacy.py`) |

Masking covers figures, not free text: tickers, structure and the question's words still reach the model.

## Agent instructions and references

@AGENTS.md

The following are on-demand references, not automatically imported instructions. Read the relevant file before working in its area.

- [Agent roles](docs/agents/roles.md): responsibilities and runtime boundaries.
- [SKILLS.md](SKILLS.md): reusable workflows.
- [TOOLS.md](TOOLS.md): implemented tool contracts.
- [Agent reliability](docs/financial-agent-reliability.md): the agent loop's rules, limits and known gaps.
- [Hooks](docs/agents/hooks.md): what is blocked automatically, and why.

## Free-first operation

Keep the public demo and deterministic assistant usable without paid model credentials. Prefer existing dependencies, official key-free sources and local/offline evaluation. Never enable paid services or upgrade plans without explicit authorization. Label missing data unavailable; never replace published observations with simulated data. State any expected quota or cost impact in the PR, including uncertainty when account usage is not visible; if a change requires spending, stop and request maintainer approval.

Before storing or publicly displaying third-party data, confirm that the provider's licence permits the intended storage and redistribution. Free access does not imply redistribution rights. Record the source and applicable terms; if permission is unclear, do not ingest or publish the data.

## Layout

| Path | What it is |
| --- | --- |
| `src/` | React + TypeScript site (Vite, Zustand, Zod) |
| `src/features/shortfall/`, `ledger/`, `invoices/` | Forecast, saved bills and papers, and the on-device invoice reader |
| `src/features/wayout/` | Browser half of the agent: runs each step, checks plans (`plan.ts`) and answers (`answer.ts`) |
| `ai-service/app/way_out.py` | Server half of the agent: tools, prompts, limits and the next step |
| `src/services/priceModel.ts` | Correlated GBM price simulation for Quant Lab (statistically tested) |
| `ai-service/app/` | FastAPI backend: `currency_risk_agent.py`, `llm.py` (portfolio assistant), `privacy.py`, `guardrails.py`, `analytics.py`, `mcp_server.py` |
| `ai-service/app/risk_engine.py`, `portfolio_optimizer.py`, `risk_backtesting.py`, `fx_valuation.py` | Quant module: covariance and risk, Markowitz optimization, out-of-sample backtesting, multi-currency valuation |
| `ai-service/evals/` | Offline assistant evals (`cases.json`), release gate and live currency questions |
| `automation/` | Optional self-hosted payables agent for n8n |
| `market_lab/`, `ops/` | Local kdb+/q exercises; alert and release-review checks |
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
| Agent loop | `cd ai-service && python -m pytest -q tests/test_way_out.py`, then `npx jest src/features/wayout` from the root |
| Payables automation | `python -m pytest -q automation` |
| Alerts and release review | `python -m unittest ops.test_release_review ops.test_check_alerts` |
| Agent setup and docs | `cd ai-service && python -m pytest -q tests/test_claude_setup.py` |
| Markdown links | `python3 .claude/hooks/check_docs.py` |

A change is done when the tests, typecheck, lint and evals that touch it pass.

## Rules

- **Agent loop** (`way_out.py`, `src/features/wayout/`): keep both halves in step, keep every run bounded, and
  let only `checkPlan` and `checkAnswer` accept a result. No balance may be sent. Use the `change-agent-loop` skill.
- **Portfolio assistant** (`llm.py`, `privacy.py`, tool outputs): a new value sent to the model must
  be masked in `privacy.mask_tool_output`. `ai-service/tests/test_privacy.py::test_no_customer_figure_reaches_the_model`
  must keep passing; never weaken it to make a change pass.
- **No investment advice.** The portfolio and currency assistants never recommend buying, selling or
  timing. Advice checks live in `guardrails.py`. The agent may propose a payment change its papers allow; a person decides.
- **One implementation, two interfaces.** The API assistant and the MCP server call the same
  `analytics` functions; `ai-service/tests/test_mcp_server.py` checks they return identical numbers.
- **Untrusted input everywhere.** API responses are parsed with Zod in the frontend; state restored
  from localStorage goes through `src/app/persistedSchema.ts` or `workbookSchema` in `src/features/ledger/workbook.ts`.
- **No look-ahead in backtests.** `risk_backtesting` may only use returns up to each decision date; the look-ahead tests in `ai-service/tests/test_risk_backtesting.py` must keep passing.
- **Simulated prices stay realistic.** Changes to `priceModel.ts` must keep `src/services/priceModel.test.ts`
  passing (volatility, correlation and a path that ends at the seed prices).
- **Secrets and lockfiles.** Never edit `.env` files or keys. Change dependencies with `npm install`,
  not by editing `package-lock.json`. [Hooks](docs/agents/hooks.md) enforce this in Claude Code.

## Subagents and skills

- `privacy-reviewer` (review-only by instruction): checks a diff for customer data reaching the model, logs or the client.
- `quant-reviewer` (review-only by instruction): checks changes to analytics or the price model for financial correctness.
- Both reviewers retain Bash locally for inspection and tests. Their no-edit instructions and omission of edit tools are not a sandbox; Bash can still write files. The optional CI review supplies a narrower command allowlist; see [CI review boundaries](docs/engineering.md#ci-review-boundaries).
- Skill `add-analytics-tool`: adds a tool end to end (analytics, masking, assistant, MCP, tests, evals).
- Skill `add-eval-case`: adds a case to the assistant eval set.
- Skill `change-agent-loop`: changes the agent's steps, tools, limits or checks on both sides.
- Skill `prepare-pr`: runs the matching checks and opens a draft with the release review.
- Skill `sync-docs`: brings these files back in line with the code.

## Pull requests

Branch from `main`. Fill in the release review in the PR template ([guide](docs/release-review.md)). Keep PRs focused, say what was measured, and update the docs with the `sync-docs` skill when behaviour changes.
