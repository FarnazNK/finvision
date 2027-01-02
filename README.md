# FinVision

**An applied AI app where the model investigates, quotes, and drafts — and code checks its numbers, quotes, and plans before you see them.**

Using real cash-flow planning as the test bed (foreign-currency bills checked against a Canadian dollar budget), FinVision shows how to ship LLM agents safely: **multi-step tool calling, deterministic verification, on-device privacy, production guardrails, and honest evals.**

**Python · FastAPI · React · TypeScript · PostgreSQL · Cloudflare Workers AI · Docker · GitHub Actions · kdb+/q**

[![CI](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml)

[Live demo](https://farnaznk.github.io/finvision/) · [API docs](https://finvision-api.vercel.app/docs) · [Payables automation](docs/payables-automation.md)

---

## Payables automation (n8n + Slack + Monday.com)

An agent reviews a list of invoices, asks a named owner in Slack, and creates a Monday.com task only after they approve. If nobody answers in 24 hours, nothing is created. If a step fails, Slack gets an alert.

[![The payables workflow in n8n: invoices received, agent review, Slack approval, Monday.com task](docs/screenshots/n8n-payables.png)](docs/payables-automation.md)

Optional and self-hosted, separate from the live demo. Tested in real n8n with stand-ins for Slack and Monday.com, not yet with live accounts. [How it works and how to run it](docs/payables-automation.md) · [Workflow file](automation/n8n/payables-review.json)

## Core AI design

Most LLM demos display whatever the model writes. FinVision treats the model as **untrusted**:

- **Zero LLM math.** Cash-flow, fee, and exchange-rate calculations run in deterministic code using Bank of Canada rates.
- **Verbatim quote checks.** Cited contract terms must match the source document word for word, or the output is rejected.
- **Enforced document precedence.** A newer signed contract overrides an older email in code — the model cannot argue around it.
- **Tested action plans.** Candidate payment changes are run through the calculator; any plan that still leaves a bill uncovered is rejected.
- **Privacy by architecture.** Invoice photos are read locally in the browser with no uploads, and user-entered bills are never sent to the AI.
- **Safe failure modes.** Daily caps, input guardrails, a circuit breaker, and a kill switch protect the backend. When AI is unavailable, the page says so, and fixed rules take over the search for a way out.

## What it does

- **Agentic RAG:** the AI agent decides what to search, which papers to read, and what to test in the calculator, then answers with a quote that code checks. It uses keyword search over six example papers, with no embeddings or vector database.
- **Find a way out:** when a bill leaves a shortfall, searches conflicting contracts and emails for an allowed payment change, verifies the new balance in code, and drafts an email for human approval (never sends anything).
- **Audit trail:** records every agent step, every rejection with its reason, and who approved or rejected the plan. Saved in the visitor's browser and downloadable.
- **On-device invoice reader:** extracts invoice fields from photos and scans directly in the browser.
- **Cash-flow calculator & currency risk:** checks foreign bills against a CAD budget across 18 currencies, with Python and kdb+/q cross-checks.

## How it works

```mermaid
flowchart LR
    A["Bills & contracts"] --> B["AI agent<br/>(search · read · test)"]
    B --> C["Code verification<br/>(exact quote · precedence · math)"]
    C -->|Rejected| B
    C -->|Accepted| D["Human approves<br/>(never auto-sends)"]
```

1. **Enter** bills manually, from a list, or from a photo read locally in the browser.
2. **Calculate** in deterministic code using Bank of Canada rates to find the first shortfall.
3. **Investigate** on the example company with the AI agent searching papers, reading contracts, and testing candidate plans.
4. **Verify** exact quotes, numbers, document order, and the resulting balance in code. Anything that fails is rejected.
5. **Approve or reject** the plan, cost, quote, and draft email under your name. Nothing is sent or moved automatically.

Deep dive: [how the AI works](docs/financial-ai.md) · [agent reliability](docs/financial-agent-reliability.md).

## Verified results

| Check | Result |
| --- | --- |
| Live AI answers to currency questions | 31 of 35 (Dec 29, 2026) |
| Live multi-step agent questions, including conflicting contracts and tricks | 25 of 30, not passed: one answer was wrong in a way that blocks a release (Jan 1, 2027) |
| Invoice OCR fields (read correctly or left blank when unclear) | 48 of 48 (12 made-up invoices) |
| Frontend tests | 145 passed |
| Backend tests | 516 passed |
| Browser tests across six screen sizes | Passed |
| Python vs. kdb+/q FX cross-check | 6 of 6 |

The multi-step agent has its own release test: 30 real questions, including conflicting contracts and trick questions. It needs 80%, and one unsafe answer fails it. It runs on the live site after each agent change, and before release when the repository has the AI keys. After a merge it waits until the site reports the new commit, so it never scores the old release. Answers that code wrote because the AI did not finish are counted separately from the agent's own. [CI runs](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml) · [Live AI scores](https://github.com/FarnazNK/finvision/actions/workflows/live-ai-scores.yml) · [Agent release test](https://github.com/FarnazNK/finvision/actions/workflows/agent-release-test.yml)

## Key files

| Area | Path |
| --- | --- |
| Multi-step agent loop | [`ai-service/app/way_out.py`](ai-service/app/way_out.py) |
| Agent runner & answer checks | [`src/features/wayout/agent.ts`](src/features/wayout/agent.ts) · [`answer.ts`](src/features/wayout/answer.ts) |
| Quote & plan verification | [`src/features/wayout/plan.ts`](src/features/wayout/plan.ts) · [tests](src/features/wayout/plan.test.ts) |
| Guardrails & privacy | [`ai-service/app/guardrails.py`](ai-service/app/guardrails.py) · [`privacy.py`](ai-service/app/privacy.py) |
| Agent release test | [`ai-service/evals/agent_gate.py`](ai-service/evals/agent_gate.py) · [questions](ai-service/evals/agent_cases.json) |
| MCP client sessions (one client each, figures hidden) | [`ai-service/app/client_session.py`](ai-service/app/client_session.py) |
| Audit trail | [`src/features/audit/audit.ts`](src/features/audit/audit.ts) |
| Usage caps & circuit breaker | [`ai-service/app/usage_limits.py`](ai-service/app/usage_limits.py) · [`circuit_breaker.py`](ai-service/app/circuit_breaker.py) |
| Risk engine & kdb+/q cross-check | [`ai-service/app/risk_engine.py`](ai-service/app/risk_engine.py) · [kdb+/q exercise](docs/kdb-fx-exercise.md) |

## Quick start

Requires Docker. No AI key needed — runs with deterministic fallbacks out of the box.

```bash
git clone https://github.com/FarnazNK/finvision.git
cd finvision
docker compose up --build
```

Open [localhost:8080](http://localhost:8080). Without Docker: [setup guide](docs/setup.md).

## Next

- Plans that combine two payment changes
- Saved accounts across devices and daily shortfall alerts

## Docs

[How the AI works](docs/financial-ai.md) · [Agent reliability](docs/financial-agent-reliability.md) · [Monitoring](docs/system-monitoring.md) · [Setup](docs/setup.md) · [Limitations](docs/limitations.md) · [MIT license](LICENSE)

---

*Not financial advice. Exchange rates are daily and exclude bank fees.*
