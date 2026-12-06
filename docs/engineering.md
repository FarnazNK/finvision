# Engineering architecture and implementation evidence

[Back to FinVision](../README.md)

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

[Planning workflow](https://github.com/FarnazNK/finvision/actions/workflows/factory-plan.yml) · [Implementation workflow](https://github.com/FarnazNK/finvision/actions/workflows/factory-implementation.yml) · [Operating procedure](agentic-factory.md) · [Orchestrator](../scripts/factory_orchestrator.py) · [LangGraph implementation](../scripts/factory_graph.py) · [Validation checks](../scripts/factory_checks.py) · [Factory tests](../scripts/test_factory_orchestrator.py)

## AI Harness — Claude Code, MCP, skills and hooks

The repository ships its own coding-agent setup, so an agent keeps the product's guarantees without being reminded:

| Piece | What it does |
| --- | --- |
| [`CLAUDE.md`](../CLAUDE.md) | Commands, layout and the rules: the model never calculates, never sees customer figures, never gives advice |
| [Hooks](../.claude/settings.json) ([pre-edit](../.claude/hooks/protect_paths.py), [post-edit](../.claude/hooks/check_file.py)) | Before an edit: block writes to `.env` files, keys and `package-lock.json`. After an edit: syntax-check Python and run ESLint on TypeScript, handing any errors back to the agent |
| [`.mcp.json`](../.mcp.json) | The FinVision MCP server, so the agent can call the real analytics tools while it works |
| [`privacy-reviewer`](../.claude/agents/privacy-reviewer.md) subagent | Read-only review for customer data reaching the model, logs or the client, plus billing and validation checks |
| [`quant-reviewer`](../.claude/agents/quant-reviewer.md) subagent | Read-only review of financial and statistical correctness in analytics and the price model |
| [AI review workflow](../.github/workflows/ai-review.yml) | Runs both reviewer subagents on every pull request that touches the API, analytics or frontend state, and posts their findings as PR comments (needs an `ANTHROPIC_API_KEY` repository secret) |
| [`add-analytics-tool`](../.claude/skills/add-analytics-tool/SKILL.md) skill | Adds a tool across all six places it touches: calculation, assistant, fallback, privacy masking, MCP and tests |
| [`add-eval-case`](../.claude/skills/add-eval-case/SKILL.md) skill | Adds grounded or refusal cases to the assistant eval set |

The setup is tested ([`ai-service/tests/test_claude_setup.py`](../ai-service/tests/test_claude_setup.py)): the hooks block and allow the right files, catch real Python and ESLint errors, and fail open on bad input; every subagent is read-only.

## Resume claims → evidence

| Claim | Inspect the implementation or test |
| --- | --- |
| Agentic software factory (partial live demonstration) | [Workflow run #4](https://github.com/FarnazNK/finvision/actions/runs/47464652043), [manual PR #82](https://github.com/FarnazNK/finvision/pull/82), [graph](../scripts/factory_graph.py); automatic PR creation blocked, full green run pending |
| Claude Code harness, skills, hooks and reviewer subagents | [Project rules](../CLAUDE.md), [settings](../.claude/settings.json), [agents](../.claude/agents/), [skills](../.claude/skills/), [harness tests](../ai-service/tests/test_claude_setup.py) |
| MCP tools with deterministic portfolio analytics | [Configuration](../.mcp.json), [server](../ai-service/app/mcp_server.py), [MCP tests](../ai-service/tests/test_mcp_server.py) |
| Stripe subscriptions, signed/idempotent webhook and server-side entitlement | [Billing implementation](../ai-service/app/billing.py), [billing tests](../ai-service/tests/test_billing.py), [test-mode setup](setup.md#turn-on-stripe-billing-test-mode) |
| 38 → 0 customer figures in the documented comparison | [Masking implementation](../ai-service/app/privacy.py), [zero-leak regression test](../ai-service/tests/test_privacy.py); the test verifies no matching fixture values in captured model requests, not a universal privacy guarantee |
| 361 tests (documented snapshot: 119 frontend + 242 backend) | [CI runs](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml), [frontend tests](../src/), [backend tests](../ai-service/tests/); counts may change |
| Covariance estimation, Markowitz optimization, risk measurement and out-of-sample backtesting | [Risk engine](../ai-service/app/risk_engine.py), [optimizer](../ai-service/app/portfolio_optimizer.py), [backtesting](../ai-service/app/risk_backtesting.py), [FX valuation](../ai-service/app/fx_valuation.py), [validation tests](../ai-service/tests/test_portfolio_optimizer.py) |
| 20/20 offline assistant evals | [Committed results](../ai-service/evals/results-offline.md), [cases](../ai-service/evals/cases.json); deterministic fallback, not a live-model benchmark |
| Automated AI PR review | [Workflow](../.github/workflows/ai-review.yml); requires a configured Anthropic key; no verified bot review comment linked |

## FinVision Pro: Stripe subscription billing
AI insights cost money per question, so they're a paid **Pro** feature. The browser never decides who is on Pro:
- **Checkout is created on the server.** `POST /api/billing/checkout` creates (or reuses) the user's Stripe customer and a subscription Checkout Session. The price and the redirect URLs come from server config, so the client can't change what it pays or where it's sent. An `Idempotency-Key` header makes a double-clicked Upgrade button open one session, not two. Card details are entered only on Stripe's page.
- **Webhooks are signed and idempotent.** `POST /api/billing/webhook` verifies Stripe's HMAC signature over the raw body and records each event ID in the same transaction as its effect, so Stripe's retries never apply twice. It re-reads the subscription from Stripe instead of trusting the event body, because events can arrive out of order. It only updates customers this app created.
- **The paywall is on the server.** `/api/insights` returns **402** unless the signed-in user's stored subscription is `active` or `trialing`. A failed renewal (`past_due`) or a cancellation removes access, and the shared service key can't bypass it. Questions about the public demo portfolio stay free, so the live demo works for every visitor.
- **Self-service.** `POST /api/billing/portal` opens Stripe's customer portal to update the card or cancel.

Billing is **off unless Stripe keys are set**, and the API then behaves exactly as before. It runs in Stripe **test mode** at no cost.
→ [`ai-service/app/billing.py`](../ai-service/app/billing.py), [tests](../ai-service/tests/test_billing.py), [`src/services/billingClient.ts`](../src/services/billingClient.ts), [setup](setup.md#turn-on-stripe-billing-test-mode)

## Backend API with authentication
FastAPI service with typed Pydantic contracts: register/login with hashed passwords and JWT tokens, holdings endpoints that only return the signed-in user's data, market data (quotes, history, symbol search) through a Finnhub adapter with timeouts, input validation and caching, plus request metrics and rate limiting. A **read-only GraphQL** endpoint shows flexible field selection with guardrails (no mutations, no introspection, size limits).
→ [`ai-service/app/main.py`](../ai-service/app/main.py), [API docs](https://finvision-api.vercel.app/docs)

## Responsive dashboard
Portfolio value chart with time ranges, allocation donut, sortable holdings, filterable transactions, market movers and a watchlist. It uses a token-driven **glass design system** (frosted translucent surfaces with backdrop blur, light-catching gradient edges and an animated aurora backdrop, with solid fallbacks for browsers without `backdrop-filter` and for users who prefer reduced transparency). A **⌘K / Ctrl+K command palette** (accessible combobox, fuzzy matching, focus restore) jumps between pages and changes settings from the keyboard. It works on desktop and phones (card layouts and a floating bottom navigation on mobile), offers dark (default) and light themes, and is built from reusable, accessible UI components with keyboard focus states, screen-reader labels and reduced-motion support.
**State and contracts:** App state lives in a single **Zustand** store composed from feature slices (portfolio, markets, transactions, watchlist, UI). Each slice owns its data, actions and memoized selectors, updates go through immer, and only user-owned data (transactions, watchlist, settings) is persisted locally, never simulated prices. Saved data is treated as untrusted input: it is validated with Zod, with size limits, before it reaches the store, and anything invalid falls back to defaults. The AI Insights panel keeps its session-only state (current question, request status, recent questions) in a separate, unpersisted Zustand store, so it is never written to storage next to financial data. Every API response (auth, insights, market quotes) and the sign-in form are validated at runtime with **Zod** schemas, and the TypeScript types are inferred from those schemas so they cannot drift.
→ [`src/pages/`](../src/pages/), [`src/components/primitives/`](../src/components/primitives/), [`src/services/schemas.ts`](../src/services/schemas.ts), [`src/app/store.ts`](../src/app/store.ts), [`src/features/insights/insightsStore.ts`](../src/features/insights/insightsStore.ts)

## 3D landing page
An animated **three.js** portfolio scene: rising bars, a growth line and orbiting points. It's code-split so other pages never load three.js, pauses when off-screen, shows a still frame for users who prefer reduced motion, and falls back to an SVG if WebGL isn't available.
→ [`src/components/three/PortfolioScene.tsx`](../src/components/three/PortfolioScene.tsx)

## CI/CD and delivery
GitHub Actions workflows cover type checking, ESLint, Jest, pytest, **CodeQL**, `npm audit` and `pip-audit`, Docker image publishing to GHCR, frontend deployment to GitHub Pages, and smoke tests against the live APIs.
→ [`.github/workflows/`](../.github/workflows/)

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
