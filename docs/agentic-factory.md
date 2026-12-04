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

## Next milestone
After successful planning runs, introduce isolated issue-to-draft-PR implementation with explicit approval, a path allowlist, bounded tool execution and independent tests. Do not enable write-capable agents until those controls are tested.
