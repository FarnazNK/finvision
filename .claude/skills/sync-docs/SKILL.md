---
name: sync-docs
description: Bring FinVision's Markdown files in line with the code after a change. Use after adding, changing or removing a feature, route, setting, agent tool, limit, skill or hook, when a test count or eval score changes, or when asked whether the docs are up to date.
---

# Keep the docs true

The code decides what is true. Read the code before you edit a claim about it.

## Where each fact lives

| If this changed | Update |
| --- | --- |
| What the product does, or a measured result | `README.md` |
| A rule, command or folder | `CLAUDE.md` |
| Agent loop, its checks or its limits | `docs/financial-agent-reliability.md`, `docs/financial-ai.md` |
| What reaches the AI, or what is stored | `docs/release-review.md`, `docs/financial-ai.md`, `docs/limitations.md` |
| An API route or setting | `ai-service/README.md`, and `docs/setup.md` if people must set it |
| MCP or agent tools | `TOOLS.md`, `docs/setup.md` |
| A skill | `CLAUDE.md`, `SKILLS.md` |
| A hook | `docs/agents/hooks.md` |
| A reviewer or role | `CLAUDE.md`, `docs/agents/roles.md` |
| A calculation | `docs/quantitative-finance.md` |
| Data sources | `docs/public-market-data.md` |
| Alerts or goals | `docs/on-call.md` |

## Steps
1. List what was added, renamed or removed: `git diff --stat origin/main`.
2. Search for old names, including removed ones: `git grep -n "<name>" -- '*.md'`.
3. Edit the page that owns the fact. Link to it from other pages instead of repeating it.
4. Copy numbers from a run you just did, never from memory. Date anything measured on the live site.
5. Say plainly what is missing or untested. Do not describe a plan as a feature.
6. Run `python3 .claude/hooks/check_docs.py` and `cd ai-service && python -m pytest -q tests/test_claude_setup.py`.

The tests catch broken links, routes that do not exist, undocumented `FINVISION_*` settings and
unlisted skills or hooks. They cannot tell whether a sentence is true. That part is yours.
`docs/workspace-ux-roadmap.md` and `docs/code-mode-proposal.md` are records, so leave their history alone.
