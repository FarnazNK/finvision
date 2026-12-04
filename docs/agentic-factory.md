# FinVision Agentic Software Factory

## Operating procedure
1. Open a maintainer-associated GitHub issue containing only public, synthetic information and acceptance criteria.
2. Run **Factory planning** from a trusted ref and review its proposed plan.
3. Dispatch **Factory implementation pilot** from the trusted ref with the issue number and JSON array of one to four explicitly approved existing source files, e.g. ["src/utils/format.ts"].
4. Inspect the run summary and the draft PR. Require normal CI and human review before merging. Never automatically deploy or merge.

## Configuration
No external AI API, API key, or AI subscription is required. GitHub Actions installs llama.cpp Python bindings and downloads the public Qwen2.5-Coder-3B-Instruct Q4_K_M GGUF model to the ephemeral runner. Inference runs in process on the runner CPU; issue text and selected source are not sent to a hosted inference service. GitHub's automatically supplied GITHUB_TOKEN is still used for repository operations. Runner minutes, storage and network usage remain subject to GitHub plan limits. The local model is smaller and less capable than hosted frontier models; unsuccessful proposals fail closed. Configure Actions permission to create pull requests if necessary. GITHUB_TOKEN-generated PRs may not trigger normal CI; initiate normal checks using an authorized maintainer action before merging.

## Execution
The architect generates a plan, developer proposes complete replacement files, and separate security/privacy and correctness/QA role calls review in parallel. A rejected proposal gets one review-driven repair attempt and a fresh review. A separate runner executes fixed frontend and backend checks, offline assistant evals, build and dependency audit. On failure, a clean runner with a freshly installed local model receives only the names of failed checks and original proposal, attempts repair, then independently reviews it again. A separate clean validation runner repeats the checks. Only a validated proposal proceeds to the publishing job, which does not execute the proposed code and opens a draft PR from the original approved bundle. The publishing job does not load a model.

## Monitoring
GitHub Actions summaries show completed model calls, per-role duration and token counts, and zero external model API cost (runner charges excluded). Reports, candidate bundles and validation results are available as seven-day artifacts. Proposal and repair usage are reported separately. This is a run-level monitoring interface, not a standalone web dashboard or billing ledger.

## Scope and safety
The allowlist covers existing TypeScript presentation primitives, charts and utilities and selected Python modules (rag.py, market_data.py, observability.py). Test files, workflows, dependencies, authentication, billing, privacy, guardrails, and financial calculation engines cannot be edited by this pilot. Every replacement is bounded and checked against the original file hash. The local model receives the issue, selected source files and project rules, not production records. Do not submit confidential data. Model outputs are proposals, not authority. Validation runners execute candidate code without a model installation; this is not a hardened sandbox against malicious code. Review model calls use the same local model, so their agreement is not independent proof of correctness.

Use trusted refs only. Protect main with required tests and human approval. Do not grant agents production access. Use the existing Claude privacy and quant reviewers for sensitive PRs. No autonomous release or real financial transactions are authorized.

## Verification
CI runs offline tests for allowed and forbidden paths, stale hashes, duplicates, size limits, symlinks, fixed validation commands and a mocked issue-to-proposal-to-repair flow. Offline tests do not establish live model quality, model download availability or GitHub draft PR permission. Run the live workflow on a harmless synthetic issue before expanding scope.
