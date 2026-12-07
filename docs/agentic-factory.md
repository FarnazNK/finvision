# FinVision Agentic Software Factory

## Operating procedure
1. Open a maintainer-associated GitHub issue containing only public, synthetic information and acceptance criteria.
2. Run **Factory planning** from a trusted ref and review its proposed plan.
3. Dispatch **Factory implementation pilot** from the trusted ref with the issue number and JSON array of one to four explicitly approved existing source files, e.g. ["src/utils/format.ts"].
4. Inspect the run summary, create a PR manually from the validated candidate branch, and inspect the diff. Require normal CI and human review before merging. Never automatically deploy or merge.

## Configuration
The factory uses Qwen2.5-Coder 3B in a loopback-only Ollama container on a standard public-repository GitHub-hosted CPU runner. No model API key, paid provider, GPU runner or laptop is required. The workflow refuses private repositories. Model inference charges are zero; keep artifacts within GitHub's free storage terms. Do not enable Actions permission to create or approve pull requests. The publishing job outputs a manual PR creation link.

## Execution
The open-source LangGraph StateGraph SDK manages architect, developer, parallel reviewer nodes and a bounded conditional repair edge. LangSmith tracing is explicitly disabled; no hosted orchestration service is required. GitHub Actions manages independent validation and publishing.

The architect generates a plan, developer proposes bounded exact text edits, materialized into validated replacement files, and separate security/privacy and correctness/QA role calls review in parallel. A rejected proposal gets one review-driven repair attempt and a fresh review. A separate runner executes fixed frontend and backend checks, offline assistant evals, build and dependency audit. On failure, a clean runner with its own local Ollama instance receives failed check names, sanitized error categories and the original proposal, attempts repair, then independently reviews it again. A separate clean validation runner repeats the checks. Only a validated proposal proceeds to the publishing job, which does not execute the proposed code and pushes a candidate branch from the original approved bundle and prints a manual PR creation link. The publishing job does not run a model.

## Git worktree isolation

Validation and revalidation create a fresh detached worktree at the workflow checkout commit, install dependencies there, apply the approved bundle and run fixed checks. The resulting validation report is copied back for repair or publication. The publishing job creates a separate named candidate-branch worktree, applies the bundle, commits only its approved files and pushes the branch for manual PR creation. Temporary worktrees are removed on normal completion or exceptions. The original checkout remains unchanged. Each worktree has its own working files and index, but shares the Git object store and repository configuration; it is not a security sandbox. The existing read-only validation jobs and separate write-enabled publication job remain in place. No agent receives PR creation or merge authority. Git worktree is built into Git and requires no paid service.

## Monitoring
GitHub Actions summaries show completed model calls, per-role duration and token counts, and zero model API cost. Reports, candidate bundles and validation results are available as one-day artifacts. Proposal and repair usage are reported separately. This is a run-level monitoring interface, not a standalone web dashboard or billing ledger.

## Scope and safety
The allowlist covers existing TypeScript presentation primitives, charts and utilities and selected Python modules (rag.py, market_data.py, observability.py). Test files, workflows, dependencies, authentication, billing, privacy, guardrails, and financial calculation engines cannot be edited by this pilot. Every replacement is bounded and checked against the original file hash. The runner-local model receives the issue, selected source files and project rules, not production records. Do not submit confidential data. Model outputs are proposals, not authority. Validation runners execute candidate code without the inference container; this is not a hardened sandbox against malicious code. Review model calls use the same model, so their agreement is not independent proof of correctness.

Use trusted refs only. Protect main with required tests and human approval. Do not grant agents production access. Use the existing Claude privacy and quant reviewers for sensitive PRs. No autonomous release or real financial transactions are authorized.

## Verification
CI runs offline tests for allowed and forbidden paths, stale hashes, duplicates, size limits, symlinks, fixed validation commands and a mocked issue-to-proposal-to-repair flow. Offline tests do not establish live model quality, CPU inference performance or live branch publication. Run the live workflow on a harmless synthetic issue before expanding scope.

## Reusable adapters
See [factory hardening preview](factory-hardening/README.md) for integration status and reusable components.
