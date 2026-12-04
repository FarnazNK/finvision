# FinVision Agentic Software Factory

## Operating procedure
1. Open a maintainer-associated GitHub issue containing only public, synthetic information and acceptance criteria.
2. Run **Factory planning** from a trusted ref and review its proposed plan.
3. Dispatch **Factory implementation pilot** from the trusted ref with the issue number and JSON array of one to four explicitly approved existing source files, e.g. ["src/utils/format.ts"].
4. Inspect the run summary and the draft PR. Require normal CI and human review before merging. Never automatically deploy or merge.

## Configuration
Set the Actions secret ANTHROPIC_API_KEY and variable FACTORY_MODEL to an API model ID available to the account. Use a provider key with a limited budget. Optional variables FACTORY_INPUT_USD_PER_MTOK and FACTORY_OUTPUT_USD_PER_MTOK specify input and output USD per million tokens. Estimates cover completed responses, not actual invoices. Configure Actions permission to create pull requests if necessary. GITHUB_TOKEN-generated PRs may not trigger normal CI; initiate normal checks using an authorized maintainer action before merging.

## Execution
The architect generates a plan, developer proposes complete replacement files, and separate security/privacy and correctness/QA role calls review in parallel. A rejected proposal gets one review-driven repair attempt and a fresh review. A separate runner executes fixed frontend and backend checks, offline assistant evals, build and dependency audit. On failure, a clean runner with the model key receives only the names of failed checks and original proposal, attempts repair, then independently reviews it again. A separate clean validation runner repeats the checks. Only a validated proposal proceeds to the publishing job, which does not execute the proposed code and opens a draft PR from the original approved bundle. The publishing job has no provider credential.

## Monitoring
GitHub Actions summaries show completed model calls, per-role duration and token counts, and configurable cost estimates. Reports, candidate bundles and validation results are available as seven-day artifacts. Proposal and repair usage are reported separately. This is a run-level monitoring interface, not a standalone web dashboard or billing ledger.

## Scope and safety
The allowlist covers existing TypeScript presentation primitives, charts and utilities and selected Python modules (rag.py, market_data.py, observability.py). Test files, workflows, dependencies, authentication, billing, privacy, guardrails, and financial calculation engines cannot be edited by this pilot. Every replacement is bounded and checked against the original file hash. The provider receives the issue, selected source files and project rules, not production records. Do not submit confidential data. Model outputs are proposals, not authority. Validation runners execute candidate code without model credentials; this is not a hardened sandbox against malicious code. Review model calls use the same provider, so their agreement is not independent proof of correctness.

Use trusted refs only. Protect main with required tests and human approval. Do not grant agents production access. Use the existing Claude privacy and quant reviewers for sensitive PRs. No autonomous release or real financial transactions are authorized.

## Verification
CI runs offline tests for allowed and forbidden paths, stale hashes, duplicates, size limits, symlinks, fixed validation commands and a mocked issue-to-proposal-to-repair flow. Offline tests do not establish live model quality, billing configuration or GitHub draft PR permission. Run the live workflow on a harmless synthetic issue before expanding scope.
