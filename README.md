# FinVision

**A cash-flow calculator for Canadian businesses that pay bills in foreign currencies.** It shows which bill would leave you short, on what date and by how much. I built it to practise quantitative finance, AI engineering and full-stack development in one project.

**React · TypeScript · Python · FastAPI · PostgreSQL · kdb+/q · Docker · GitHub Actions · Cloudflare Workers AI**

[![CI](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml)

[Live demo](https://farnaznk.github.io/finvision/) · [API docs](https://finvision-api.vercel.app/docs)

---

## At a glance

| | |
| --- | --- |
| **What it is** | A web app with a cash-flow calculator, currency risk figures and a portfolio backtester |
| **Problem it addresses** | A late customer or a rise in exchange rates can leave a business unable to pay a bill |
| **My role** | Sole designer and developer |
| **Status** | Live and free to use, no sign-in |
| **Cost to run** | Free plans only |

## What it does

- **Calculator**: finds the first bill you could not cover, then tests a late customer or a rate rise
- **Photo reader**: reads invoice photos and scans in your browser, without uploading them
- **Bills & Terms**: keeps repeating bills, payments and supplier contracts in your browser
- **AI agent**: ask about the page, its chart, or the example company's bills and contracts. It searches the papers, runs the calculator and quotes what it finds
- **Find a way out**: when you are short, looks for a payment change your contracts allow and drafts the email
- **Currency risk**: drop, rise and volatility for 18 currencies, with a kdb+/q cross-check
- **Quant Lab**: backtests a portfolio with trading costs, on simulated prices
- **Market Explorer**: exchange rates, bond yields and company filings

## How it works

```mermaid
flowchart LR
    A["Bills and<br/>customer payments"] --> C["Calculator"]
    B["Bank of Canada<br/>rates"] --> C
    C -->|Covered| D["Lowest balance"]
    C -->|Short| E["Find a way out"]
    E --> F["Code checks the plan"]
    F -->|Rejected| E
    F -->|Accepted| G["You approve"]
```

1. **Enter**: add bills by hand, from a list or from a photo.
2. **Calculate**: your browser converts them at Bank of Canada rates and finds the first shortfall.
3. **Investigate**: on the example company, an AI agent answers questions and looks for a way out. Your own bills are checked by fixed rules on your device, not by AI.
4. **Check**: code confirms the quotes, numbers and new balance. An answer or plan that fails is rejected.
5. **Approve**: you decide. It never sends an email or moves money.

The AI never does the maths. If it is unavailable, fixed rules take over and the page says so.

More detail: [how the AI works](docs/financial-ai.md).

## Verified results

| Check | Result |
| --- | --- |
| Frontend tests | 208 passed |
| Backend tests | 577 passed |
| Browser tests at six screen sizes | Passed |
| Python and q give the same currency figures | 6 of 6 |
| Invoice fields read correctly, or left blank when unclear | 48 of 48, on 12 made-up invoices used to build it |
| Live AI answers to currency questions | 38 of 40, on December 25, 2026 |

The AI score does not cover the agent. [Test runs](https://github.com/FarnazNK/finvision/actions/workflows/ci.yml) · [AI scores](https://github.com/FarnazNK/finvision/actions/workflows/live-ai-scores.yml)

## Quick start

You need Docker. No AI key is needed.

```bash
git clone https://github.com/FarnazNK/finvision.git
cd finvision
docker compose up --build
```

Then open [localhost:8080](http://localhost:8080). To run it without Docker, see the [setup guide](docs/setup.md).

## Engineering highlights

- **Plan checks**: a quote must match the contract word for word, and a newer signed contract overrides an older email. [Source](src/features/wayout/plan.ts), [tests](src/features/wayout/plan.test.ts)
- **Risk methods**: volatility, VaR, CVaR, portfolio optimization and backtests that use only past data. [Risk](ai-service/app/risk_engine.py), [optimizer](ai-service/app/portfolio_optimizer.py), [backtests](ai-service/app/risk_backtesting.py)
- **kdb+/q**: the same rates calculated in Python and q. [Exercise](docs/kdb-fx-exercise.md)
- **AI limits**: daily caps, a circuit breaker and a switch that turns AI off. [Limits](ai-service/app/usage_limits.py), [circuit breaker](ai-service/app/circuit_breaker.py)

## Project structure

```
src/          React and TypeScript web app
ai-service/   FastAPI backend, risk methods and AI
market_lab/   kdb+/q and Python exercises
automation/   Optional invoice workflow for n8n
ops/          Alerts and release checks
tests/        Browser tests
docs/         Guides
```

## What I'd build next

- Accounts, so bills are saved across devices
- A daily email when a rate change would leave you short
- Plans that combine two changes
- A scored live test for the agent

## Documentation

- [Setup](docs/setup.md)
- [How the AI works](docs/financial-ai.md)
- [Quant methods](docs/quantitative-finance.md)
- [Data sources](docs/public-market-data.md)
- [Monitoring](docs/system-monitoring.md)
- [Limitations](docs/limitations.md)
- [MIT license](LICENSE)

---

*Not financial advice. Rates are daily, and bank fees are not included.*
