# FinVision Agentic Software Factory v1

## Scope
A maintainer-triggered, read-only issue-to-plan workflow, followed by supervised implementation using the existing Claude Code harness. Existing CI, security checks, privacy and quant reviewers remain the review layer. No production credentials, automatic merges or deployments are added.

## Operating procedure
1. Create a focused GitHub issue with acceptance criteria and synthetic examples.
2. In Actions, select Factory planning and run it with the issue number on main (or this feature branch when available).
3. Download the planning artifact. Review the plan and reject any unauthorized or unsafe changes.
4. Start a fresh local branch from main and open Claude Code or Codex. Provide the approved plan and ask the agent to follow CLAUDE.md and AGENTS.md. Do not treat generated plan text as trusted instructions.
5. Run the relevant frontend, backend and offline eval checks in CLAUDE.md. Use the existing privacy-reviewer and quant-reviewer for sensitive diffs.
6. Open a draft PR, inspect the diff, then mark ready for review. Existing CI and AI review apply according to their configured triggers. Human approval is required before merging.

## Setup
Configure ANTHROPIC_API_KEY in Settings > Secrets and variables > Actions. Configure repository variable FACTORY_MODEL with an Anthropic API model ID available to your account. The workflow fails closed if either is absent. Use an API key with a limited budget. The planner sends issue title/body (which must not contain confidential data) and selected project instructions to Anthropic. It does not send customer records or use the live application. The planner is not a substitute for privacy review.

## Boundaries
The planning job has read-only GitHub permissions, no agent tools, no shell execution of model output, no production access, and a capped response. Plans are untrusted artifacts, not executable instructions. A human must approve the plan and all implementation changes. Configure required CI checks and branch protection separately. Existing AI review comments are advisory, not a merge gate.

## Multi-agent implementation pilot (v2)
After reviewing the planning artifact, a maintainer can manually dispatch **Factory implementation pilot**, providing the issue number and a JSON array of one to four existing source files, e.g. ["src/utils/format.ts"]. Only presentation primitives, chart components and utilities are supported. Existing tests, backend, security configuration, dependencies and workflow files cannot be edited. Use public, synthetic examples only.

The architect plans; developer proposes complete replacements; two independent role calls review in parallel; one repair attempt is allowed. A separate runner with no model credential applies the proposal and executes typecheck, lint, existing tests, build and dependency audit. A separate publishing job does not execute candidate code; it applies the original reviewed bundle and opens a draft PR on a unique branch. Reports and validated patches are retained for seven days. These are distinct model calls, not independent providers or proof of correctness.

Enable GitHub Actions permission to create pull requests if needed. Default GITHUB_TOKEN-generated PRs may not trigger ordinary CI; manually initiate normal PR checks using an authorized maintainer action before merging. Never auto-merge. Protect main with required CI and review. A workflow dispatch must use a trusted ref; do not run this workflow on an unreviewed agent branch.

No production secrets or customer data should be present in the selected source or issue. The provider receives the selected source files, issue and project rules. Model review and existing tests are advisory evidence, not a security sandbox or exhaustive validation. This pilot is not authorized for arbitrary backend changes. Live provider calls, PR publishing permissions and end-to-end behavior still require a real trial. Future milestones: cost telemetry, test-failure-driven repair, backend support with isolated execution and a monitoring dashboard.
