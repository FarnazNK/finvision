# Agent reliability

[Back to FinVision](../README.md) · [How the AI works](financial-ai.md)

What the agent on the Calculator page must always do, where the code enforces it, and what is still unproven.

## The loop

The model picks one step. The browser carries it out, code checks it, and the result goes back to the model. This repeats until an answer or plan is accepted, or a limit is reached.

| Part | Rule | Enforced in |
| --- | --- | --- |
| **Goal** | Answer one question, or find one change that covers every bill | [`way_out.py`](../ai-service/app/way_out.py) |
| **Act** | One tool call at a time, from a fixed list, with bounded values | `Next` and `parse` in `way_out.py`; `nextSchema` in [`agent.ts`](../src/features/wayout/agent.ts) |
| **Observe** | The server rebuilds each result. The browser sends which steps were taken and how they ended | `observe` in `way_out.py` |
| **Check** | Only code accepts a plan or an answer | [`plan.ts`](../src/features/wayout/plan.ts), [`answer.ts`](../src/features/wayout/answer.ts) |
| **Correct** | A rejection says why, and the model can try again. A repeated step is refused | `OUTCOMES`, `ANSWER_OUTCOMES`, `_repeats` |
| **Stop** | On an accepted answer, `finish`, or a limit | `MAX_STEPS`, [`usage_limits.py`](../ai-service/app/usage_limits.py) |
| **Fail safely** | A shortfall search falls back to fixed rules. A question shows that no answer passed | [`WayOutPanel.tsx`](../src/features/wayout/WayOutPanel.tsx) |
| **Human decides** | The page shows the plan, quote, cost and a draft email. Nothing is sent or paid | `WayOutPanel.tsx`, [`email.ts`](../src/features/wayout/email.ts) |

## Limits

| Limit | Value |
| --- | --- |
| Steps in one run | 9 on the page; the server accepts up to 10 |
| Tries for one step | 2 model calls |
| Model calls for each visitor | 150 a day |
| Model calls for the agent, all visitors | 220 a day |
| All AI calls on the site | `FINVISION_AI_DAILY_LIMIT`, 280 by default |
| Requests for each visitor | `FINVISION_RATE_LIMIT`, 30 a minute by default |

A [circuit breaker](../ai-service/app/circuit_breaker.py) also pauses a failing model, and `FINVISION_LLM_PROVIDER=deterministic` turns AI off.

## What the model sees

- The question **exactly as typed**, and the visitor's last two questions and answers. Figures in them are not masked, and neither are amounts that code wrote into an earlier answer. The page says that questions are sent to the AI.
- The example company's papers, item names and days until due.
- Which chart steps go up or down and which are below the minimum, without balances.

It never receives the visitor's own bills, papers or balance, or the example's current balances unless they were in an earlier answer.

## Other AI paths

- **Currency questions (API):** the model only picks fact names, and code writes the answer. See [currency risk answers](financial-ai.md#currency-risk-answers).
- **Portfolio questions (API):** figures are masked and every number in the reply is checked. The older tool loop runs only with a local model or in tests. It must use an allowed tool before it answers, and it falls back to code when a reply is cut off or malformed.
- **Published market questions (API):** "What is USD/CAD?" or "Show Canadian yield curve" are answered by code with no model. Old or missing data gives an "unavailable" answer. Rates for USD, EUR and GBP are covered.
- **Payables agent (self-hosted):** see [its guide](payables-automation.md).

## What is not proven

- Checks confirm quotes, dates, numbers and the resulting balance. They do **not** prove that a sentence means the right thing.
- Answers marked "general knowledge" are not checked.
- Agent tests use scripted model replies. The weekly live score covers currency questions, **not** this agent.
- A run is not saved. If the page closes, it starts again.
- There is no stored trace of each step. The page shows the steps, and the server logs only the type of failure.

To change the loop, follow the [`change-agent-loop`](../.claude/skills/change-agent-loop/SKILL.md) skill.
