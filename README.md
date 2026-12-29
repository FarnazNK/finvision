# FinVision

**Know before a foreign bill leaves you short, and what to do about it.**

FinVision is a cash-flow and currency-risk calculator. It checks bills in 18 currencies against your Canadian dollar budget, using real Bank of Canada rates.

- **Calculator:** add bills and customer payments, by hand or from a photo. See which bill leaves you short, when, and by how much.
- **Find a way out:** when you are short, an AI agent reads contracts and emails and proposes one change they allow. Code checks every plan.
- **Bills & Terms:** repeating bills, mark as paid, and what you agreed with each company. Saved in your browser only.
- **Currency risk:** see how far 18 currencies have fallen, climbed and swung, and check the figures in kdb+/q.
- **Quant Lab:** test a mix of investments with trading costs.

**[Open the live site](https://farnaznk.github.io/finvision/)** · [Quant Lab](https://farnaznk.github.io/finvision/portfolio-lab) · [API](https://finvision-api.vercel.app/docs) · [How it works](#how-it-works)

[![CI](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml)
[![Security](https://github.com/FarnazNK/finvision/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/security.yml)
[![Deploy](https://github.com/FarnazNK/finvision/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/pages.yml)
[![MIT License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[![The calculator showing that payroll leaves the example business short](docs/screenshots/calculator.png)](https://farnaznk.github.io/finvision/)

## LLMOps & Reliability

| Area | What is in place | Code |
| --- | --- | --- |
| **Evals / CI** | 40 questions against the live AI every week; offline evals and tests on every change | [Live evals](ai-service/evals/live.py) · [Weekly run](.github/workflows/live-ai-scores.yml) · [CI](.github/workflows/ci.yml) |
| **Tracing / Audit** | Request timing and errors, daily AI calls and tokens, and the steps each agent took; no question text is saved | [Request metrics](ai-service/app/request_telemetry.py) · [AI usage](ai-service/app/usage_limits.py) · [Agent steps](ai-service/app/risk_team.py) |
| **Cost & Rate Limits** | 280 AI calls a day and 30 requests a minute per visitor, shared by all servers through PostgreSQL | [Limits](ai-service/app/usage_limits.py) · [Tests](ai-service/tests/test_usage_limits.py) |
| **Guardrails & Security** | Blocks advice and prompt injection, hides amounts from the AI, keeps invoices in the browser, and checks every number | [Guardrails](ai-service/app/guardrails.py) · [Privacy](ai-service/app/privacy.py) · [Invoice questions](src/features/invoices/agent.ts) · [Security scans](.github/workflows/security.yml) |
| **SLOs, Alerts & On-call** | Public goals for errors, speed and data age; an hourly check opens an issue and emails the owner, with a guide for each problem | [Goals](ai-service/app/slo.py) · [Alert job](ops/check_alerts.py) · [On-call guide](docs/on-call.md) |
| **Release Review** | Every change is reviewed for AI, privacy, security, architecture and risk; the check sets the risk from the files changed, and a release gate runs five safety checks | [Gate](ai-service/evals/release_gate.py) · [Review and risks](docs/release-review.md) · [Check](ops/release_review.py) · [Template](.github/pull_request_template.md) |
| **Fallback / Kill Switch** | Code answers if the AI fails or hits its limit; a circuit breaker pauses a failing model for a minute; `FINVISION_LLM_PROVIDER=deterministic` turns AI off | [Circuit breaker](ai-service/app/circuit_breaker.py) · [Fallback](ai-service/app/currency_risk_agent.py) · [Model client](ai-service/app/cloudflare_ai.py) |

## What you can do

| Page | What it does | Data |
| --- | --- | --- |
| **[Calculator](https://farnaznk.github.io/finvision/)** | Finds the first bill you could not cover, then tests a late customer or a rate rise. Reads photos and scans on your device | Real daily rates from the Bank of Canada, 18 currencies |
| **[Bills & Terms](https://farnaznk.github.io/finvision/bills)** | Bills, customer payments, contracts and emails, with mark as paid and undo | What you enter; saved in your browser |
| **[Currency risk](https://farnaznk.github.io/finvision/currency-risk)** | Drop, rise and volatility for 18 currencies, and a kdb+/q cross-check | Real daily rates from the Bank of Canada |
| **[Market Explorer](https://farnaznk.github.io/finvision/markets)** | Charts exchange rates and government bond yields, and shows stock prices if you turn them on | Real published data; stock prices come from a TradingView display |
| **[Quant Lab](https://farnaznk.github.io/finvision/portfolio-lab)** | Tests a portfolio mix with trading costs, and shows currency results checked in kdb+/q | Simulated stock prices; real rates for the kdb+/q check |
| **[System Health](https://farnaznk.github.io/finvision/system-health)** | Shows speed, errors, daily AI use and when each dataset was last updated | Live measurements from this site |

No sign-in is needed. Personal accounts are turned off.

## The calculator

Enter your balance, bills and customer payments, or load the example. The page says “Covered”, or how much you would be short, on which date, and which bill causes it. Then test a customer paying late, a rise in exchange rates, or both.

- **Photos and scans:** [PP-OCRv6 small](https://github.com/PaddlePaddle/PaddleOCR), an open model by the PaddleOCR team (Apache-2.0), reads them in your browser. The picture is never uploaded. The first one downloads the model and its runtime, about 60 MB in all.
- **You confirm everything.** The document is shown beside what was read. If a date or currency could mean two things, the field stays blank and the page asks.
- **English and French labels**, and numbers such as `1,234.56` and `1 234,56`.
- **Lists:** CSV columns `reference,type,amount,currency,due_date`. Use `bill` or `receipt` for the type, and dates like `2027-01-20`.
- **Bills are paid first** when a bill and a customer payment fall on the same day.

On 12 made-up messy invoices (photos, crooked and sideways scans, French, faded and stained), all 48 fields came out right or were correctly left blank. The reader was built with these invoices in view, so expect lower accuracy on real ones.

[Forecast](src/features/shortfall/forecast.ts) · [Image reader](src/features/invoices/readImage.ts) · [Finding the fields](src/features/invoices/invoiceFields.ts) · [Tests](src/features/invoices/invoiceFields.test.ts)

## How it works

In every tool, code does the maths. The AI only helps match a question to the right calculation or facts.

### Find a way out

```mermaid
flowchart TD
    S["The calculator finds a shortfall"] --> A["AI picks one step"]
    A --> T["List items, search papers, read a paper, or test a plan"]
    T --> C{"Code checks the plan"}
    C -- "Rejected, with the reason" --> A
    C -- "Accepted" --> P["Cheapest plan, quote and draft email"]
    P --> H["You approve or reject"]
```

- **The AI cannot approve its own plan.** Code checks that the quote is in the paper word for word, that no newer signed paper replaces it, that the fee and days match, and that every bill is then covered.
- **The example includes a trap.** An older email offers 45 days free. A signed amendment replaced it with 14 days for a 2.5% fee.
- **The AI works on made-up companies only.** The browser sends which steps were taken, never bills, balances or papers. On your own bills, fixed rules do the check on your device.
- **It has limits:** 10 steps a run, 30 steps a day for each visitor and 100 a day in all. After that, fixed rules take over and the page says so.
- **It proposes one change at a time,** and never sends an email or moves money.

[Agent, server side](ai-service/app/way_out.py) · [Agent, browser side](src/features/wayout/agent.ts) · [Plan checks](src/features/wayout/plan.ts) · [Tests](src/features/wayout/plan.test.ts)

### Invoice questions

```mermaid
flowchart TD
    Q["Your question"] --> W["Browser keeps only common question words"]
    W --> AI["AI picks one of four checks"]
    W --> R["Browser rules pick a check"]
    AI --> M["Browser compares the two choices"]
    R --> M
    M --> C["Browser calculates from your invoices and Bank of Canada rates"]
    C --> A["Answer with a dated list of balances"]
```

- **Your invoices stay in your browser.** File contents, names, amounts and cash are not sent to FinVision or the AI. The browser requests rates by currency only.
- **The rules have the final say.** If the AI and the rules disagree, the rules win. The AI decides alone only when no rule matches, and never for late payments.
- **It works without AI.** The rules handle common questions, and the page shows which one was used.

[Browser side](src/features/invoices/agent.ts) · [API side](ai-service/app/invoice_agent.py)

### Questions about savings (API only)

The website no longer has a page for these. The API still answers them, and the weekly AI test uses them.

```mermaid
flowchart TD
    U["Your question"] --> S["Code blocks advice and trick questions"]
    S --> C["Python calculates from Bank of Canada rates"]
    C --> L["AI picks which facts answer the question"]
    L --> V["Code checks the choice"]
    V --> A["Code writes the answer with real numbers"]
    V -. "If that fails" .-> F["Code picks the facts"]
```

- **The AI cannot make up a number or a claim.** It only picks from a list of facts that code can prove. It never writes the sentence you read.
- **The AI never sees your amounts.** It gets the names of the facts and the words of your question, with figures replaced by placeholders.
- **The AI can still pick the wrong facts.** That is why the live API is [tested with real questions](#test-results).
- **It works without AI.** If the AI is busy or over its limit, code answers instead.
- **It never tells you to buy or sell.** Code blocks those questions first, and the AI can decline the ones code misses.

### Follow-ups and the agent team

- **Memory:** a caller can ask "and the pound?" after a question by sending the last three questions with it. FinVision does not save them.
- **Agent team:** questions about bond yields go to a planner, then a currency agent and a bond agent work at the same time. The answer lists what each one did.
- **Agents never pass text to each other.** Each picks from its own list of facts, and code checks and writes the answer. If an agent fails, code does its job.

[Agent team](ai-service/app/risk_team.py) · [Single agent and memory](ai-service/app/currency_risk_agent.py) · [Test questions](ai-service/evals/live_cases.json)

### Payables agent and n8n workflow (optional, self-hosted)

An agent investigates a list of invoices step by step, choosing each check from the last outcome. An n8n workflow then asks the owner in Slack and creates a Monday task only if they approve. It is separate from the public site and works without AI. [How it works, setup and limits](docs/payables-automation.md) · [Agent](automation/agent.py) · [Workflow](automation/n8n/payables-review.json)

## Checked in kdb+/q

The currency results are calculated twice, once in Python and once in q, from the same 249 daily rates. All six results match.

[![Python and q results side by side](docs/screenshots/kdb-check.png)](https://farnaznk.github.io/finvision/portfolio-lab)

```q
maxDrop:{max 1-x%maxs x}
rets:{1_ -1+x%prev x}
annualVol:{sqrt[252]*sdev rets x}
```

This is a saved result from KDB-X 5.0, run on December 24, 2026. The website itself calculates in Python. See the [q exercise](docs/kdb-fx-exercise.md).

## Quant methods

| Method | Code |
| --- | --- |
| Volatility, covariance, VaR, CVaR and risk contributions | [Risk engine](ai-service/app/risk_engine.py) |
| Markowitz optimization with limits | [Optimizer](ai-service/app/portfolio_optimizer.py) |
| Backtests that use only past data, with trading costs | [Backtesting](ai-service/app/risk_backtesting.py) · [Look-ahead tests](ai-service/tests/test_risk_backtesting.py) |

[Assumptions and formulas](docs/quantitative-finance.md)

## Keeping AI use safe and free

- **Daily limit:** at most 280 AI calls a day. After that, code answers until midnight UTC.
- **Agent limit:** 100 of those calls can go to “Find a way out”, and 30 for each visitor.
- **Usage tracking:** daily calls and tokens are shown on System Health. Questions and amounts are not saved.
- **Rate limit:** about 30 requests a minute for each visitor, shared by all server copies through PostgreSQL.

[Usage limits code](ai-service/app/usage_limits.py) · [Answer checks](ai-service/app/guardrails.py) · [Privacy code](ai-service/app/privacy.py)

## Test results

**Real AI on the live API, with questions about savings that the prompts were not tuned on:**

| Check | Score |
| --- | --- |
| Single questions | 22 of 24 |
| Follow-ups and the agent team | 16 of 16 |
| **Total** | **38 of 40** |

One [run on December 25, 2026](https://github.com/FarnazNK/finvision/actions/runs/51877956736). It is a small set, so treat it as a check, not a guarantee. The two misses: it declined a fair question about whether the loss was real, and answered a request for a tweet with plain facts. The first version scored [12 of 24](https://github.com/FarnazNK/finvision/actions/runs/51868303008) on an earlier set. The test [runs every week](https://github.com/FarnazNK/finvision/actions/workflows/live-ai-scores.yml). It does not cover invoice questions yet. The live AI picked the right check in one manual try on December 27, 2026, but that is not a scored test.

**Automatic tests:**

| Check | Result |
| --- | --- |
| Frontend tests | 206 passed |
| Backend tests | 573 passed |
| AI test questions, run without a live model | 20 of 20 passed |
| Customer figures reaching the AI in the [privacy test](ai-service/tests/test_privacy.py) | 38 without masking, 0 with masking |

Run on December 28, 2026. See the latest [test runs](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml).

## Built with

- **Website:** React, TypeScript and Vite, on GitHub Pages
- **Invoice files:** PDF.js and Papa Parse, in the browser
- **API:** Python, FastAPI, NumPy and SciPy, on Vercel
- **Data:** PostgreSQL, Bank of Canada, Statistics Canada and the US Treasury
- **AI:** Cloudflare Workers AI, free plan
- **Tests and releases:** GitHub Actions and Docker

A read-only [MCP server](ai-service/app/mcp_server.py) lets coding assistants use the same portfolio calculations.

## More screenshots

| Market Explorer | Quant Lab |
| --- | --- |
| [![Market Explorer](docs/screenshots/workbench-market-explorer.png)](https://farnaznk.github.io/finvision/markets) | [![Quant Lab](docs/screenshots/workbench-quant-lab.png)](https://farnaznk.github.io/finvision/portfolio-lab) |

[![System Health](docs/screenshots/workbench-system-health.png)](https://farnaznk.github.io/finvision/system-health)

*These three were taken from the live site on December 25, 2026, before the menu changed. The two above are from December 27.*

## Run it yourself

You need Docker.

```bash
git clone https://github.com/FarnazNK/finvision.git
cd finvision
docker compose up --build
```

Then open [localhost:8080](http://localhost:8080). No AI key is needed. For other ways to run it, see the [setup guide](docs/setup.md).

## Limits

FinVision is for learning and research. It is not investment advice, and past drops do not predict future ones. Exchange rates are daily, not live, and bank fees are not included. A future rise can be larger than any in the past year. Quant Lab stock prices are simulated. [All known limits](docs/limitations.md)

## Learn more

- **Finance:** [Quant methods](docs/quantitative-finance.md) · [Investment process](docs/investment-process.md)
- **Data:** [Data sources](docs/public-market-data.md) · [Market data in the models](docs/market-quant-integration.md) · [q market data lab](docs/market-data-lab.md)
- **AI:** [How the AI works](docs/financial-ai.md) · [Reliability](docs/financial-agent-reliability.md)
- **Engineering:** [Engineering guide](docs/engineering.md) · [Monitoring](docs/system-monitoring.md)

MIT licensed · Built by **Farnaz Nasehi** · [LinkedIn](https://www.linkedin.com/in/farnaz-nasehi/) · [GitHub](https://github.com/FarnazNK)
