# Investment management workflow

[Back to FinVision](../README.md)

The deterministic review API validates aligned dated price series and explicit long-only weights, normalizes historical currency prices if supplied, calculates risk, checks limits and evaluates simultaneous asset shocks. An optional constrained optimizer is in-sample only. Reports include a SHA-256 input fingerprint, data-source label, exceptions and human-review status. Fingerprints are not signatures or a persistent audit log.

- POST /api/investment/review: accepts dated submitted or synthetic price history, weights, limits, scenarios and optional optimization.
- POST /api/investment/performance: accepts dated post-flow valuations, end-of-period cash flows (positive deposits, negative withdrawals), and optional benchmark period returns. TWR geometrically links returns. XIRR uses ACT/365 investor-perspective cash flows, rejects ambiguous sign patterns and reports an unavailable reason when no supported root exists.

Scenario calculations use a bounded NumPy matrix, at most 1,000 scenarios, with component contributions. This is an implementation technique, not a measured speedup. No external source verification, corporate-action adjustment, persistent approval or attribution is established. Benchmark observations must already be aligned and in the reporting currency. The dashboard demonstration uses synthetic data and exports JSON. No trade execution is implemented.
