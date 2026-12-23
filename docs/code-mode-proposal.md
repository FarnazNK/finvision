# Code Mode proposal

**Status: proposed; not implemented or authorized for execution.** This is design documentation, not agent instructions. Do not implement unless a maintainer explicitly requests it.

## Scope

Evaluate a local, bounded declarative execution plan over the five existing deterministic portfolio analytics tools, using synthetic fixtures. Retain traditional MCP for compatibility. Reuse the existing calculation engine and tool contracts.

## Possible interfaces (not registered)

- `search_tools(query)`: discover allowed tool names and argument schemas.
- `execute_plan(plan)`: validate and execute a bounded declarative plan using those tools.

## Security boundaries

Validate all tool names and arguments against an allowlist before execution. Bound steps, payload size, execution time and result size. Reject arbitrary Python or JavaScript execution, shell, network, filesystem, environment and direct database access. Preserve privacy masking and numerical verification before model-facing output. Do not expose a public executor.

## Evaluation

Compare composed plans and direct MCP calls using identical synthetic inputs. Test unknown tools, malformed arguments, plan limits, numerical parity and privacy. Measure actual tool calls, latency and security outcomes. Claim token or cost savings only after a comparable model experiment; prefer local inference and no new paid services.
