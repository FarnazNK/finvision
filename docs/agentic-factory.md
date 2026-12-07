# FinVision Agentic Software Factory

A bounded, human-supervised coding-agent pilot using LangGraph, local Ollama inference, GitHub Actions, disposable Git worktrees and restricted Docker validation.

## Setup and reusable modules

See the [reusable hardening components and configuration guide](factory-hardening/README.md). The strict workflow requires genuine hash-locked dependencies, digest-pinned runtime images, three distinct verified model families and protected main. The configuration and live pilot must be verified before operational use.

## Operating procedure

1. Open a maintainer-associated issue with public, synthetic information.
2. Merge any required trusted acceptance tests first.
3. Run **Factory planning** from main with the issue and proposed paths.
4. Review the draft plan, add criterion IDs and trusted test paths, and merge a spec-only approval PR into protected main. See [specification instructions](../factory-specs/README.md).
5. Dispatch **Factory implementation pilot** with the same issue and exact paths.
6. Inspect the model review and deterministic check evidence. If validation succeeds, inspect the candidate branch and create a PR manually.
7. Require normal CI and human review. Never automatically merge or deploy.

## Execution

The architect proposal comes from the committed approved spec, not a newly generated plan. The developer proposes bounded exact text edits against original source files. Security and correctness reviewers use distinct verified model families and must address every approved criterion. Review approval is advisory; actual acceptance tests are required.

A separate read-only validation job builds a trusted dependency image, exports only tracked files from a detached candidate worktree and executes candidate code in restricted offline containers. The host performs the dependency audit against the trusted base. Failed checks yield sanitized categories, compiler codes and exit statuses, never raw logs. One CI-driven repair and independent revalidation are allowed. The publishing job verifies the exact candidate and spec evidence, stages only approved files, and does not run candidate code or a model.

## Scope

Existing presentation primitives, charts, utilities and selected backend modules remain eligible. Tests, financial engines, authentication, billing, privacy, dependencies and workflows remain protected from agent edits. Git worktrees provide file isolation, not a security boundary; Docker adds process/resource/network restrictions but is not a perfect sandbox.

## Evidence and monitoring

Run artifacts contain model identities, role usage, durations, candidate bundle, criterion-to-test evidence, validation results and runtime identities. Model API charges are zero for runner-local models; compute and artifact costs depend on the runner and repository plan. Offline tests do not establish live model quality, sandbox resistance or successful branch publication.

Historical pilot #88 remains documented for provenance; its automatic push trigger and hardcoded acceptance branch have been removed.
