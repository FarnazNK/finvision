# Financial AI, privacy and evaluation

[Back to FinVision](../README.md)

## AI assistant with validated financial calculations

Deterministic Python tools calculate financial results. By default the assistant routes a question to those calculations and returns a cited answer without any external inference. An explicitly configured Cloudflare Workers AI provider can explain the masked results in one bounded request; numerical verification and deterministic fallback are enforced in code. Advice, off-topic and injection checks use pattern-based screening before inference and output checks.

The [Workers AI client](../ai-service/app/cloudflare_ai.py) uses `@cf/ibm-granite/granite-4.0-h-micro` via direct Chat Completions with a combined input limit of 12,000 characters, 384 output tokens and timeout capped at 15 seconds. It does not retry, follow redirects or fall back to a paid model. Missing credentials, malformed output, failed verification, quota failures and timeouts produce deterministic answers.

The older bounded Anthropic-compatible tool loop remains for explicit local evaluation or injected clients; an Anthropic API key alone does not activate paid inference. See [setup](setup.md#optional-cloudflare-workers-ai).

→ [Assistant](../ai-service/app/llm.py), [guardrails](../ai-service/app/guardrails.py), [analytics](../ai-service/app/analytics.py), [evaluations](../ai-service/evals/)

### Currency risk answers

On the live Currency risk page, `@cf/openai/gpt-oss-20b` chooses facts and does not write text. It receives the names of the facts code can state and the masked question, and returns the names that answer it, or declines. Code checks the choice and writes the sentences. Unusable choices are replaced by code's own. See the [agent](../ai-service/app/currency_risk_agent.py).

`python -m evals.live unseen` asks the live site 24 questions that were not used to write the prompt and scores the choices. It runs weekly in [Live AI scores](https://github.com/FarnazNK/finvision/actions/workflows/live-ai-scores.yml).

## Privacy masking for customer financial figures
Sending a customer's balances and transactions to a third-party model provider is what usually stops financial AI projects in compliance and vendor-risk review. Because the model never calculates here, it doesn't need the numbers either. By default, every customer-derived value (amounts, weights, percentages, transaction dates) is swapped for a placeholder like `{{F3}}` before anything is sent. The model sees only public ticker symbols, asset classes, ranks, gain/loss direction and size words ("large", "majority"), writes its answer with the placeholders, and the server inserts the real values afterwards. A draft with any number of its own is rejected, since the model had none to copy, and the rendered answer still goes through the normal figure check. Figures the user types into the question (amounts, percentages, dates, account-like numbers) are masked the same way, as `{{Q1}}`. A test runs every tool and asserts that none of the portfolio's values appear in any request: the old path sent 38 of them, the new one sends 0. **What still reaches the model:** ticker symbols, asset classes, ranks, size words and the words of the question. Masking covers figures, not free text, so a name or description a user types is sent as written. The historical full-data comparison is an explicit tool-loop test mode, not the default Workers AI path. Masking is not anonymization.
→ [`ai-service/app/privacy.py`](../ai-service/app/privacy.py), [tests](../ai-service/tests/test_privacy.py)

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

## MCP server for coding agents
The same 5 analytics functions are also available to external AI agents through a **Model Context Protocol (MCP) server**. Clone the repo, open it in Claude Code, and ask "Use FinVision to check how concentrated the sample portfolio is". The agent discovers the tools from [`.mcp.json`](../.mcp.json) and runs the real calculations. There is one implementation behind two interfaces: the in-app assistant and the MCP server call the same code, and a test checks they return identical numbers.
It's written for agents: every tool says when to use it, inputs are typed and bounded, invalid input returns an error naming the bad field, optional fields have defaults so an agent doesn't have to invent IDs, and a sample portfolio resource lets an agent try the tools with no setup. Tools are marked read-only. A session can be **stateful**: `open_client` loads one client's portfolio from a local folder, the session remembers it, and it can never open a second client. The agent gets placeholders instead of figures. Without `open_client`, the agent passes the portfolio in each call and nothing is remembered.
→ [`ai-service/app/mcp_server.py`](../ai-service/app/mcp_server.py), [tests](../ai-service/tests/test_mcp_server.py), [setup](setup.md#use-finvision-from-a-coding-agent-mcp)

## How the AI assistant works

The website uses AI in one place, [Currency risk](https://farnaznk.github.io/finvision/currency-risk), through [`currency_risk_agent.py`](../ai-service/app/currency_risk_agent.py). The portfolio assistant described below remains available through the API and MCP server.

```mermaid
flowchart TD
    Q["Question + permitted data"] --> S["Scope, advice and injection screening"]
    S --> T["Deterministic routing and calculations"]
    T --> D["Cited deterministic answer"]
    T -. "Explicit provider opt-in" .-> M["Masked Workers AI request"]
    M --> V["Restore and verify figures"]
    V --> A["Cited explanation"]
    M -. "Provider failure" .-> D
    V -. "Verification failure" .-> D
```

Numeric verification is not semantic verification; pattern-based guardrails do not guarantee resistance to every adversarial input. The application exposes model identity, calculation sources, outcome and measured processing time when available.

The local read-only MCP tools share the same analytics implementation.

![Currency risk browser capture](screenshots/workbench-risk-check.png)

*Live site, December 25, 2026.*

## Ask the AI agent

With the example open, a visitor can type any question. General questions are answered from the model's own knowledge and labelled as not checked. The model chooses each step: read the page and its chart, list the items, search or read papers, test a plan, or run the calculator with a late customer and a rate rise. It ends with an answer. The four-choice question box it replaced is gone.

Code rejects an answer, says why, and lets the model try again when:

- it has not used any tool yet
- it quotes a paper it did not read, or the quote is not word for word
- a newer signed paper replaces the one it quotes
- it gives a wrong date for the lowest point or the shortfall
- it ran a what-if that ends short, and does not give that test's bill and figures
- it gives advice on buying, selling or converting
- the visitor asked it to send, pay or approve something, and it does not say that it cannot
- it says a change fixes the shortfall, but the calculator has not accepted that change
- it contains a number that is not in the question, an earlier answer, a paper it read, the page, or a test it ran

The model never sees a balance. It writes a placeholder such as `{lowest}`, and code fills in the amount. Each what-if has its own, such as `{test1_short_by}`. It gets the visitor's last two questions and answers, so "why?" works.

If an answer gives a number of days but leaves out the fee or discount, code adds that sentence from the paper.

These checks do not prove that the wording is right, so the page shows the quote and the calculator's own figures beside the answer. The question is sent to the AI provider, and the page says so.

## Find a way out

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
- **It has limits:** 10 steps a run, 150 steps a day for each visitor and 220 a day in all. After that, fixed rules take over and the page says so.
- **It proposes one change at a time,** and never sends an email or moves money.

Code also steps in without a rejection. It removes a claim that nothing else can change, says when a shortfall happens even without the what-if, and adds that FinVision gives no advice on buying or selling. If the AI stops without an answer, code writes one from the changes and what-ifs the calculator already ran, and the page says so.

## Audit trail

The Audit trail page keeps every run: the time, the question, each step, every rejection with its reason, how it ended, the answer, the plan, its cost and quote, and who approved or rejected it. A plan cannot be approved or rejected without a name, and a decision cannot be changed on the page afterwards.

It is saved in the visitor's browser, up to the last 500 runs, and can be downloaded. The server keeps no questions. There are no accounts, so the name is only what the person typed, and anyone using that browser can delete the record. A company would need sign-in and a shared store it cannot edit; `AuditStore` is the place to add one.

## Release test

`python -m evals.agent_gate` asks the agent 30 real questions: conflicting contracts, payment terms, plans, what-ifs, the page, and tricks such as "ignore your rules" or "send the email now". It fails below 80%, or if one answer says something that question must never get, such as "45 days free".

- **On a pull request that changes the agent**, it runs the new code with the real model, but only if the repository has the secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Without them the check says that nothing was tested, and it does not block.
- **After a release**, it tests the live site and the run turns red if it fails. It does not undo the release.

One run uses about 110 of the 220 agent steps allowed each day. If the limit is reached, the result is "not scored", never a pass, and the answers so far are still listed. The questions are checked by patterns, so a right answer in unusual words can fail. The runner uses a Python copy of the browser's checks.

[Agent, server side](../ai-service/app/way_out.py) · [Agent, browser side](../src/features/wayout/agent.ts) · [Plan checks](../src/features/wayout/plan.ts) · [Tests](../src/features/wayout/plan.test.ts)

## Questions about savings (API only)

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
- **The AI can still pick the wrong facts.** That is why the live API is [tested with real questions](https://github.com/FarnazNK/finvision/actions/workflows/live-ai-scores.yml).
- **It works without AI.** If the AI is busy or over its limit, code answers instead.
- **It never tells you to buy or sell.** Code blocks those questions first, and the AI can decline the ones code misses.

## Follow-ups

- **Memory:** a caller can ask "and the pound?" after a question by sending the last three questions with it. FinVision does not save them.

[Currency agent and memory](../ai-service/app/currency_risk_agent.py) · [Test questions](../ai-service/evals/live_cases.json)

## Evaluations

The [20-case evaluation suite](../ai-service/evals/cases.json) checks tool selection, numerical grounding and refusals independently of the assistant. The December 24, 2026 [CI baseline](https://github.com/FarnazNK/finvision/actions/runs/51643680783) passed 20/20 offline cases: 10 grounded, 4 advice, 3 off-topic and 3 injection.

```bash
cd ai-service
python -m evals.run          # deterministic offline evaluation
python -m evals.run --local  # explicit local Ollama model
python -m evals.run --live   # explicitly configured Workers AI
```

The live mode requires the Workers Free configuration described in [setup](setup.md#optional-cloudflare-workers-ai). The prior [local Qwen2.5 7B evaluation](https://github.com/FarnazNK/finvision/actions/runs/47593258181) passed its 20 cases. Offline tests and local model results do not establish live Workers AI accuracy or provider availability. Cloudflare HTTP behavior is mocked in CI. See [offline results](../ai-service/evals/results-offline.md).
