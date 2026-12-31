# FinVision skills catalog

[Agent guide](docs/agents/roles.md) · [Project rules](CLAUDE.md) · [Tools](TOOLS.md)

The existing Claude Code skill files remain canonical. Additional workflows below are manual checklists, not registered skills.

## Registered skills

| Skill | When to use | Instructions |
| --- | --- | --- |
| add-analytics-tool | Add or change assistant portfolio tools | [SKILL.md](.claude/skills/add-analytics-tool/SKILL.md) |
| add-eval-case | Improve routing, grounding or refusal coverage | [SKILL.md](.claude/skills/add-eval-case/SKILL.md) |
| change-agent-loop | Change the agent's steps, tools, prompts, limits or checks | [SKILL.md](.claude/skills/change-agent-loop/SKILL.md) |
| prepare-pr | Check a finished change and open a draft pull request | [SKILL.md](.claude/skills/prepare-pr/SKILL.md) |
| sync-docs | Bring Markdown files in line with the code | [SKILL.md](.claude/skills/sync-docs/SKILL.md) |

Request privacy-reviewer and quant-reviewer reviews where relevant; never weaken tests to pass.

## Manual workflows

- **Financial analytics:** identify source, date, currency, units and definitions. Reuse quant modules. Test zero/empty/invalid inputs, numerical stability and no look-ahead. Separate simulation from published data.
- **Market ingestion:** use catalog and archive modules; validate observations, preserve source attribution and last-good snapshots, label stale/unavailable data. Use synthetic fixtures or mocked responses. Do not run production ingestion/deletions merely to test.
- **API/UI:** bound Pydantic inputs, validate responses with Zod, preserve rate limits and credential checks, handle loading and error states, and maintain responsive and accessible UI.
- **Monitoring:** collect anonymous route templates, status, duration and timestamps only. Bound retention; distinguish sampled uptime from continuous uptime, configuration from connectivity, and offline evals from live model calls.

## Validation

Use the canonical [commands table in CLAUDE.md](CLAUDE.md#commands). Report actual failures and skipped checks honestly.
