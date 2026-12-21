# FinVision skills catalog

[Agent guide](AGENT.md) · [Project rules](CLAUDE.md) · [Tools](TOOLS.md)

The existing Claude Code skill files remain canonical. Additional workflows below are manual checklists, not registered skills.

## Registered skills

| Skill | When to use | Instructions |
| --- | --- | --- |
| add-analytics-tool | Add or change assistant portfolio tools | [SKILL.md](.claude/skills/add-analytics-tool/SKILL.md) |
| add-eval-case | Improve routing, grounding or refusal coverage | [SKILL.md](.claude/skills/add-eval-case/SKILL.md) |

Request privacy-reviewer and quant-reviewer reviews where relevant; never weaken tests to pass.

## Manual workflows

- **Financial analytics:** identify source, date, currency, units and definitions. Reuse quant modules. Test zero/empty/invalid inputs, numerical stability and no look-ahead. Separate simulation from published data.
- **Market ingestion:** use catalog and archive modules; validate observations, preserve source attribution and last-good snapshots, label stale/unavailable data. Use synthetic fixtures or mocked responses. Do not run production ingestion/deletions merely to test.
- **API/UI:** bound Pydantic inputs, validate responses with Zod, preserve authentication/rate limits, handle loading and error states, and maintain responsive and accessible UI.
- **Monitoring:** collect anonymous route templates, status, duration and timestamps only. Bound retention; distinguish sampled uptime from continuous uptime, configuration from connectivity, and offline evals from live model calls.
- **Proposed Code Mode:** local bounded plans, allowlisted read-only tools, synthetic data, argument validation, limits and parity tests. No arbitrary code execution or public executor. Benchmark actual results.

## Validation

| Area | Command |
| --- | --- |
| Frontend | `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` |
| Backend | `cd ai-service && python -m pytest -q` |
| Offline evals | `cd ai-service && python -m evals.run` |
| MCP | `cd ai-service && python -m pytest -q tests/test_mcp_server.py` |
| Claude harness | `cd ai-service && python -m pytest -q tests/test_claude_setup.py` |
| AgentCore | `pytest aws_agentcore/test_agentcore_readonly.py -q` |

Run from repository root unless the command changes directory. Report failures and skipped checks honestly.
