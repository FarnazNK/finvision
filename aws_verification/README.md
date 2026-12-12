# AWS verification lab — offline only

A separate FinVision module that demonstrates Lambda event handling, deterministic evidence verification, SDK contracts for S3 and DynamoDB, conditional writes, bounded structured logging and error handling. **No cloud deployment, paid model calls, AWS account, credentials, or cloud resources are required.** The CLI does not instantiate SDK clients. Storage tests use botocore Stubber with fake credentials and never send requests to AWS.

From the repository root:

```bash
python -m aws_verification match
python -m aws_verification conflict
python -m aws_verification missing
python -m pip install -r ai-service/requirements-dev.txt
python -m pytest aws_verification/test_verification.py -q
```

The three fixed synthetic scenarios distinguish agreement, conflicting identifiers and insufficient evidence. A SHA-256 fingerprint identifies a reproducible report. Evidence is stored by fingerprint in the demonstrated S3 contract and indexed with a conditional DynamoDB write; repeated writes are treated as idempotent for immutable synthetic evidence in a trusted dedicated namespace. This is not a cross-service transaction, not a proof of source independence, and not a live cloud integration.

The Lambda-compatible handler is callable locally, not deployed. Structured operational logs illustrate what could be collected by CloudWatch if deployed; no CloudWatch client or external telemetry is enabled. The existing AgentCore adapter remains separate and unmodified.

## Infrastructure boundary

- Existing Docker Compose and local Kubernetes manifests remain unchanged.
- Kubernetes orchestrates local container workloads. Lambda is a separate serverless execution contract and does not need Kubernetes.
- Terraform is not currently present in the base repository and is not needed to run this lab. No Terraform apply, IAM role creation, AWS CLI invocation, or hosted deployment workflow is included.
- Do not pass real clients to the storage adapter under the zero-spend policy. The only supported execution path for storage here is Stubber.
- No production data, certification of identity/KYB, financial advice, or production readiness is claimed.

## Follow-up scope

- [x] Offline Lambda event contract and synthetic verification.
- [x] S3/DynamoDB SDK request and error-handling tests.
- [x] Safe structured logging and explicit human-review outcome.
- [ ] Local public-data ingestion and data-quality pipeline.
- [ ] LangGraph orchestration and model evaluations.
- [ ] Optional local tracing, metric dashboards and UI integration.
- [x] Initial module CI verified: [10 tests passed in 0.37 seconds](https://github.com/FarnazNK/finvision/actions/runs/49008817497/job/150742723564) on [1194283](https://github.com/FarnazNK/finvision/commit/119428362448e1007c11068f48658e12c637d40b); all 10 reported checks succeeded. No live AWS execution.
- AWS deployment: explicitly excluded by user requirement.
