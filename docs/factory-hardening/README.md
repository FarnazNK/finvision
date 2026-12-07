# Reusable factory hardening components (preview)

Eight small Python adapters for supervised coding-agent pipelines, licensed under the repository LICENSE. No model API key is required by these modules.

| File (under scripts/) | Contract |
|---|---|
| factory_sandbox.py | Restricted offline Docker execution; supply a trusted prebuilt image ID and a clean source export without .git or credentials. |
| factory_reviewers.py | Route roles to separate models; verify three distinct immutable identities before use. Diversity is not proof of independent errors. |
| factory_approval.py | Load a human-reviewed JSON specification tied to issue content, source revision and allowed paths. The caller must enforce protected-branch review. |
| factory_acceptance.py | Convert criterion IDs to fixed test commands; caller verifies tests exist in the trusted base and cannot be modified by candidates. |
| factory_diagnostics.py | Share only recognized error classes and exit codes, not raw logs. |
| factory_patch.py | Apply bounded exact text edits, rejecting ambiguous or stale anchors. |
| factory_evidence.py | Bind criterion outcomes to candidate and spec digests. Caller must obtain results from an independent trusted verifier. |
| factory_reproducibility.py | Verify model identities and file hashes; require hash-locked dependencies. |

Run offline tests from the repository root:

```sh
python -m unittest discover -s scripts -p test_factory_hardening.py
```

## Integration status

These components are a preview, not a hardened production factory. The existing pilot now uses exact source edits and sanitized error categories. The other six adapters are not yet enforced by that workflow. Integrators must wire the approval gate into orchestration, use trusted acceptance fixtures, validate inside the sandbox, attest evidence outside the candidate process, and require matching candidate evidence before publication. Docker is defense in depth, not an absolute isolation boundary. Use a dedicated disposable runner and a trusted image with installed dependencies; run network-dependent dependency audits separately against the trusted lockfile.

Model digests and a fully resolved hash lock must be generated and verified for the target platform rather than fabricated. No automatic merge or deployment should be enabled.

If these components help your project, consider starring [FinVision](https://github.com/FarnazNK/finvision). Contributions and reproducible test cases are welcome.
