# Engineering architecture and implementation evidence

[Back to FinVision](../README.md)

## AI Harness — Claude Code, MCP, skills and hooks

The repository ships its own coding-agent setup, so an agent keeps the product's guarantees without being reminded:

| Piece | What it does |
| --- | --- |
| [`CLAUDE.md`](../CLAUDE.md) | Commands, layout and the rules: the model never calculates, never sees customer figures, never gives advice |
| [Roles](agents/roles.md), [skills catalog](../SKILLS.md), [tool catalog](../TOOLS.md) | On-demand references for the existing agent harness |
| [Hooks](../.claude/settings.json) ([pre-edit](../.claude/hooks/protect_paths.py), [post-edit](../.claude/hooks/check_file.py)) | Before an edit: block writes to `.env` files, keys and `package-lock.json`. After an edit: syntax-check Python and run ESLint on TypeScript, handing any errors back to the agent |
| [`.mcp.json`](../.mcp.json) | The FinVision MCP server, so the agent can call the real analytics tools while it works |
| [`privacy-reviewer`](../.claude/agents/privacy-reviewer.md) subagent | Review-only by instruction for customer data reaching the model, logs or the client, plus billing and validation checks |
| [`quant-reviewer`](../.claude/agents/quant-reviewer.md) subagent | Review-only by instruction for financial and statistical correctness in analytics and the price model |
| [AI review workflow](../.github/workflows/ai-review.yml) | Optional paid review, disabled by default. Only non-draft PRs touching the workflow's configured API, evaluation or frontend paths and explicitly labelled `paid-ai-review` are eligible; actual model review requires an `ANTHROPIC_API_KEY` repository secret. Runs privacy review and, for relevant calculation changes, quantitative review; posts findings as PR comments. Leave disabled for free-first operation. |
| [`add-analytics-tool`](../.claude/skills/add-analytics-tool/SKILL.md) skill | Adds a tool across all six places it touches: calculation, assistant, fallback, privacy masking, MCP and tests |
| [`add-eval-case`](../.claude/skills/add-eval-case/SKILL.md) skill | Adds grounded or refusal cases to the assistant eval set |

The setup is tested ([`ai-service/tests/test_claude_setup.py`](../ai-service/tests/test_claude_setup.py)): the hooks block and allow the right files, catch real Python and ESLint errors, and fail open on bad input. Reviewers omit direct edit tools and are instructed not to modify files, but retain Bash locally for inspection and tests; this is not enforced filesystem isolation.

A separate [Code Mode proposal](code-mode-proposal.md) is design-only and not part of the agent instructions.

## CI review boundaries

The optional [AI review workflow](../.github/workflows/ai-review.yml) supplies a narrower `--allowedTools` list to Claude Code: Bash patterns for `git diff`, `git log`, `git show`, `gh pr comment`, `gh pr diff` and `gh pr view`, alongside read/search, subagent and inline-comment tools. Repository contents permission is read-only; PR comments are intentional writes. This narrows the pre-approved command surface compared with local reviewers, but is not proof of filesystem isolation or a deny-all policy. Git diff/log/show accept options such as `--output` that can write locally; dropping only git diff would not close that class of gap. The workflow uses an ephemeral runner and instructs reviewers not to edit or push. A stricter future design should constrain arguments or use fixed read-only wrappers and test enforcement before claiming a sandbox. No paid review is required for normal CI.

## Resume claims → evidence

| Claim | Inspect the implementation or test |
| --- | --- |
| Claude Code harness, skills, hooks and reviewer subagents | [Project rules](../CLAUDE.md), [settings](../.claude/settings.json), [agents](../.claude/agents/), [skills](../.claude/skills/), [harness tests](../ai-service/tests/test_claude_setup.py) |
| MCP tools with deterministic portfolio analytics | [Configuration](../.mcp.json), [server](../ai-service/app/mcp_server.py), [MCP tests](../ai-service/tests/test_mcp_server.py) |
| Stripe subscriptions, signed/idempotent webhook and server-side entitlement | [Billing implementation](../ai-service/app/billing.py), [billing tests](../ai-service/tests/test_billing.py), [test-mode setup](setup.md#turn-on-stripe-billing-test-mode) |
| 38 → 0 customer figures in the documented comparison | [Masking implementation](../ai-service/app/privacy.py), [zero-leak regression test](../ai-service/tests/test_privacy.py); the test verifies no matching fixture values in captured model requests, not a universal privacy guarantee |
| 361 tests (documented snapshot: 119 frontend + 242 backend) | [CI runs](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml), [frontend tests](../src/), [backend tests](../ai-service/tests/); counts may change |
| Covariance estimation, Markowitz optimization, risk measurement and out-of-sample backtesting | [Risk engine](../ai-service/app/risk_engine.py), [optimizer](../ai-service/app/portfolio_optimizer.py), [backtesting](../ai-service/app/risk_backtesting.py), [FX valuation](../ai-service/app/fx_valuation.py), [validation tests](../ai-service/tests/test_portfolio_optimizer.py) |
| 20/20 offline assistant evals | [Committed results](../ai-service/evals/results-offline.md), [cases](../ai-service/evals/cases.json); deterministic fallback, not a live-model benchmark |
| Automated AI PR review | [Workflow](../.github/workflows/ai-review.yml); optional paid opt-in; requires the `paid-ai-review` label and an Anthropic key; no verified bot review comment linked |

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
