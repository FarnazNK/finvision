---
name: prepare-pr
description: Check a finished FinVision change and open a draft pull request with a complete release review. Use when a change is ready to commit, push or review, or when the Release review check fails on a pull request.
---

# Prepare a pull request

## 1. Look at what changed

```bash
git status --short
git diff --stat origin/main
```

Stay on a feature branch. Remove unrelated edits. No secrets, real customer data or session links.

## 2. Run the checks that match

| Changed | Run |
| --- | --- |
| `src/` | `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` |
| `ai-service/` | `cd ai-service && python -m pytest -q` |
| Assistant, agent, guardrails or privacy | also `python -m evals.run` and `python -m evals.release_gate` from `ai-service` |
| `automation/` | `python -m pytest -q automation` |
| `ops/` | `python -m unittest ops.test_release_review ops.test_check_alerts` |
| `market_lab/` | `python -m unittest discover -s market_lab -t . -p "test_*.py"` |
| `.claude/` or any `.md` | `cd ai-service && python -m pytest -q tests/test_claude_setup.py` |

If a check fails, fix the cause. Never weaken, skip or delete a test to get a pass.

## 3. Get the right review
- Model input, logs, stored data or request bodies: `privacy-reviewer`.
- Any calculation: `quant-reviewer`.
- Then use the `sync-docs` skill.

## 4. Find the risk

The check in `ops/release_review.py` reads the changed files. Run the same rule:

```bash
python -c "import subprocess as s; from ops.release_review import risk; print(risk(s.check_output(['git','diff','--name-only','origin/main...HEAD'],text=True).split()))"
```

## 5. Open a draft

Fill in `.github/pull_request_template.md`. Keep each label exactly as written, with the answer on the
same line. Medium needs AI, Privacy, Security, Architecture and Undo. High also needs Tested.

```bash
git push -u origin <branch>
gh pr create --draft --title "<title>" --body-file <file>
```

In the body, give real results, skipped checks, what was **not** measured, and any cost or quota effect.
Never merge, deploy, or push to `main`.
