# Evaluations

How FinVision checks its AI. Run each command from `ai-service`.

| Command | Checks | Uses AI? | Runs in |
| --- | --- | --- | --- |
| `python -m evals.search_eval` | Does the agent's search find the right paper? | No | Every pull request |
| `python -m evals.run` | Portfolio assistant: right tool, supported numbers, refusals | No | Every pull request |
| `python -m evals.release_gate` | Five safety checks that must all pass | No | Every pull request |
| `python -m evals.calculator_live` | The Calculator agent on the live site, including **Find a way out** | Live site, about 40 of its 280 daily AI calls | Weekly, after an agent change, or by hand |
| `python -m evals.live unseen` | Currency questions on the live API | Live site | Weekly, after a change, or by hand |

## Document search

Each question in [`search_cases.json`](search_cases.json) names the paper that settles it. **Found** means that it is in the results, **first** that it is the top result, and **MRR** is 1 when it is first, 1/2 when second, and so on.

| December 30, 2026 | Questions | Found | First | MRR |
| --- | ---: | ---: | ---: | ---: |
| Tuning set, before | 11 | 91% | 64% | 0.76 |
| Tuning set, after | 11 | 100% | 100% | 1.00 |
| Held-out set, before | 11 | 73% | 55% | 0.62 |
| Held-out set, after | 11 | 100% | 91% | 0.95 |

Each set also has one question that no paper covers, and neither returned a result.

**Read these numbers with care.** There are only six papers. The same person wrote both question sets and then the synonym list, so the held-out score is probably higher than visitors would see. Add questions from real visitors to the tuning set, and leave the held-out set alone.

## Calculator agent on the live site

| Run | Questions | Find a way out |
| --- | --- | --- |
| [December 29, before #201](results-calculator-live-before.md) | 4 of 6 | Not tested |
| [December 30, before the search fix](results-calculator-live-before-search.md) | 4 of 6 | 3 of 3 |

A separate visit on December 30 did fail: the agent searched for "delay supplier", found nothing, repeated the search and stopped, and fixed rules found the plan instead. That is why the search changed. The live score **after** the change can only be measured once it is released.

A **Find a way out** case passes only when the model itself reaches a plan that code accepts.
