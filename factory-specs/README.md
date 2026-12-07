# Human-approved implementation specifications

This directory is excluded from the source-tree fingerprint, allowing a spec-only approval PR without making the approved base stale.

1. First merge any new trusted acceptance tests and runtime lockfiles.
2. Run Factory planning on main with an open maintainer issue and explicit paths.
3. Download the draft JSON. Review the plan and add one or more acceptance objects.
4. Commit the completed draft as `factory-specs/<issue-number>.json` through a human-reviewed PR to protected main.
5. Dispatch Factory implementation with the same issue and paths.

Each criterion needs an ID, a human-readable description, and a tracked test file. Example criterion:

```json
{"id":"format-001","description":"Negative values retain their sign","test":"src/utils/format.test.ts"}
```

The draft is not approval. Do not use placeholder fingerprints, do not approve model-written specs without human review, and rerun planning if source files or issue content change. Require human review and CI on main; branch protection existence alone does not prove its rules require human approval.
