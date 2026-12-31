# Release review

Every change is reviewed for responsible AI, privacy, security, architecture and risk before it is released. The amount of review depends on the risk.

| Risk | Examples | Needed before merging |
| --- | --- | --- |
| **Low** | Text, tests, images | A risk line, and all tests pass |
| **Medium** | Features and pages | Also: short answers on AI, privacy, security, architecture and how to undo it |
| **High** | AI, privacy, security, database, packages, releases | Also: what was tested |

[A check](../ops/release_review.py) reads the files changed, so the risk cannot be understated by mistake. It confirms the answers were written, not that they are right.

**Who approves:** Farnaz Nasehi. This is a one-person project, so there is no independent reviewer. Automatic tests, code scanning and a written review stand in for one.

## Go or no-go

**Go** only when all of these are true:

- Every required check passes, including the [release gate](../ai-service/evals/release_gate.py). It runs five checks: attacks are blocked, every offline AI test passes, private figures stay private, the AI off switch works, and goals are exact with HTTPS links.
- The review is filled in for the risk level.
- For high risk, the way to undo it is written down.

**No-go** if any check fails or crashes, a known security problem of high severity is open in a package visitors use, or the change would delete data without a copy.

**After release, undo it** if the site is down, the live AI test scores below 80%, or an alert starts because of the change:

1. **AI problem:** set `FINVISION_LLM_PROVIDER=deterministic` in Vercel and redeploy. Code answers without AI.
2. **Anything else:** use Instant Rollback in Vercel, then revert the pull request. The [runbook](on-call.md) has the steps.

## What each part covers

| Review | Question | Automatic check |
| --- | --- | --- |
| **Responsible AI** | Could the AI mislead, give advice or be tricked? | [Offline evals](../ai-service/evals/run.py) before merging; the [live AI test](../.github/workflows/live-ai-scores.yml) after a currency agent or guardrail change is released, and weekly. It does not cover the Calculator agent |
| **Privacy** | Does it collect, send or keep anything new? | [Portfolio test](../ai-service/tests/test_privacy.py): no holding's figure reaches the AI. [Agent test](../ai-service/tests/test_way_out.py): no example amount is sent with its steps |
| **Security** | Does it open a new way in? | CodeQL, Bandit and package audits in [security.yml](../.github/workflows/security.yml) |
| **Architecture** | Does it fit the decisions below, or change one? | Tests and type checks in [ci.yml](../.github/workflows/ci.yml) |
| **Risk** | What could go wrong, and how is it undone? | [Goals and alerts](on-call.md) after release |

The live AI test cannot run before release, because only the live server has the AI key. If it scores below 80% after a release, undo the change.

## Data FinVision keeps

| Data | Why | Kept for |
| --- | --- | --- |
| Request route, status and time | Speed and error goals | 7 days |
| Daily totals of AI calls and tokens | Daily limit | No end date; totals only |
| Visitor address as a keyed hash | Rate limit | About 2 minutes, deleted at the next request |
| “Find a way out” steps per visitor, as a keyed hash of the address | Daily limit | The UTC day, deleted at the next run |
| AI model failure count | Circuit breaker | Until the model works again |
| Published market data | Works when a provider is down | Replaced by newer data |
| Accounts and saved holdings | The feature was removed on December 29, 2026 | Old records may remain in the database until the owner deletes them |

**Not saved by FinVision:** questions, amounts, limits and answers. Bills, papers, saved portfolios and settings stay in the visitor's browser, unencrypted, so anyone who uses that browser can read them.

**Sent to others:** Cloudflare gets questions. On the Calculator, it gets the question and the last two questions and answers exactly as written, and the page warns visitors to leave out private details. For currency and portfolio questions sent to the API, figures are replaced first. Vercel and GitHub host the site, so they see visitors' connections. The Bank of Canada does too, because the browser reads exchange rates from it.

## Main risks

| Risk | What limits it | What remains |
| --- | --- | --- |
| The AI invents a number or a claim | Currency answers are written by code from proven facts. The agent's numbers, dates and quotes about the company are checked | It can pick the wrong facts or word a true fact badly. General answers are not checked, and are labelled |
| The agent proposes a change the papers do not allow | Code checks the quote, newer signed papers, days, fee and balance | Unusual wording can be misread, so the visitor sees the quote and decides |
| Someone tricks the AI | Question screening, fixed replies, no tools that change anything | New wording can pass, and the agent answers general questions too. It has no tool that sends, pays or saves |
| Private figures leak to the AI | Bills and papers stay in the browser. Portfolio and currency figures are replaced first, and tests check it | Anything typed into a Calculator question reaches the AI, including amounts |
| The free AI allowance is used up | Daily limit, visitor limit, circuit breaker | One busy day can switch everyone to answers without AI |
| Wrong or old market data | Checks on every import, a data age goal, no invented data | A provider can publish a mistake |
| Table changes are not recorded step by step (no migrations) | The app only adds missing tables, never edits old ones | Changing a table needs manual work |
| A bad release | Tests, this review, rollback steps | Only one person to notice and fix it |
| An unsafe package | Audits and Dependabot | A new problem is unknown until it is published |

## Design decisions

| Decision | Why | Cost |
| --- | --- | --- |
| Code calculates; the AI never does | Wrong numbers are the worst failure for a finance tool | Less flexible answers |
| For currency questions, the AI picks facts instead of writing sentences | A test got 6 of 16 misleading sentences past word checks | Answers sound more fixed |
| The Calculator agent writes its own answer, and code checks it | It can answer any question | Meaning is not checked, so the page shows the quote and figures beside it |
| Limits and counts live in PostgreSQL | Every server copy shares them without a new service | One more database visit per request |
| Free services only | The owner pays nothing | Limits, slower first requests and short logs |

Limits of the models and data are in [limitations.md](limitations.md).
