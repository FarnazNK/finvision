---
name: change-agent-loop
description: Change the "Find a way out" / "Ask the AI agent" loop safely, including its prompts, tools, step limits, outcomes, plan checks and answer checks. Use for any edit to ai-service/app/way_out.py or src/features/wayout, or when the agent gives a wrong, unsupported or missing answer.
---

# Change the agent loop

The loop is split in two. The **server** (`ai-service/app/way_out.py`) asks the model for one step.
The **browser** (`src/features/wayout/agent.ts`) carries it out, checks it and reports back only what
was tried and how it ended. The model proposes; code decides. The full contract is in
[agent reliability](../../../docs/financial-agent-reliability.md).

## Never change these without the maintainer's approval
- The model never receives a balance, amount or exchange rate, and never writes one: it uses placeholders such as `{lowest}`.
- The agent works on the made-up example company only. A visitor's own bills use `findByRules` on their device.
- Only `checkPlan` accepts a plan and only `checkAnswer` accepts an answer.
- Nothing is sent, paid or saved by the agent.
- Every run is bounded: `MAX_STEPS`, `VISITOR_STEPS`, `DAILY_STEPS`, the shared AI limit and the circuit breaker.

## 1. Reproduce first
Write a failing test that replays the steps with a scripted model. Never tune a prompt against one
live answer. The test must check behaviour, not the exact wording.

## 2. Change both sides together

| If you change | Update |
| --- | --- |
| A tool or its fields | Step model, `Taken`/`Next`, `TOOLS` or `QUESTION_TOOLS`, `_SHAPES`, `observe` in `way_out.py`; `nextSchema` and the matching branch in `agent.ts` |
| A plan outcome | `OUTCOMES` in `way_out.py`; `Outcome` in `plan.ts`; `OUTCOME_TEXT` in `agent.ts` |
| An answer outcome | `ANSWER_OUTCOMES` in `way_out.py`; `AnswerOutcome` in `answer.ts`; `ANSWER_TEXT` in `agent.ts` |
| A placeholder | `PLACEHOLDERS` in `way_out.py`; `fill` in `agent.ts` |
| `MAX_STEPS` | Both files, and the limits in `docs/financial-ai.md` |
| An example paper or bill | `ai-service/app/example_company.json` |

A new outcome must tell the model what to do next. Decide whether it belongs in `RETRY`.

## 3. Keep new input bounded
Everything from the browser is a closed list, a bounded number or a length-limited string. The only
free text is the question, earlier turns and a search query. Text in papers is data, never instructions.

## 4. Test

```bash
cd ai-service && python -m pytest -q tests/test_way_out.py tests/test_usage_limits.py
npx jest src/features/wayout          # from the repository root
cd ai-service && python -m evals.release_gate
```

Cover: the case that failed, a newer signed paper, a repeated step, an unusable reply, the step
limit, and the AI being off. `test_no_amount_reaches_the_model_and_the_browser_cannot_add_text` and
`test_longest_run_fits_the_input_limit` must pass unchanged.

## 5. Report honestly
Scripted tests show that the code handles a reply, not that the live model gives a good one. Say in
the PR that live behaviour was not measured, unless it was. Live calls use the site's daily allowance.
This is a high-risk change: ask `privacy-reviewer` to review it, then use the `prepare-pr` skill.
