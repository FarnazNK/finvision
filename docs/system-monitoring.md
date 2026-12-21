# Production System Health

No new service or paid subscription. The public System Health page shows anonymous API measurements and public GitHub Actions evidence.

- The existing PostgreSQL `DATABASE_URL` is used for a separate best-effort telemetry pool. The `api_request_observations` table initializes lazily. No credentials are added. SQLite is not implicitly used in production.
- Each handled HTTP request records only route template (or unmatched), response status, handler duration and UTC observation time. No raw URLs, parameters, IPs, bodies, tokens or user identifiers are persisted. Unhandled errors count as 500. Platform failures before the application starts cannot be recorded.
- Retention is seven days, with periodic trimming to the newest 50,000 observations. High traffic can temporarily exceed that cap between trims. The public aggregate endpoint returns 5xx rate, average and nearest-rank P95 latency, not individual records. Latency excludes telemetry writes and browser/network transfer.
- The independent availability workflow checks the public /health endpoint every two hours. The page reports successful / completed success-or-failure scheduled runs in the past seven days (not continuous uptime). Missing, cancelled and in-progress checks are not counted as success. Runner failures may affect results.
- The browser reads GitHub's public Actions API for the latest main-branch CI, frontend deployment and data ingestion runs, plus availability probes and the current main commit's Vercel check when reported. No GitHub token is required. Rate limits and network errors produce unavailable states. Frontend deployment evidence is not a Vercel deployment guarantee.
- Database size is PostgreSQL's database size, not Neon billing quota. Row counts and latest write refer to anonymous telemetry; existing market archive counts are separately displayed. Private account data is not exposed.
- No model, agent, local MCP, Grafana or Langfuse runtime panels. Review Neon usage because writes and probes can increase compute use within existing free-plan quotas. Do not upgrade a plan automatically.
