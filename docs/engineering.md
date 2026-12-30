# Engineering architecture and implementation evidence

[Back to FinVision](../README.md)

## AI Harness — Claude Code, MCP, skills and hooks

The repository ships its own coding-agent setup, so an agent keeps the product's guarantees without being reminded:

| Piece | What it does |
| --- | --- |
| [`CLAUDE.md`](../CLAUDE.md) | Commands, layout and the rules: code calculates and decides, visitors' bills never reach the model, and nobody gets investment advice |
| [Roles](agents/roles.md), [skills catalog](../SKILLS.md), [tool catalog](../TOOLS.md), [hooks guide](agents/hooks.md) | On-demand references for the existing agent harness |
| [Hooks](../.claude/settings.json) ([edits](../.claude/hooks/protect_paths.py), [commands](../.claude/hooks/guard_bash.py), [checks](../.claude/hooks/check_file.py)) | Before an edit: block `.env` files, keys and `package-lock.json`. Before a command: block commits and pushes to `main`, forced pushes, merges and deployments. After an edit: check Python, TypeScript and Markdown links, and hand any errors back to the agent |
| [`.mcp.json`](../.mcp.json) | The FinVision MCP server, so the agent can call the real analytics tools while it works |
| [`privacy-reviewer`](../.claude/agents/privacy-reviewer.md) subagent | Review-only by instruction for customer data reaching the model, logs or the client, plus validation checks |
| [`quant-reviewer`](../.claude/agents/quant-reviewer.md) subagent | Review-only by instruction for financial and statistical correctness in calculations, the cash-flow forecast and the price model |
| [AI review workflow](../.github/workflows/ai-review.yml) | Optional paid review, disabled by default. Only non-draft PRs touching the workflow's configured API, evaluation or frontend paths and explicitly labelled `paid-ai-review` are eligible; actual model review requires an `ANTHROPIC_API_KEY` repository secret. Runs privacy review and, for relevant calculation changes, quantitative review; posts findings as PR comments. Leave disabled for free-first operation. |
| [`add-analytics-tool`](../.claude/skills/add-analytics-tool/SKILL.md) skill | Adds a tool across all six places it touches: calculation, assistant, fallback, privacy masking, MCP and tests |
| [`add-eval-case`](../.claude/skills/add-eval-case/SKILL.md) skill | Adds grounded or refusal cases to the assistant eval set |
| [`change-agent-loop`](../.claude/skills/change-agent-loop/SKILL.md) skill | Changes the Calculator agent on the server and in the browser together, with its limits and checks intact |
| [`prepare-pr`](../.claude/skills/prepare-pr/SKILL.md) skill | Runs the checks that match a change and opens a draft with the release review |
| [`sync-docs`](../.claude/skills/sync-docs/SKILL.md) skill | Keeps Markdown files in line with the code |

The setup is tested ([`ai-service/tests/test_claude_setup.py`](../ai-service/tests/test_claude_setup.py)): the hooks block and allow the right files and commands, catch real Python and ESLint errors, and let unreadable input through. The same tests check every Markdown link, API route and `FINVISION_*` setting named in the docs. Reviewers omit direct edit tools and are instructed not to modify files, but retain Bash locally for inspection and tests; this is not enforced filesystem isolation.

A separate [Code Mode proposal](code-mode-proposal.md) is design-only and not part of the agent instructions.

## CI review boundaries

The optional [AI review workflow](../.github/workflows/ai-review.yml) supplies a narrower `--allowedTools` list to Claude Code: Bash patterns for `git diff`, `git log`, `git show`, `gh pr comment`, `gh pr diff` and `gh pr view`, alongside read/search, subagent and inline-comment tools. Repository contents permission is read-only; PR comments are intentional writes. This narrows the pre-approved command surface compared with local reviewers, but is not proof of filesystem isolation or a deny-all policy. Git diff/log/show accept options such as `--output` that can write locally; dropping only git diff would not close that class of gap. The workflow uses an ephemeral runner and instructs reviewers not to edit or push. A stricter future design should constrain arguments or use fixed read-only wrappers and test enforcement before claiming a sandbox. No paid review is required for normal CI.

## Resume claims → evidence

| Claim | Inspect the implementation or test |
| --- | --- |
| Claude Code harness, skills, hooks and reviewer subagents | [Project rules](../CLAUDE.md), [settings](../.claude/settings.json), [agents](../.claude/agents/), [skills](../.claude/skills/), [harness tests](../ai-service/tests/test_claude_setup.py) |
| MCP tools with deterministic portfolio analytics | [Configuration](../.mcp.json), [server](../ai-service/app/mcp_server.py), [MCP tests](../ai-service/tests/test_mcp_server.py) |
| Bounded multi-step agent whose plans and answers are checked by code | [Server](../ai-service/app/way_out.py), [browser](../src/features/wayout/agent.ts), [agent tests](../ai-service/tests/test_way_out.py), [check tests](../src/features/wayout/plan.test.ts), [known gaps](financial-agent-reliability.md#what-is-not-proven) |
| 38 → 0 customer figures sent by the portfolio assistant in the documented comparison | [Masking implementation](../ai-service/app/privacy.py), [zero-leak regression test](../ai-service/tests/test_privacy.py); the test verifies no matching fixture values in captured model requests, not a universal privacy guarantee |
| 689 tests on December 30, 2026 (119 frontend + 570 backend) | [CI runs](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml), [frontend tests](../src/), [backend tests](../ai-service/tests/); counts may change |
| Covariance estimation, Markowitz optimization, risk measurement and out-of-sample backtesting | [Risk engine](../ai-service/app/risk_engine.py), [optimizer](../ai-service/app/portfolio_optimizer.py), [backtesting](../ai-service/app/risk_backtesting.py), [FX valuation](../ai-service/app/fx_valuation.py), [validation tests](../ai-service/tests/test_portfolio_optimizer.py) |
| 20/20 offline assistant evals | [Committed results](../ai-service/evals/results-offline.md), [cases](../ai-service/evals/cases.json); deterministic fallback, not a live-model benchmark |
| Automated AI PR review | [Workflow](../.github/workflows/ai-review.yml); optional paid opt-in; requires the `paid-ai-review` label and an Anthropic key; no verified bot review comment linked |

## Backend API
FastAPI service with typed Pydantic contracts, input limits, rate limiting and request metrics. There are no accounts, and no visitor's bills, questions or answers are stored.
→ [`ai-service/app/main.py`](../ai-service/app/main.py), [API docs](https://finvision-api.vercel.app/docs)

## Web app
Pages share one set of theme tokens, light and dark, and work on desktop and phones. A **Ctrl+K command palette** moves between pages from the keyboard. Interface settings live in a small **Zustand** store. Bills and papers live in [`WorkbookContext`](../src/features/ledger/WorkbookContext.tsx). Both are saved only in the browser and checked with **Zod** before use, as are API responses.
→ [`src/pages/`](../src/pages/), [`src/services/schemas.ts`](../src/services/schemas.ts), [`src/app/store.ts`](../src/app/store.ts)

## CI/CD and delivery
GitHub Actions workflows cover type checking, ESLint, Jest, pytest, **CodeQL**, `npm audit` and `pip-audit`, Docker image publishing to GHCR, frontend deployment to GitHub Pages, and smoke tests against the live APIs.
→ [`.github/workflows/`](../.github/workflows/)

## Architecture

```mermaid
flowchart LR
    subgraph FE["Frontend · GitHub Pages"]
        UI["React + TypeScript<br/>Zustand · Zod"]
        Check["Calculator, plan and<br/>answer checks"]
    end

    subgraph BE["FastAPI · Vercel"]
        API["REST<br/>Pydantic validation · rate limits"]
        Agent1["Calculator agent<br/>(next step)"]
        Insights["Currency and portfolio<br/>questions"]
        Tools["5 analytics tools<br/>(deterministic Python)"]
        MCP["MCP server<br/>(stdio, read-only)"]
        Market["Market data adapter"]
    end

    DB[("PostgreSQL<br/>published rates + usage counts")]
    LLM["Cloudflare Workers AI<br/>(optional)"]
    Agent["Coding agent<br/>Claude Code · Cursor · Codex"]
    Finnhub["Finnhub<br/>(optional)"]

    UI -->|HTTPS| API
    API --> DB
    UI --> Check
    API --> Agent1 -.->|optional| LLM
    API --> Insights -->|tool calls| Tools
    Insights -.->|optional| LLM
    API --> Market -.->|optional| Finnhub
    Agent -->|MCP| MCP -->|same functions| Tools
```
