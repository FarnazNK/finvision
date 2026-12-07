# Reusable agentic software factory hardening

Eight MIT-licensed Python modules for supervised coding agents, with an offline demo, unit tests and a GitHub Actions integration. The modules are deliberately small and use the Python standard library. The FinVision orchestration uses LangGraph; you can reuse the adapters without it.

## Components

| Component | Purpose | Reuse contract |
|---|---|---|
| [Sandbox](../../scripts/factory_sandbox.py) | Offline restricted Docker execution | Supply a trusted immutable image and clean source export. No network, host credentials, Docker socket or writable host source. |
| [Reviewer diversity](../../scripts/factory_reviewers.py) | Route security and QA to distinct model families | Verify actual Ollama model digests and reported families. Diversity reduces, but does not eliminate, correlated errors. |
| [Approval](../../scripts/factory_approval.py) | Enforce a human-reviewed specification | Use a protected branch, tracked spec, exact issue digest, source-tree fingerprint and approved paths. |
| [Acceptance](../../scripts/factory_acceptance.py) | General criterion-to-test mapping | Use existing trusted tests, not commands supplied by the model. |
| [Diagnostics](../../scripts/factory_diagnostics.py) | Privacy-preserving repair feedback | Return failure category, exit code and recognized TypeScript diagnostic codes. Never send raw logs. |
| [Patch](../../scripts/factory_patch.py) | Bounded exact text edits | Reject ambiguous anchors, no-op edits and oversized changes. |
| [Evidence](../../scripts/factory_evidence.py) | Bind executed checks to candidate and spec | Collect results outside the candidate process; reject missing, failed or stale evidence. |
| [Reproducibility](../../scripts/factory_reproducibility.py) | Verify model, image and dependency identities | Use real model digests, pinned container images and hash-locked dependencies. |

## Try it offline

From the repository root, with Python 3.12 and Git:

```sh
python scripts/factory_hardening_demo.py
python -m unittest discover -s scripts -p test_factory_hardening.py -v
```

The demo uses illustrative test results, not executed production verification. For your own project, copy the adapters with the MIT LICENSE, adjust the source/test allowlists and verification commands, and connect them to your orchestrator. The FinVision integration is in `factory_graph.py`, `factory_orchestrator.py`, `factory_runtime.py`, `factory_validation.py` and `factory_worktree.py`.

## Configure the strict GitHub Actions workflow

**Migration note:** implementation no longer supports the one-time issue #88 trigger or the old unapproved-plan path. Missing runtime configuration, lockfiles or approvals must fail closed. Do not enable the strict workflow for real tasks until its offline and live pilot tests pass.

### 1. Generate real dependency locks

Use a trusted Linux/amd64 Python 3.12 environment with uv installed:

```sh
python scripts/factory_lock.py
```

Or download the proposed locks from the read-only **Generate factory dependency locks (review only)** workflow. Review and commit these files through normal CI:

- `scripts/requirements-factory.lock`
- `ai-service/requirements-factory-validation.lock`

The existing frontend `package-lock.json` is used with npm ci. No fabricated lock hashes are included. pip installs use `--require-hashes --only-binary=:all:`. The resolver version is recorded; generation is a review operation, not a privileged deployment step.

### 2. Configure immutable runtime identities

In GitHub repository **Settings → Secrets and variables → Actions → Variables**, configure:

| Variable | Required value |
|---|---|
| FACTORY_DEVELOPER_MODEL | Explicit local Ollama model tag |
| FACTORY_SECURITY_MODEL | Explicit tag from a different model family |
| FACTORY_QA_MODEL | Explicit tag from a third model family |
| FACTORY_MODEL_MANIFEST | JSON object mapping the three exact model tags to their observed 64-character SHA-256 digests (without prefix) |
| FACTORY_OLLAMA_IMAGE | Trusted Ollama image reference pinned with @sha256: |
| FACTORY_NODE_IMAGE | Trusted Linux/amd64 Node 20 Debian-compatible image pinned with @sha256: |
| FACTORY_PYTHON_IMAGE | Trusted Linux/amd64 Python 3.12 Debian-compatible image pinned with @sha256: |

Obtain model names, digests and families from the local Ollama /api/tags response after pulling your chosen models. Obtain container references by pulling reviewed images and inspecting their RepoDigests. Verify the publisher and selected platform. Never paste invented digest placeholders into Actions variables. Use small models appropriate for CPU runners; measure inference latency and memory use.

The workflow pins its GitHub Actions dependencies to commit SHAs. This improves reproducibility but does not promise identical output across all hardware, runner versions or inference implementations.

### 3. Enforce approval

Protect main with required human review and CI; disallow unreviewed bypasses. The workflow checks protected-ref status, but the maintainer is responsible for configuring meaningful protection rules. Follow the [approval procedure](../../factory-specs/README.md). The planning workflow creates a draft JSON; implementation reads the approved committed version and never regenerates the plan. Any source-tree or issue-content change invalidates it.

### 4. Run a harmless pilot

Dispatch Factory implementation on protected main with the approved issue and exact paths. The pipeline proposes edits, reviews them with separate models, exports tracked files to a restricted container, executes fixed checks and the approved acceptance tests, and records results outside the candidate process. One bounded CI-driven repair may occur. Publishing verifies the report against the exact bundle and spec before pushing a candidate branch. A human still creates and reviews the PR.

Validation builds an image from trusted pinned bases and lockfiles. Candidate containers have no network, run as an unprivileged UID, drop capabilities, use a read-only root and source mount, bounded writable temporary storage, process/CPU/memory/time/output limits, and no host Git metadata. The trusted npm audit runs separately against the unchanged base lockfile. No candidate code runs in the write-enabled publication job.

## Threat model and limitations

This is defense in depth for a bounded, public/synthetic pilot, not a hardened hostile-code execution platform. Docker shares a host kernel; use a disposable runner, and use stronger isolation for adversarial workloads. Test code and candidate application code can share a process, so passing tests do not prove the absence of malicious behavior. Human review, independent tests, supply-chain review and restricted permissions remain mandatory. Distinct model families do not establish statistical independence. Do not provide real financial data, secrets or production credentials to the factory.

The integration needs verified runtime configuration, generated lockfiles, normal CI and a successful live pilot before it should be described as operational. No automatic merge, production deployment or financial transaction authority is granted.

## Contribute

If these adapters save you time, [star FinVision](https://github.com/FarnazNK/finvision) or open an issue with a reproducible example. Useful contributions include additional language adapters, independent test runners, security regressions and benchmark results.
