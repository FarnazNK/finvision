# FinVision

**Can you cover your bills if exchange rates move or a customer pays late?**

FinVision is a cash-flow and currency-risk calculator. It checks bills in US dollars, euros and pounds against your Canadian dollar budget, using real Bank of Canada rates.

- **I owe money:** enter a foreign bill, when it is due and your budget. See the cost if the largest rise of the past year happened again.
- **Check invoices:** add supplier bills and customer payments. See which bill leaves you short, when, and by how much.
- **I hold money:** see how much savings in each currency could have lost, and ask questions about the result.

**[Open the live site](https://farnaznk.github.io/finvision/)** · [Quant Lab](https://farnaznk.github.io/finvision/portfolio-lab) · [API](https://finvision-api.vercel.app/docs) · [How it works](#how-it-works)

[![CI](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml)
[![Security](https://github.com/FarnazNK/finvision/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/security.yml)
[![Deploy](https://github.com/FarnazNK/finvision/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/pages.yml)
[![MIT License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[![A US$5,000 bill due in 3 months, checked against a CA$7,000 budget](docs/screenshots/workbench-payment-check.png)](https://farnaznk.github.io/finvision/)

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
| **[Risk Check](https://farnaznk.github.io/finvision/)** | Checks one foreign bill, a set of invoices, or savings held in USD, EUR and GBP | Real daily rates from the Bank of Canada |
| **[Market Explorer](https://farnaznk.github.io/finvision/markets)** | Charts exchange rates and government bond yields, and shows stock prices if you turn them on | Real published data; stock prices come from a TradingView display |
| **[Quant Lab](https://farnaznk.github.io/finvision/portfolio-lab)** | Tests a portfolio mix with trading costs, and shows currency results checked in kdb+/q | Simulated stock prices; real rates for the kdb+/q check |
| **[System Health](https://farnaznk.github.io/finvision/system-health)** | Shows speed, errors, daily AI use and when each dataset was last updated | Live measurements from this site |

No sign-in is needed. Personal accounts are turned off.

## Check invoices

Add up to 50 entries by hand or upload them. Then ask one of four things:

| Question | What you get |
| --- | --- |
| Can I cover my bills? | Your balance after each bill and payment |
| Which invoice causes a shortfall? | The first bill that leaves you short, and the extra cash needed |
| What if a customer pays late? | The same check with one or all customer payments delayed |
| What if exchange rates rise? | The same check with each foreign bill repeating its largest rise of the past year |

[![A late customer payment leaves CA$2,340.60 missing on January 28](docs/screenshots/workbench-invoice-check.png)](https://farnaznk.github.io/finvision/)

*Made-up invoices. If the customer pays on time, every bill is covered. If they pay 14 days late, the euro bill cannot be paid in full.*

**Or let the agent investigate.** Click **Try an example**, then **Investigate for me**. The agent runs up to eight checks, choosing each one from the last result: is everything covered, which late customer would cause a shortage, would paying one bill later fix it, what if rates rise? It then suggests one follow-up to approve or dismiss. The page shows whether AI or code chose each check, and it never sends anything.

The AI sees only labels such as `B1` and words such as "covered". It makes at most four choices per run, from a list code allows; code does the rest, including when the free AI limit is reached. [Agent](src/features/invoices/investigate.ts) · [Tests](src/features/invoices/investigate.test.ts)

- **Files:** CSV, TXT, or PDF with selectable text (up to 5 MB, and 20 pages for a PDF). Scanned PDFs are not read, so enter those by hand.
- **Unclear values stay blank.** A plain `$` does not set the currency, for example. You check every entry before running anything.
- **Bills are paid first** when a bill and a customer payment fall on the same day.
- **Old rates stop the check.** Foreign bills need recent Bank of Canada rates.

CSV columns: `reference,type,amount,currency,due_date`. Use `bill` or `receipt` for the type, and dates like `2027-01-20`.

[Cash flow](src/features/invoices/cashFlow.ts) · [File reading](src/features/invoices/invoices.ts) · [Rate increases](src/features/risk/paymentRisk.ts) · [Tests](src/features/invoices/invoices.test.ts)

## How it works

In every tool, code does the maths. The AI only helps match a question to the right calculation or facts.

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

### Questions about savings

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
- **The AI can still pick the wrong facts.** That is why the live site is [tested with real questions](#test-results).
- **It works without AI.** If the AI is busy or over its limit, code answers instead.
- **It never tells you to buy or sell.** Code blocks those questions first, and the AI can decline the ones code misses.

### Follow-ups and the agent team

- **Memory:** you can ask "and the pound?" after a question. Your browser keeps the last three questions on the page. FinVision does not save them.
- **Agent team:** questions about bond yields go to a planner, then a currency agent and a bond agent work at the same time. The page shows what each one did.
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
- **Usage tracking:** daily calls and tokens are shown on System Health. Questions and amounts are not saved.
- **Rate limit:** about 30 requests a minute for each visitor, shared by all server copies through PostgreSQL.

[Usage limits code](ai-service/app/usage_limits.py) · [Answer checks](ai-service/app/guardrails.py) · [Privacy code](ai-service/app/privacy.py)

## Test results

**Real AI on the live site, with questions about savings that the prompts were not tuned on:**

| Check | Score |
| --- | --- |
| Single questions | 22 of 24 |
| Follow-ups and the agent team | 16 of 16 |
| **Total** | **38 of 40** |

One [run on December 25, 2026](https://github.com/FarnazNK/finvision/actions/runs/51877956736). It is a small set, so treat it as a check, not a guarantee. The two misses: it declined a fair question about whether the loss was real, and answered a request for a tweet with plain facts. The first version scored [12 of 24](https://github.com/FarnazNK/finvision/actions/runs/51868303008) on an earlier set. The test [runs every week](https://github.com/FarnazNK/finvision/actions/workflows/live-ai-scores.yml). It does not cover invoice questions yet. The live AI picked the right check in one manual try on December 27, 2026, but that is not a scored test.

**Automatic tests:**

| Check | Result |
| --- | --- |
| Frontend tests | 171 passed |
| Backend tests | 560 passed |
| AI test questions, run without a live model | 20 of 20 passed |
| Customer figures reaching the AI in the [privacy test](ai-service/tests/test_privacy.py) | 38 without masking, 0 with masking |

Run on December 27, 2026. See the latest [test runs](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml).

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
