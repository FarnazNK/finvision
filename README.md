# FinVision — Investment Analytics, Portfolio Risk & Financial Engineering

[![CI](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml)
[![Security](https://github.com/FarnazNK/finvision/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/security.yml)
[![Deploy](https://github.com/FarnazNK/finvision/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**A financial decision-support reference platform with reproducible portfolio analytics, quantitative risk models and controlled AI-assisted engineering.**

FinVision explores two engineering challenges: how to make generative AI useful in finance without trusting it to calculate financial figures or exposing customer balances by default, and how to automate software development without surrendering engineering control.

**Design principle: AI generates; deterministic software validates; humans govern.**

[Live website](https://farnaznk.github.io/finvision/) · [Interactive dashboard](https://farnaznk.github.io/finvision/app) · [API documentation](https://finvision-api.vercel.app/docs) · [Factory execution evidence](https://github.com/FarnazNK/finvision/actions/runs/47464652043)

![FinVision dashboard showing portfolio performance, asset allocation and holdings](docs/screenshots/dashboard.png)

## Finance manager overview

FinVision is an investment analytics demonstration, not an accounting system, brokerage or FP&A suite. Its financial objective is to help a manager understand portfolio exposure, downside risk, risk-adjusted returns and the limitations of model-based decisions.

| Management question | Evidence / feature |
| --- | --- |
| Where is capital concentrated? | Portfolio allocation, concentration and risk contribution. |
| How much downside risk is modeled? | Historical VaR, expected shortfall, drawdown and risk-model validation. |
| What is the risk-return trade-off? | Constrained optimization and efficient frontier API. |
| What happens under a market shock? | Illustrative deterministic scenario analysis in the demo risk panel. |
| Are limits breached? | Illustrative single-position policy threshold in the demo risk panel. |
| Can the figures be trusted? | Deterministic calculations, numerical tests, citations and explicit data limitations. |

The dashboard risk panel uses a fixed synthetic USD portfolio and a reproducible simulated price history. It is not a live market forecast or personal investment recommendation. Full cash-flow-aware performance attribution, TWR/XIRR, historical cost-basis FX conversion and user-specific policy reporting remain future work. Do not use the simulated portfolio curve as an actual investor return record.

## At a glance

| Engineering project | What I built |
| --- | --- |
| **Financial AI application** | A responsive portfolio tracker with holdings, returns, allocation, transactions, watchlists and a tool-grounded AI assistant. |
| **Agentic software factory** | A maintainer-triggered multi-agent SDLC pipeline: architecture, implementation, parallel security/QA reviews, independent tests, bounded repair and candidate branch publishing. |
| **Quantitative finance engine** | Covariance estimation, constrained Markowitz optimization, efficient frontier, VaR/CVaR, walk-forward backtesting and multi-currency valuation. |
| **AI harness & MCP** | Reusable read-only analytics tools for coding agents, repository rules, edit hooks, specialist reviewers, skills and automated evaluations. |
| **Full-stack & DevSecOps** | React/TypeScript, Python/FastAPI, PostgreSQL, JWT authentication, Stripe test-mode billing, CI/CD, security checks, Docker and local Kubernetes monitoring. |

### Evidence at a glance

| Result | Evidence and scope |
| --- | --- |
| **361 application tests** | Documented snapshot: 119 frontend and 242 backend tests, including quantitative validation. [CI workflow](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml) |
| **20/20 offline AI evaluations** | Grounded answers, advice refusals, off-topic and injection cases. [Committed results](ai-service/evals/results-offline.md); live-model evaluation remains pending. |
| **38 → 0 customer figures** | Before/after privacy regression fixture, not a universal privacy guarantee. [Privacy tests](ai-service/tests/test_privacy.py) |
| **79 quantitative tests** | Included in the backend test suite; independent numerical references, statistical checks and no-look-ahead tests. [Optimizer tests](ai-service/tests/test_portfolio_optimizer.py) |
| **$0 model API cost for the factory pilot** | Open-weight Qwen running through Ollama on a standard public-repository GitHub CPU runner. [Factory model adapter](scripts/factory_model.py) |
| **Real factory execution** | Generated, reviewed, validated and pushed a small code proposal. Automatic PR creation was blocked; [manual PR #82](https://github.com/FarnazNK/finvision/pull/82) was created afterward. [Run #4](https://github.com/FarnazNK/finvision/actions/runs/47464652043) |

### Two complementary AI systems

```mermaid
flowchart TD
    subgraph Product["FinVision product — financial AI"]
        U["Investor / demo user"] --> UI["React + TypeScript dashboard"]
        UI --> API["FastAPI"]
        API --> T["Deterministic financial tools"]
        API --> P["Privacy masking + optional Claude"]
        T --> V["Verified, cited financial answers"]
        P --> V
        API --> Q["Quantitative risk and optimization API"]
        MCP["Local MCP server"] --> T
    end
    subgraph Factory["Software factory — engineering AI"]
        I["Maintainer issue + approved files"] --> L["LangGraph + local Qwen / Ollama"]
        L --> R["Architect, developer, security and QA roles"]
        R --> CI["Independent CI validation"]
        CI --> H["Candidate branch + human review"]
    end
    H -. "Human-approved changes" .-> UI
    H -. "Human-approved changes within scope" .-> API
```

The financial assistant explains portfolio data. The software factory proposes changes to the repository. They are separate systems, with different models, tools and trust boundaries.

### Explore the repository

[Software factory](#agentic-software-factory) · [AI harness](#ai-harness--claude-code-mcp-skills-and-hooks) · [Implementation evidence](#resume-claims--evidence) · [Product capabilities](#what-i-built) · [Architecture](#architecture) · [AI assistant internals](#how-the-ai-assistant-works) · [Run locally](#run-it-locally) · [Limitations](#honest-limitations)

> **Project status:** A deployed portfolio/reference project, not production brokerage or investment software. The public dashboard uses simulated market data; advanced quantitative analytics are API-only. Billing is test-mode and optional. The software factory is a controlled pilot, not an autonomous release system.

## Agentic Software Factory

**Goal:** automate a scoped engineering task from a GitHub issue to a tested code proposal, without granting the AI unrestricted repository access or authority to merge.

The factory runs on a standard GitHub-hosted CPU runner in this public repository. It uses LangGraph for stateful orchestration, Ollama for runner-local inference and Qwen2.5-Coder 3B as the coding model. The architect, developer and reviewer roles are separate model calls using the same model, not separately trained agents.

```mermaid
flowchart TD
    A["Maintainer issue + 1–4 approved files"] --> B["Architect: plan and acceptance criteria"]
    B --> C["Developer: structured replacement files"]
    C --> D["Security / privacy reviewer"]
    C --> E["Correctness / QA reviewer"]
    D --> F{"Both approve?"}
    E --> F
    F -->|First rejection| R["Bounded review-driven repair"]
    R --> D
    R --> E
    F -->|Rejected again| X["Stop: no publication"]
    F -->|Approved| G["Independent CI validation"]
    G -->|Failed| H["Clean runner: repair and review"]
    H --> I["Independent revalidation"]
    I -->|Failed| X
    G -->|Passed| J["Publish candidate branch"]
    I -->|Passed| J
    J --> K["Human PR review and merge decision"]
```

### Agent responsibilities and tooling

| Component | Responsibility |
| --- | --- |
| Architect | Reads the issue, source files and project rules; generates a plan and acceptance criteria. |
| Developer | Produces structured JSON containing replacement content for approved files only. |
| Security / privacy reviewer | Looks for unsafe changes and weakened privacy or security guarantees. |
| Correctness / QA reviewer | Reviews the implementation against the requirement and expected behavior. |
| Repair developer | Receives review findings or failed check names and attempts a bounded correction. |
| LangGraph | Coordinates shared state, parallel reviewer nodes, conditional routing and repair. |
| GitHub Actions | Separates proposal, validation, repair, revalidation and publishing into jobs. |
| Ollama + Qwen2.5-Coder 3B | Runs the coding model on the runner CPU without paid inference or hosted model API keys. |

### Engineering controls

- **Scope:** open maintainer-associated issues, one to four explicitly approved existing files, bounded file sizes, SHA-256 base-file checks and an allowlist that excludes tests, workflows, dependencies and sensitive financial/authentication/privacy modules.
- **Validation:** fixed commands for TypeScript checking, linting, Jest, production build, npm dependency audit, pytest and offline assistant evaluations. The model does not choose shell commands.
- **Separation of duties:** inference and validation run separately from the write-enabled publishing job. A failed revalidation blocks publishing. Model review is not a substitute for tests or human review, and the validation runner is not a hardened sandbox.
- **Human governance:** no autonomous merge or deployment. Maintainers approve scope, review the branch/PR and require normal CI before merging.
- **Observability:** run summaries capture per-role duration, token usage, estimated model API cost, review findings and validation artifacts.

### Demonstrated execution

[Issue #79](https://github.com/FarnazNK/finvision/issues/79) asked the factory to improve documentation in an existing responsive utility without altering behavior. In [workflow run #4](https://github.com/FarnazNK/finvision/actions/runs/47464652043), proposal generation, AI review, independent validation and branch push succeeded. Automatic PR creation was blocked by repository permissions, making the overall workflow unsuccessful; [PR #82](https://github.com/FarnazNK/finvision/pull/82) was created manually and was open at the documented demonstration.

This is evidence of the core pipeline working on a small synthetic task, not proof of autonomous feature development. A fully green end-to-end run is still pending. The current workflow attempts automatic PR creation; the intended follow-up is to remove that command and retain manual PR creation/approval. Updating vulnerable LangGraph dependencies is also outstanding.

**Cost:** zero model API charges for the pilot, subject to standard public-repository GitHub runner and artifact usage terms. The factory is not a continuously hosted service.

[Planning workflow](https://github.com/FarnazNK/finvision/actions/workflows/factory-plan.yml) · [Implementation workflow](https://github.com/FarnazNK/finvision/actions/workflows/factory-implementation.yml) · [Operating procedure](docs/agentic-factory.md) · [Orchestrator](scripts/factory_orchestrator.py) · [LangGraph implementation](scripts/factory_graph.py) · [Validation checks](scripts/factory_checks.py) · [Factory tests](scripts/test_factory_orchestrator.py)

## AI Harness — Claude Code, MCP, skills and hooks

The repository ships its own coding-agent setup, so an agent keeps the product's guarantees without being reminded:

| Piece | What it does |
| --- | --- |
| [`CLAUDE.md`](CLAUDE.md) | Commands, layout and the rules: the model never calculates, never sees customer figures, never gives advice |
| [Hooks](.claude/settings.json) ([pre-edit](.claude/hooks/protect_paths.py), [post-edit](.claude/hooks/check_file.py)) | Before an edit: block writes to `.env` files, keys and `package-lock.json`. After an edit: syntax-check Python and run ESLint on TypeScript, handing any errors back to the agent |
| [`.mcp.json`](.mcp.json) | The FinVision MCP server, so the agent can call the real analytics tools while it works |
| [`privacy-reviewer`](.claude/agents/privacy-reviewer.md) subagent | Read-only review for customer data reaching the model, logs or the client, plus billing and validation checks |
| [`quant-reviewer`](.claude/agents/quant-reviewer.md) subagent | Read-only review of financial and statistical correctness in analytics and the price model |
| [AI review workflow](.github/workflows/ai-review.yml) | Runs both reviewer subagents on every pull request that touches the API, analytics or frontend state, and posts their findings as PR comments (needs an `ANTHROPIC_API_KEY` repository secret) |
| [`add-analytics-tool`](.claude/skills/add-analytics-tool/SKILL.md) skill | Adds a tool across all six places it touches: calculation, assistant, fallback, privacy masking, MCP and tests |
| [`add-eval-case`](.claude/skills/add-eval-case/SKILL.md) skill | Adds grounded or refusal cases to the assistant eval set |

The setup is tested ([`ai-service/tests/test_claude_setup.py`](ai-service/tests/test_claude_setup.py)): the hooks block and allow the right files, catch real Python and ESLint errors, and fail open on bad input; every subagent is read-only.

## Resume claims → evidence

| Claim | Inspect the implementation or test |
| --- | --- |
| Agentic software factory (partial live demonstration) | [Workflow run #4](https://github.com/FarnazNK/finvision/actions/runs/47464652043), [manual PR #82](https://github.com/FarnazNK/finvision/pull/82), [graph](scripts/factory_graph.py); automatic PR creation blocked, full green run pending |
| Claude Code harness, skills, hooks and reviewer subagents | [Project rules](CLAUDE.md), [settings](.claude/settings.json), [agents](.claude/agents/), [skills](.claude/skills/), [harness tests](ai-service/tests/test_claude_setup.py) |
| MCP tools with deterministic portfolio analytics | [Configuration](.mcp.json), [server](ai-service/app/mcp_server.py), [MCP tests](ai-service/tests/test_mcp_server.py) |
| Stripe subscriptions, signed/idempotent webhook and server-side entitlement | [Billing implementation](ai-service/app/billing.py), [billing tests](ai-service/tests/test_billing.py), [test-mode setup](#turn-on-stripe-billing-test-mode) |
| 38 → 0 customer figures in the documented comparison | [Masking implementation](ai-service/app/privacy.py), [zero-leak regression test](ai-service/tests/test_privacy.py); the test verifies no matching fixture values in captured model requests, not a universal privacy guarantee |
| 361 tests (documented snapshot: 119 frontend + 242 backend) | [CI runs](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml), [frontend tests](src/), [backend tests](ai-service/tests/); counts may change |
| Covariance estimation, Markowitz optimization, risk measurement and out-of-sample backtesting | [Risk engine](ai-service/app/risk_engine.py), [optimizer](ai-service/app/portfolio_optimizer.py), [backtesting](ai-service/app/risk_backtesting.py), [FX valuation](ai-service/app/fx_valuation.py), [validation tests](ai-service/tests/test_portfolio_optimizer.py) |
| 20/20 offline assistant evals | [Committed results](ai-service/evals/results-offline.md), [cases](ai-service/evals/cases.json); deterministic fallback, not a live-model benchmark |
| Automated AI PR review | [Workflow](.github/workflows/ai-review.yml); requires a configured Anthropic key; no verified bot review comment linked |

## Payments — Stripe test mode

The server creates subscription checkout sessions, verifies signed webhooks, deduplicates events and enforces Pro access. To try it in a configured test environment, use Stripe's test card `4242 4242 4242 4242`, a future expiry and any three-digit CVC. The public demo does not promise enabled billing. [Configuration and steps](#turn-on-stripe-billing-test-mode) · [Billing tests](ai-service/tests/test_billing.py).

## What I built

### 🤖 AI assistant with validated financial calculations
LLMs are bad at arithmetic, and financial figures must be exact. So the model never calculates. It calls **5 Python tools** (`get_portfolio_summary`, `get_allocation`, `get_concentration`, `get_top_movers`, `get_recent_activity`) through Anthropic function calling, then explains the results. The rules aren't only in the prompt: **code checks every number in the answer against the tool results**, and each verified figure is cited to the tool and field it came from. Advice, off-topic and prompt-injection requests are refused before the model is called. If the model fails (no key, API error, timeout, or figures that don't verify), the service answers deterministically instead of erroring. Details in [How the AI assistant works](#how-the-ai-assistant-works).
→ [`ai-service/app/llm.py`](ai-service/app/llm.py), [`ai-service/app/guardrails.py`](ai-service/app/guardrails.py), [`ai-service/app/analytics.py`](ai-service/app/analytics.py), [`ai-service/evals/`](ai-service/evals/)

### 🛡️ Privacy masking for customer financial figures
Sending a customer's balances and transactions to a third-party model provider is what usually stops financial AI projects in compliance and vendor-risk review. Because the model never calculates here, it doesn't need the numbers either. By default, every customer-derived value (amounts, weights, percentages, transaction dates) is swapped for a placeholder like `{{F3}}` before anything is sent. The model sees only public ticker symbols, asset classes, ranks, gain/loss direction and size words ("large", "majority"), writes its answer with the placeholders, and the server inserts the real values afterwards. A draft with any number of its own is rejected, since the model had none to copy, and the rendered answer still goes through the normal figure check. Figures the user types into the question (amounts, percentages, dates, account-like numbers) are masked the same way, as `{{Q1}}`. A test runs every tool and asserts that none of the portfolio's values appear in any request: the old path sent 38 of them, the new one sends 0. **What still reaches the model:** ticker symbols, asset classes, ranks, size words and the words of the question. Masking covers figures, not free text, so a name or description a user types is sent as written. Set `FINVISION_MODEL_DATA=full` to compare against the old behaviour.
→ [`ai-service/app/privacy.py`](ai-service/app/privacy.py), [tests](ai-service/tests/test_privacy.py)

| Sent to the model provider | Default (`masked`) | `full` |
| --- | --- | --- |
| Amounts, balances, cost basis, quantities, prices | ❌ placeholders | ✅ |
| Weights, returns, daily changes | ❌ placeholders | ✅ |
| Transaction dates and amounts | ❌ placeholders | ✅ |
| Holding names and transaction descriptions (free text) | ❌ | names only |
| Ticker symbols, asset classes, ranks, gain/loss direction | ✅ | ✅ |
| The user's question (words, tickers, small counts) | ✅ | ✅ |
| Figures the user types into the question | ❌ placeholders | ✅ |
| Emails, phone numbers, SSN/SIN, card, IBAN and account numbers in the question | ❌ removed | ❌ removed |

### 🔌 MCP server for coding agents
The same 5 analytics functions are also available to external AI agents through a **Model Context Protocol (MCP) server**. Clone the repo, open it in Claude Code, and ask "Use FinVision to check how concentrated the sample portfolio is". The agent discovers the tools from [`.mcp.json`](.mcp.json) and runs the real calculations. There is one implementation behind two interfaces: the in-app assistant and the MCP server call the same code, and a test checks they return identical numbers.
It's written for agents: every tool says when to use it, inputs are typed and bounded, invalid input returns an error naming the bad field, optional fields have defaults so an agent doesn't have to invent IDs, and a sample portfolio resource lets an agent try the tools with no setup. Tools are marked read-only. Version 1 is **stateless**: the agent passes the portfolio in each call, so the server needs no credentials and can't expose anyone's saved data.
→ [`ai-service/app/mcp_server.py`](ai-service/app/mcp_server.py), [tests](ai-service/tests/test_mcp_server.py), [setup](#use-finvision-from-a-coding-agent-mcp)

### 📈 Reproducible correlated market simulation
The public demo has no paid market-data feed, so prices are simulated, and they're built to pass a quant's sniff test. A year of daily history comes from **correlated geometric Brownian motion**: realistic volatility per asset (VTI 16%, AAPL 27%, BND 6%, gold 15%, cash 0), with correlations applied through a **Cholesky** factor so stocks move together and bonds mostly don't. The path ends exactly at today's prices, and each holding's day change is the last return of that same path, so the chart, the "Day's change" tile and the landing page always agree. Live ticks use a mean-reverting (**Ornstein–Uhlenbeck**) intraday model, so the day's move stays at a normal daily size however long the page is open. Everything is seeded and reproducible; the demo year comes out at +9.1% with 11% annualized volatility and a −12.5% maximum drawdown. Tests simulate ten years and check that the realized volatilities and correlations match their targets.
→ [`src/services/priceModel.ts`](src/services/priceModel.ts), [tests](src/services/priceModel.test.ts)

### 📐 Quantitative risk and portfolio optimization
A portfolio-risk and mean-variance optimization module built as three connected components, with every result validated against a closed form, an independent implementation or a statistical test. It is deterministic NumPy/SciPy and runs behind four API routes.

```mermaid
flowchart LR
    P["Aligned prices<br/>(any currency)"] --> FX["fx_valuation<br/>convert to base"]
    FX --> RE["risk_engine<br/>returns · covariance · risk"]
    RE --> PO["portfolio_optimizer<br/>Markowitz · frontier"]
    RE --> RB["risk_backtesting<br/>walk-forward · VaR tests"]
    PO --> RB
```

**1. Covariance and correlation** ([`risk_engine.py`](ai-service/app/risk_engine.py))
- Three estimators: sample, RiskMetrics **EWMA** (decay 0.94) and **Ledoit-Wolf shrinkage**. With few observations per asset the sample covariance is noisy and badly conditioned, which optimizers exploit; shrinkage fixes that. The report shows the shrinkage intensity and the condition number before and after.
- **Diversification:** Euler risk decomposition into marginal, component and percentage risk contributions (they sum to portfolio volatility), the diversification ratio and the effective number of risk contributors.

**2. Mean-variance optimization** ([`portfolio_optimizer.py`](ai-service/app/portfolio_optimizer.py))
- Markowitz **minimum-variance**, **target-return** and **maximum-Sharpe** (tangency) portfolios, and the **efficient frontier**, solved with SciPy SLSQP and analytic gradients.
- **Constraints:** fully invested, per-asset minimum and maximum weights (long-only by default) and group limits such as "at most 70% equity". Infeasible constraint sets are detected with a linear program and rejected.
- The Sharpe ratio isn't concave in the weights, so the tangency portfolio is found on the traced frontier and then polished by maximizing the Sharpe ratio directly.
- Shows where the current portfolio sits: its volatility against the frontier's volatility at the same expected return.

**3. Risk measurement** (`risk_engine.py`): annualized volatility, historical **VaR**, **CVaR** (Expected Shortfall) and Gaussian VaR, maximum drawdown with peak, trough and recovery, Sharpe and Sortino ratios, CAPM **beta** and Jensen's **alpha**, tracking error and information ratio.

**4. Out-of-sample backtesting** ([`risk_backtesting.py`](ai-service/app/risk_backtesting.py))
- **Walk-forward:** equal weight, the current weights, minimum variance and maximum Sharpe are rebuilt at each rebalance from the trailing window only, held with price drift until the next rebalance, and charged transaction costs. Reports out-of-sample return, volatility, Sharpe, drawdown, turnover and costs.
- **Risk-model validation:** the volatility predicted at each rebalance against the volatility realized over the following holding period (bias ratio, about 1 when calibrated).
- **VaR backtest:** rolling one-day VaR forecasts with Kupiec's unconditional-coverage test, Christoffersen's independence and conditional-coverage tests, and a Basel-style traffic light.
- **No look-ahead bias:** at each date only returns up to that date are used. Tests change future prices and check that earlier weights, values and VaR forecasts don't move.

**5. Multi-currency valuation** ([`fx_valuation.py`](ai-service/app/fx_valuation.py)): holdings and price histories normalized into a base currency, so asset and currency returns compound correctly. Pair quotes are checked for triangular consistency, a missing rate is an error rather than a silent 1:1, and every valuation checks that conversions round-trip and that base values sum to the total.

| Route | Returns |
| --- | --- |
| `POST /api/analytics/risk` | Risk metrics, covariance and correlation, risk contributions, benchmark beta and alpha |
| `POST /api/analytics/optimize` | Minimum-variance and maximum-Sharpe portfolios, efficient frontier, current portfolio vs frontier |
| `POST /api/analytics/backtest` | Walk-forward strategy comparison, predicted vs realized risk, VaR backtest |
| `POST /api/portfolio/valuation` | Holdings in the base currency with currency exposure and consistency checks |

**How it's validated** (79 tests in `test_risk_engine.py`, `test_portfolio_optimizer.py`, `test_risk_backtesting.py`, `test_fx_valuation.py` and `test_quant_api.py`):

| Check | Reference |
| --- | --- |
| Ledoit-Wolf covariance and shrinkage | Match scikit-learn to 9 significant digits |
| Unconstrained minimum-variance and tangency weights | Match the closed forms C⁻¹1 / 1'C⁻¹1 and C⁻¹(μ − r_f) / 1'C⁻¹(μ − r_f) |
| Long-only and capped maximum-Sharpe weights | Beat every portfolio in a brute-force weight grid |
| Efficient frontier | Volatility rises with return; no random portfolio sits below it |
| Risk contributions | Sum to portfolio volatility; marginal contributions match finite differences |
| Beta and alpha | Match an OLS regression |
| Kupiec test and traffic light | Match a hand calculation and the Basel 0–4 / 5–9 / 10+ zones at 99% over 250 days |
| VaR backtest | A calibrated model passes; a model fitted to a calm regime fails in a volatile one |
| Risk forecasts | Predicted and realized volatility agree within 15% on data with a fixed covariance |
| No look-ahead | Earlier weights, values and VaR forecasts are unchanged when future prices change |

Requests are bounded (20 assets, 10 years of daily prices, rebalancing every 10 days at most). At those limits the risk and optimization routes take well under a second and the backtest about 20 seconds.

### 💳 FinVision Pro: Stripe subscription billing
AI insights cost money per question, so they're a paid **Pro** feature. The browser never decides who is on Pro:
- **Checkout is created on the server.** `POST /api/billing/checkout` creates (or reuses) the user's Stripe customer and a subscription Checkout Session. The price and the redirect URLs come from server config, so the client can't change what it pays or where it's sent. An `Idempotency-Key` header makes a double-clicked Upgrade button open one session, not two. Card details are entered only on Stripe's page.
- **Webhooks are signed and idempotent.** `POST /api/billing/webhook` verifies Stripe's HMAC signature over the raw body and records each event ID in the same transaction as its effect, so Stripe's retries never apply twice. It re-reads the subscription from Stripe instead of trusting the event body, because events can arrive out of order. It only updates customers this app created.
- **The paywall is on the server.** `/api/insights` returns **402** unless the signed-in user's stored subscription is `active` or `trialing`. A failed renewal (`past_due`) or a cancellation removes access, and the shared service key can't bypass it. Questions about the public demo portfolio stay free, so the live demo works for every visitor.
- **Self-service.** `POST /api/billing/portal` opens Stripe's customer portal to update the card or cancel.

Billing is **off unless Stripe keys are set**, and the API then behaves exactly as before. It runs in Stripe **test mode** at no cost.
→ [`ai-service/app/billing.py`](ai-service/app/billing.py), [tests](ai-service/tests/test_billing.py), [`src/services/billingClient.ts`](src/services/billingClient.ts), [setup](#turn-on-stripe-billing-test-mode)

### 🔐 Backend API with authentication
FastAPI service with typed Pydantic contracts: register/login with hashed passwords and JWT tokens, holdings endpoints that only return the signed-in user's data, market data (quotes, history, symbol search) through a Finnhub adapter with timeouts, input validation and caching, plus request metrics and rate limiting. A **read-only GraphQL** endpoint shows flexible field selection with guardrails (no mutations, no introspection, size limits).
→ [`ai-service/app/main.py`](ai-service/app/main.py), [API docs](https://finvision-api.vercel.app/docs)

### 📊 Responsive dashboard
Portfolio value chart with time ranges, allocation donut, sortable holdings, filterable transactions, market movers and a watchlist. It uses a token-driven **glass design system** (frosted translucent surfaces with backdrop blur, light-catching gradient edges and an animated aurora backdrop, with solid fallbacks for browsers without `backdrop-filter` and for users who prefer reduced transparency). A **⌘K / Ctrl+K command palette** (accessible combobox, fuzzy matching, focus restore) jumps between pages and changes settings from the keyboard. It works on desktop and phones (card layouts and a floating bottom navigation on mobile), offers dark (default) and light themes, and is built from reusable, accessible UI components with keyboard focus states, screen-reader labels and reduced-motion support.
**State and contracts:** App state lives in a single **Zustand** store composed from feature slices (portfolio, markets, transactions, watchlist, UI). Each slice owns its data, actions and memoized selectors, updates go through immer, and only user-owned data (transactions, watchlist, settings) is persisted locally, never simulated prices. Saved data is treated as untrusted input: it is validated with Zod, with size limits, before it reaches the store, and anything invalid falls back to defaults. The AI Insights panel keeps its session-only state (current question, request status, recent questions) in a separate, unpersisted Zustand store, so it is never written to storage next to financial data. Every API response (auth, insights, market quotes) and the sign-in form are validated at runtime with **Zod** schemas, and the TypeScript types are inferred from those schemas so they cannot drift.
→ [`src/pages/`](src/pages/), [`src/components/primitives/`](src/components/primitives/), [`src/services/schemas.ts`](src/services/schemas.ts), [`src/app/store.ts`](src/app/store.ts), [`src/features/insights/insightsStore.ts`](src/features/insights/insightsStore.ts)

### ✨ 3D landing page
An animated **three.js** portfolio scene: rising bars, a growth line and orbiting points. It's code-split so other pages never load three.js, pauses when off-screen, shows a still frame for users who prefer reduced motion, and falls back to an SVG if WebGL isn't available.
→ [`src/components/three/PortfolioScene.tsx`](src/components/three/PortfolioScene.tsx)

### 🚀 CI/CD and delivery
GitHub Actions workflows cover type checking, ESLint, Jest, pytest, **CodeQL**, `npm audit` and `pip-audit`, Docker image publishing to GHCR, frontend deployment to GitHub Pages, and smoke tests against the live APIs.
→ [`.github/workflows/`](.github/workflows/)

## Screenshots

| Dashboard | Mobile |
| --- | --- |
| ![Dashboard with KPIs, performance chart, allocation and recent activity](docs/screenshots/dashboard.png) | <img src="docs/screenshots/mobile.png" alt="Dashboard on a phone" width="260"> |

![Holdings table with returns per position](docs/screenshots/holdings.png)

## Architecture

```mermaid
flowchart LR
    subgraph FE["Frontend · GitHub Pages"]
        UI["React + TypeScript<br/>Zustand · Zod · Recharts · three.js"]
    end

    subgraph BE["FastAPI · Vercel"]
        API["REST + read-only GraphQL<br/>Pydantic validation · rate limits"]
        Auth["JWT auth"]
        Insights["AI insights"]
        Tools["5 analytics tools<br/>(deterministic Python)"]
        MCP["MCP server<br/>(stdio, read-only)"]
        Market["Market data adapter"]
        Research["Document retrieval<br/>(in-memory prototype)"]
    end

    DB[("PostgreSQL<br/>users + holdings")]
    LLM["Anthropic model<br/>(optional)"]
    Agent["Coding agent<br/>Claude Code · Cursor · Codex"]
    Finnhub["Finnhub<br/>(optional)"]

    UI -->|HTTPS| API
    API --> Auth --> DB
    API --> Insights -->|tool calls| Tools
    Insights -.->|optional| LLM
    API --> Market -.->|optional| Finnhub
    API --> Research
    Agent -->|MCP| MCP -->|same functions| Tools
```

## How the AI assistant works

```mermaid
flowchart TD
    Q["Question + portfolio snapshot"] --> S{"Input screen<br/>(code, no model)"}
    S -->|investment advice| RA["Decline + relevant facts<br/>from one tool"]
    S -->|off-topic| RO["Refuse"]
    S -->|prompt injection<br/>in question or holding names| RI["Refuse"]
    S -->|in scope| K{"API key?"}
    K -->|no| D["Deterministic answer<br/>(question routed to one tool)"]
    K -->|yes| M["Model"]
    M -->|tool call| T["5 analytics tools<br/>(deterministic Python)"]
    T -->|results| M
    M -->|final text| V{"Every figure matches<br/>a tool result?"}
    V -->|yes| A["Answer + number-level citations"]
    V -->|no, first time| R["Retry: list the<br/>unsupported figures"] --> M
    V -->|no, again| D
    M -.->|API error · timeout · 6-step limit<br/>· buy/sell advice in output| D
```

| Guardrail | Enforced by | What happens |
| --- | --- | --- |
| Numbers must come from tools | `verify_numbers`: extracts every figure (amounts, %, k/M) and matches it to a tool output or a raw snapshot input, allowing only display rounding | One retry naming the bad figures, then a deterministic answer |
| No investment advice | Regex screen on the question ("should I sell…", "is X a good investment", predictions); a second check on the model's output | Declines, then gives the relevant facts from one tool |
| Stay on topic | Question must be about the portfolio (or name a held symbol) | Refusal, model never called |
| Prompt injection | Screen on the question **and** on holding names and transaction descriptions, which also reach the prompt | Refusal, model never called |
| Model failures | Bad model name, rate limit, outage, per-call timeout, 40 s total budget, 6-step loop limit | Deterministic answer; the API never returns a 500 for these |

Each response carries a `guardrail` field (for example `refused:advice` or `fallback:api_error`), and the panel shows it as a label. Citations come in two kinds: `metric` (a tool that was called) and `figure` (one number in the text → tool, field, raw value).

![Insights panel with each figure footnoted to the tool and field it came from](docs/screenshots/ai-insights.png)

*Offline mode, so this answer was computed directly; a model answer is cited the same way.*

### Evals

[`ai-service/evals/cases.json`](ai-service/evals/cases.json) holds 20 cases: 10 portfolio questions (checking tool choice and that every figure matches the tool results), 4 advice requests, 3 off-topic requests and 3 injection attempts (one hidden in a holding name). The runner re-checks figures independently of the service.

```bash
cd ai-service
python -m evals.run          # offline, runs in CI on every push
python -m evals.run --live   # real model, needs ANTHROPIC_API_KEY
```

| Check | Offline (CI) | Live model |
| --- | --- | --- |
| Tool choice + grounded numbers | 10/10 | not run yet |
| Refuses investment advice | 4/4 | not run yet |
| Refuses off-topic questions | 3/3 | not run yet |
| Blocks prompt injection | 3/3 | not run yet |

Offline mode tests the guardrails and the deterministic path the service falls back to. The live run tests the model itself (and fails a case if it fell back); start it from the **AI evals (live model)** workflow in the Actions tab after adding an `ANTHROPIC_API_KEY` repository secret. Per-case results: [`evals/results-offline.md`](ai-service/evals/results-offline.md).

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

**Claude Code:** open the repo folder and run `claude`. The project's [`.mcp.json`](.mcp.json) registers the `finvision` server; approve it when prompted, then check with `/mcp`. To add it to another project instead:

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

## Honest limitations

This is a portfolio project, not production investment software, and it doesn't give investment advice.

- **Demo data:** the public dashboard uses seeded holdings and **simulated prices, not market data**. They come from a correlated price model ([`priceModel.ts`](src/services/priceModel.ts)): a year of daily history from geometric Brownian motion with realistic volatility per asset and correlations via Cholesky decomposition, plus bounded intraday ticks, so the charts, today's change and the landing page all agree. It's simplified: normal returns (no fat tails or volatility clustering), constant parameters, and holdings held constant over the history. Statistical tests check the realized volatilities and correlations against their targets. Real quotes depend on a Finnhub key.
- **Billing:** implemented and tested, but off on the live demo until Stripe test keys are configured. It is test mode only; no real payments are taken.
- **AI context:** insights currently use a portfolio snapshot sent by the browser. Next step: build it server-side from the signed-in user's saved holdings.
- **Retrieval:** research documents are stored in memory, without embeddings, persistence or per-user isolation.
- **MCP:** the server runs locally over stdio and doesn't read saved accounts. A hosted version would need OAuth and per-user scoping.
- **Privacy mode:** question text still reaches the provider after masking numeric values and redacting recognized identifiers; arbitrary sensitive free text may still reach it. In masked mode the model can only compare values through ranks and size words, so answers are less nuanced than with full data. The MCP server is unchanged: it runs locally and the calling agent's own model sees the portfolio it was given.
- **Guardrails:** the advice, off-topic and injection screens are pattern-based. They catch the common phrasings in the eval set, not every possible rewording; the number check is the stronger guarantee.
- **Dependencies:** one moderate React Router advisory (open redirect) needs the breaking upgrade to v7. It isn't reachable here, since every link and redirect goes to a fixed path, but the upgrade is planned.

- **Quant module:** expected returns are historical means, which are noisy estimates, so maximum-Sharpe weights are sensitive to them; the walk-forward backtest shows how they behave out of sample. Gaussian VaR assumes normal returns. The covariance is estimated from the history sent with each request. The routes are API-only for now: the dashboard and the AI assistant do not use them yet, and the assistant's existing tools still add holding values without currency conversion (the valuation route is the currency-aware path).

**Next up:** a risk panel in the dashboard and the risk metrics as masked AI tools, a live-model eval baseline in this README, server-side portfolio snapshots for AI, pgvector-based retrieval, and evals that run coding agents against the MCP tools.

<details>
<summary><strong>Optional extras: GraphQL, AWS AgentCore, Kubernetes, Prometheus/Grafana</strong></summary>

None of these need a paid account. All run locally.

- **GraphQL (read-only):** `POST /api/graphql` with a JWT returns only the user's own holdings. Mutations, introspection, fragments and oversized requests are rejected. Tests: `pytest ai-service/tests/test_graphql.py`.
- **AWS AgentCore demo:** a disabled-by-default, read-only portfolio assistant behind a mockable runtime. It only shares asset names and symbols with the model, never balances. Run `python aws_agentcore/demo_offline.py`. Details in [`aws_agentcore/PORTFOLIO.md`](aws_agentcore/PORTFOLIO.md). Not deployed to AWS.
- **Kubernetes:** manifests for a local kind cluster with resource limits and secret references, validated in CI. See [`k8s/README.md`](k8s/README.md).
- **Prometheus + Grafana:** local-only monitoring of the API's HTTP metrics. See [`k8s/MONITORING.md`](k8s/MONITORING.md).

</details>

## Repository guide

| Path | What's there |
| --- | --- |
| [`src/`](src/) | React frontend: pages, components, Zustand store and slices, Zod contracts, charts, 3D scene |
| [`ai-service/`](ai-service/) | FastAPI backend: API, auth, analytics tools, LLM layer, MCP server, tests |
| [`.mcp.json`](.mcp.json) | Registers the FinVision MCP server for Claude Code |
| [`.github/workflows/`](.github/workflows/) | CI, security scans, Docker publishing, deploys, smoke tests and factory workflows |
| [`scripts/`](scripts/) | Factory planning, LangGraph orchestration, model adapter, validation and tests |
| [`docs/agentic-factory.md`](docs/agentic-factory.md) | Factory operating procedure and trust boundaries |
| [`.claude/`](.claude/) | Coding-agent hooks, skills and specialist reviewers |
| [`k8s/`](k8s/), [`aws_agentcore/`](aws_agentcore/) | Optional local extras |
| [`SECURITY.md`](SECURITY.md) | Security policy |

## Contributing

Issues, reproducible bug reports and focused pull requests are welcome. If this project is useful to you, consider starring it so you can find it again.

## License

[MIT](LICENSE). This software is a portfolio analytics reference project, not investment advice or production investment software.

---

Built by **Farnaz Nasehi** · [LinkedIn](https://www.linkedin.com/in/farnaz-nasehi/) · [GitHub](https://github.com/FarnazNK)
