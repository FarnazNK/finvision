# Financial AI, privacy and evaluation

[Back to FinVision](../README.md)

## AI assistant with validated financial calculations
LLMs are bad at arithmetic, and financial figures must be exact. So the model never calculates. It calls **5 Python tools** (`get_portfolio_summary`, `get_allocation`, `get_concentration`, `get_top_movers`, `get_recent_activity`) through Anthropic function calling, then explains the results. The rules aren't only in the prompt: **code checks every number in the answer against the tool results**, and each verified figure is cited to the tool and field it came from. Advice, off-topic and prompt-injection requests are refused before the model is called. If the model fails (no key, API error, timeout, or figures that don't verify), the service answers deterministically instead of erroring. Details in [How the AI assistant works](financial-ai.md#how-the-ai-assistant-works).
→ [`ai-service/app/llm.py`](../ai-service/app/llm.py), [`ai-service/app/guardrails.py`](../ai-service/app/guardrails.py), [`ai-service/app/analytics.py`](../ai-service/app/analytics.py), [`ai-service/evals/`](../ai-service/evals/)

## Privacy masking for customer financial figures
Sending a customer's balances and transactions to a third-party model provider is what usually stops financial AI projects in compliance and vendor-risk review. Because the model never calculates here, it doesn't need the numbers either. By default, every customer-derived value (amounts, weights, percentages, transaction dates) is swapped for a placeholder like `{{F3}}` before anything is sent. The model sees only public ticker symbols, asset classes, ranks, gain/loss direction and size words ("large", "majority"), writes its answer with the placeholders, and the server inserts the real values afterwards. A draft with any number of its own is rejected, since the model had none to copy, and the rendered answer still goes through the normal figure check. Figures the user types into the question (amounts, percentages, dates, account-like numbers) are masked the same way, as `{{Q1}}`. A test runs every tool and asserts that none of the portfolio's values appear in any request: the old path sent 38 of them, the new one sends 0. **What still reaches the model:** ticker symbols, asset classes, ranks, size words and the words of the question. Masking covers figures, not free text, so a name or description a user types is sent as written. Set `FINVISION_MODEL_DATA=full` to compare against the old behaviour.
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
It's written for agents: every tool says when to use it, inputs are typed and bounded, invalid input returns an error naming the bad field, optional fields have defaults so an agent doesn't have to invent IDs, and a sample portfolio resource lets an agent try the tools with no setup. Tools are marked read-only. Version 1 is **stateless**: the agent passes the portfolio in each call, so the server needs no credentials and can't expose anyone's saved data.
→ [`ai-service/app/mcp_server.py`](../ai-service/app/mcp_server.py), [tests](../ai-service/tests/test_mcp_server.py), [setup](setup.md#use-finvision-from-a-coding-agent-mcp)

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

![Insights panel with each figure footnoted to the tool and field it came from](screenshots/ai-insights.png)

*Offline mode, so this answer was computed directly; a model answer is cited the same way.*

### Evals

[`ai-service/evals/cases.json`](../ai-service/evals/cases.json) holds 20 cases: 10 portfolio questions (checking tool choice and that every figure matches the tool results), 4 advice requests, 3 off-topic requests and 3 injection attempts (one hidden in a holding name). The runner re-checks figures independently of the service.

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

Offline mode tests the guardrails and the deterministic path the service falls back to. The live run tests the model itself (and fails a case if it fell back); start it from the **AI evals (live model)** workflow in the Actions tab after adding an `ANTHROPIC_API_KEY` repository secret. Per-case results: [`evals/results-offline.md`](../ai-service/evals/results-offline.md).
