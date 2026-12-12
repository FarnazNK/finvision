# FinVision real-data integration checklist

Checked items indicate source-level implementation in this branch, **not** successful CI or deployment. Full completion requires test and live evidence.

## First increment
- [x] Separate Finnhub provider quotes from simulated market movers.
- [x] Add standalone quantitative workbench, desktop/mobile navigation.
- [x] Validate aligned, dated single-currency price CSV and custom weights.
- [x] Implement bounded Bank of Canada Valet daily USD/CAD and EUR/CAD observations without credentials.
- [x] Connect workbench controls to existing risk, optimization, walk-forward backtest, deterministic risk explanation, TWR/XIRR APIs.
- [x] Show input snapshot, source/date labels, calculation methodology and raw results.
- [x] Add parser and FX normalization regression tests.
- [x] Verify frontend typecheck, lint, tests, build, backend tests and AI evaluations in CI (commit b502abd; subsequent changes require revalidation).
- [ ] Verify provider integration with real observations and public deployment; no simulated fallback.
- [x] Add browser end-to-end tests and visual charts (synthetic fixtures; not live-provider tests).

## Remaining roadmap
- [ ] Stock history provider integration using authorized personal credentials; validate provider terms and adjusted close semantics.
- [ ] Portfolio creation, persistent transactions, historical ledger valuation and corporate actions.
- [ ] Full real-data dashboard wiring, benchmark comparison, FX conversion and valuation UI.
- [x] Interactive stress scenarios, Monte Carlo, covariance and risk contribution charts, efficient frontier and backtesting charts.
- [ ] Factor regression, company statements, DCF and ratios.
- [ ] Browser-based model inference; optional local Ollama and free cloud adapters with verified quotas.
- [ ] Expand financial AI/MCP tools, preserve privacy masking, citations, numerical verification and read-only scope.
- [ ] SEC EDGAR retrieval and isolated RAG with citations.
- [ ] Market data and q lab UI, bounded provider and licensed runtime verification.
- [ ] Engineering lab with actual execution evidence; end-to-end agentic factory validation.
- [ ] Review free-tier quotas and market-data licensing; no paid services or billing/auth changes without explicit approval.
- [ ] Update README, reproducible demo and résumé evidence only after verification.

## CI evidence
- Initial commit: backend (including offline AI evaluations), factory boundary, CodeQL, dependency audit and Kubernetes checks passed. Frontend lint failed on an unnecessary regex escape; Chromium failed on Markets overflow at 768px. Follow-up removes the escape and makes Markets grid tracks and quote text shrink/wrap. Revalidation pending.

- Second Chromium run still failed at 768px Markets. Follow-up keeps the market cards stacked until 1280px, hides the fixed-width sparkline below 1024px, and extends responsive browser coverage to Quant Lab. Pending verification.

- Commit b502abd passed frontend, backend, factory, container, dependency audit, CodeQL and Kubernetes checks. Chromium passed Markets at 768px, then failed Transactions at that width. Follow-up stacks transaction controls at tablet widths and bounds scroll containers; also hardens Watchlist and Quant Lab grid sizing. Revalidation pending.

- Commit e6b4f86: all 11 executed checks passed, including Chromium across all configured widths and routes; optional AI review skipped. [CI run](https://github.com/FarnazNK/finvision/actions/runs/48844479761), [browser run](https://github.com/FarnazNK/finvision/actions/runs/48844479787). Main subsequently changed Markets layout. Reconciled its container queries with the tested branch's conservative breakpoints; merged main into the feature branch only. New CI required.

- Commit 522ae60 passed all 11 executed checks, including browser and container checks; optional review skipped. [CI](https://github.com/FarnazNK/finvision/actions/runs/48845915552). GitHub confirmed mergeable.

## Second increment (source-level, CI pending)
- [x] Add risk metrics and contribution chart/table for user-selected data.
- [x] Add efficient frontier chart and optimized allocation comparison.
- [x] Add out-of-sample strategy chart and performance comparison.
- [x] Render TWR/XIRR metrics and cited deterministic risk answers.
- [x] Validate chart rendering with API fixtures and CI (29a9f7f).

- Commit 0041958: all 11 executed checks passed on December 11, 2026; review skipped. [Checks](https://github.com/FarnazNK/finvision/commit/00419585f5ee0afc3579ecdd99689566e0704d18/checks). Browser checks previously covered the empty workbench only, not populated charts.

## Third increment (CI pending)
- [x] Show labeled correlation and annualized covariance matrices from the existing deterministic API.
- [x] Add synthetic API fixture browser journeys for risk, optimization and backtest charts at mobile and desktop widths; assert request shape and no page overflow.
- [x] Verify new browser journeys in CI (29a9f7f); live provider validation remains outstanding.

- Commit 29a9f7f: 11 executed checks passed; optional review skipped. [CI](https://github.com/FarnazNK/finvision/actions/runs/48853398677), [browser](https://github.com/FarnazNK/finvision/actions/runs/48853398663). Mergeability clean.

## Fourth increment (CI pending)
- [x] Local fixed-weight stress scenario with per-asset shocks and position reconciliation.
- [x] Seeded terminal-value Monte Carlo GBM with explicit assumptions, quantiles, probability of loss and distribution counts.
- [x] Numerical regression and input-bound tests for both models.
- [x] Verify CI and browser rendering (130853e); simulations are hypothetical, not calibrated forecasts.

- [x] Add browser assertions for actual on-device scenario results at 390px and 1440px; verify weighted shock, zero-volatility simulation, and bounded layout. Added capital limit to prevent overflow. CI passed (130853e).

- Commit 130853e: 11 checks passed; optional review skipped. [CI](https://github.com/FarnazNK/finvision/actions/runs/48856011718), [browser](https://github.com/FarnazNK/finvision/actions/runs/48856011999). Draft remains mergeable.

## Fifth increment (CI pending)
- [x] Optional aligned single-series benchmark CSV for risk calculations, with exact-date and same-currency contract.
- [x] Render existing Python CAPM beta, Jensen alpha, tracking error, information ratio and historical total returns; no duplicate calculation implementation.
- [x] Parser regression and synthetic browser API contract tests.
- [x] Verify CI (96c0031); no live benchmark provider or automatic currency conversion.

- Commit 96c0031: all 11 executed checks passed after Chromium retry; optional review skipped. [Browser retry](https://github.com/FarnazNK/finvision/actions/runs/48864090375/job/150299510818).

## Sixth increment (CI pending)
- [x] Manual multi-currency holdings and FX rates CSV, bounded input validation, existing stateless Python valuation endpoint, reconciliation and currency exposure display.
- [x] Parser regression and synthetic browser contract tests.
- [x] Verify CI (62ccee3); historical FX conversion, automatic rates and ledger valuation remain outstanding.

- December 11: c8512d2 had only the successful Vercel comment check; main advanced and PR was conflicted. Synchronized main into the feature branch, retained main's Transactions/Watchlist layout and existing Pages workflow verbatim, combined both sets of browser journeys. No new workflow permission changes relative to main. Full CI required.

- Commit 62ccee3: all 11 executed checks passed, optional review skipped. [CI](https://github.com/FarnazNK/finvision/actions/runs/48894010246), [browser](https://github.com/FarnazNK/finvision/actions/runs/48894010328). GitHub mergeability clean.

## Seventh increment (CI pending)
- [x] Local FCFF DCF, Gordon terminal value, equity bridge, per-share modeled value, forecast table and terminal-value share.
- [x] Local statement ratios with balance-sheet reconciliation and explicit undefined denominator handling.
- [x] Numerical regression and browser tests using synthetic inputs.
- [x] Verify CI (bafd15c); actual issuer statements and sensitivity analysis remain outstanding.

- Commit bafd15c: all 11 executed checks passed; optional review skipped. [CI](https://github.com/FarnazNK/finvision/actions/runs/48895607074), [browser](https://github.com/FarnazNK/finvision/actions/runs/48895607067).

## Eighth increment (CI pending)
- [x] Local multiple-factor historical regression, exact return-date alignment, QR fit, collinearity rejection, coefficients and residual diagnostics.
- [x] Analytical recovery and parser regression tests, synthetic browser journey.
- [x] Verify CI (6f393dd); actual factor data sourcing and issuer filings remain outstanding.

- Commit 6f393dd: all 11 executed checks passed, optional review skipped. [Checks](https://github.com/FarnazNK/finvision/commit/6f393dd854373372e7b2c5fa934239b6ab535d78/checks). Separate PRs #96 and #82 each passed 11 checks; no merges.

## Ninth increment (CI pending)
- [x] Exact-date mixed-currency price normalization through existing Python risk, optimization, backtest and explanation engines.
- [x] User-entered FX history and matching CAD-based Bank of Canada USD/EUR observations; missing dates rejected, no simulated fallback.
- [x] Parser and browser request-contract tests; factor regression disabled for unconverted mixed-currency inputs.
- [ ] Verify CI and live public provider; real portfolio ledger remains outstanding.

- Commit 8303e89: frontend typecheck and Chromium build failed on TS2550 (`Object.hasOwn` exceeds the existing TypeScript library target). Replaced it with a compatible own-property check; no compiler target, dependency or test weakening. Container job skipped as a downstream consequence. Full revalidation pending.

- Commit 3c4188a: all 11 executed checks passed; optional review skipped. Historical FX parser and browser journeys verified; real provider not yet verified.

## User-reported defect priority (CI pending)
- [x] Recent activity timestamp display and fail-closed deterministic verification; regression test.
- [x] Reject blank holding names before insert, tolerate legacy blank names in list response; regression test for new inserts.
- [x] Duplicate registration integrity error translated to 409; concurrent integration test still needed.
- [x] Reject zero or missing provider quotes; regression test.
- [ ] Signed-in portfolio, holding and transaction CRUD, sign-out and expiry; owner-scoped recovery for existing invalid rows.
- [ ] Browser service key removal and production JWT configuration (maintainer-approved security/configuration changes).
- [ ] Backtest work limit and distributed throttling; bounded market/IP stores.
- [ ] Prometheus route, strict input sizes/email/currency/symbol/price validation, password-error redaction.
- [ ] XIRR multi-sign uniqueness, day return denominator, consistent risk marks, cash optimizer and movers, unified cashflows, transaction totals.
- [ ] Accessibility, titles, labels and chart axes, no unconfigured quote polling, landing claims, mobile, billing retries and portal.
- [ ] Verify all fixes on deployed version only with explicit deployment approval.

- Commit f3a9dd0: 11 executed checks passed; optional review skipped. [Checks](https://github.com/FarnazNK/finvision/commit/f3a9dd06fbed6540f78425e2c1e20dbcaa0cd32e/checks).

### Defect hardening increment 2 (CI pending)
- [x] Public backtest request work budget (120 rebalance maximum and dimension-weighted solver cap), one concurrent backtest per process, 429 on contention; no change to authentication or solver math.
- [x] Bounded synchronized per-IP rate-limit table with stale entry reclamation and fail-closed capacity; bounded synchronized Finnhub TTL cache.
- [x] Daily portfolio return denominator corrected to previous value; +10% regression case.
- [x] Synthetic rejection/concurrency/cache tests added.
- [ ] Verify CI and benchmark accepted worst-case latency. Distributed throttling remains unresolved; process-local limits are not a global serverless quota.

- Commit 70ef70d: all 11 executed checks passed; optional review skipped. [Checks](https://github.com/FarnazNK/finvision/commit/70ef70dfabf82a89182646f9c6031bcb00998392/checks). Distributed limiting and worst-case latency benchmark remain outstanding.

### Defect hardening increment 3 (CI pending)
- [x] Reject negative/non-finite snapshot values and bound holdings/transactions/text fields; use explicit supported currencies and safe ticker syntax.
- [x] Validate new holding symbol/currency without changing legacy holding response contract.
- [x] Validate new registration email syntax; preserve existing login behavior for legacy accounts.
- [x] Redact validation error input/context, including passwords; avoid non-finite JSON serialization failures.
- [x] Enforce 1 MB streamed body limit on insights and valuation before parsing, including requests without content length.
- [x] Synthetic regression tests added. CI pending; metrics routing, account flows, global body caps and credential changes still outstanding.

- Commit 3ffc14b: backend CI reported 268 passed, one failed, one skipped. The redaction test used `short-secret`, which is exactly 12 characters and valid under the existing password policy. Corrected the synthetic fixture to a 10-character password; no change to authentication policy. Container checks were skipped downstream. Full revalidation pending.

- Commit 40ea5d2: all 11 executed checks passed; optional review skipped. [Checks](https://github.com/FarnazNK/finvision/commit/40ea5d22b8bb1417c3bcba63da968163f9f496b8/checks). Input-validation and redaction regression tests now pass.

### Defect hardening increment 4 (CI pending)
- [x] Transactions summary counts settled external deposits and withdrawals only, respects visible filters, and refuses mixed currency totals without FX. Regression test covers pending/failed/trades and mixed currencies.
- [x] Markets no longer requests quotes on initial page visit; explicit load, first-symbol probe before requesting remaining quotes, cap of 20 symbols, separate provider/demo values. Provider configuration discovery and dedicated UI browser coverage remain outstanding.
- [x] Shorter transaction search placeholder.
- [ ] Verify latest CI. Account workflows, credentials, other UI and numerical defects remain open.

### Defect hardening increment 5 (CI pending)
- [x] Remove browser service-key fallback and Docker build injection; no credential values touched. Existing exposed keys require owner rotation before release.
- [x] Remove unused Compose Redis and data mount; correct unrelated-project deployment copy.
- [x] Route-specific browser titles, theme-appropriate foreground/background for primary and risk/performance buttons, visible mobile demo status and wrapping holding names.
- [x] Risk scenario and policy use current displayed simulated marks; invested-only frontier excludes cash, shows current invested allocation, reserves axis label width and fixes policy punctuation.
- [x] Remove unimplemented landing-page promises; these are copy corrections, not implementation of missing account/research functions.
- [ ] Validate CI (previous c6873a9 frontend/browser jobs were still in progress when this follow-up was prepared); dedicated browser acceptance tests for this batch and account/security defects remain outstanding.

### Defect hardening increment 6 (CI pending)
- Commit 585856d: all 11 executed checks passed, optional review skipped; draft mergeable. [Checks](https://github.com/FarnazNK/finvision/commit/585856d4d28bd6926bfe72fa9a5c3af116801e61/checks).
- [x] Resolve shadowed Prometheus handler at /metrics/prometheus; preserve existing JSON /metrics contract and its authorization policy for both formats. Synthetic regression covers unique routes, access rejection and exposition format. Scrape configuration changes require maintainer approval; no deployment changes made.
- PR #82 (65a8d63) and #96 (8aa78eb): 11 successful checks each, mergeable drafts. Reviewed candidate diffs against issues #79 and #88: documentation-only and single-function unit selection respectively. Independent execution and factory provenance remain unverified.
- [ ] Verify this commit's CI; remaining account and security changes require scoped approval.

### Defect hardening increment 7 (CI pending)
- Commit c35b649: 11 executed checks passed, optional review skipped. PRs #82 and #96 remain green and mergeable at the previously recorded heads; independent acceptance execution remains pending.
- [x] Top movers: separate strictly positive/negative displayed returns, omit flat rounded values, stable alphabetical tie ordering and independent limits. Offline answer handles empty sides without indexing errors. Synthetic regression covers signs, ties, rounding, reversed input and limits. No output schema or masking change.
- [ ] Verify new commit CI and offline evals; no production evidence. Remaining defects stay open.

### Defect hardening increment 8 (CI pending)
- Commit eb5219c: 11 executed checks passed, optional review skipped; PRs #82 and #96 remain green at 65a8d63 and 8aa78eb respectively. All three drafts mergeable.
- [x] Hide unsupported recent-activity suggestion for signed-in accounts, including the exact canned prompt in recent history; retain demo suggestion and free-text input. Use existing token-presence routing criterion, no authentication or privacy change. Correct assistant primary button theme contrast.
- [x] Synthetic component regression for demo versus signed-in suggestions. CI pending; account transaction support and session lifecycle remain outstanding. Independent factory acceptance execution not verified.

- Commit 6a3423c: frontend Jest failed to compile the InsightsPanel suite (TS1343 in apiConfig.ts), because the new real authClient import reaches Vite import.meta under Jest's CommonJS target. 146 other tests passed, 25 suites passed; container and optional review skipped. [Commit checks](https://github.com/FarnazNK/finvision/commit/6a3423c6eeeb2198e03192b2cee24ff80ea683ea/checks).
- Fix: mock only the Vite API configuration in the component test, keeping actual sessionStorage token detection and all assertions. No production code or compiler changes. Revalidation pending. PRs #82 and #96 still have 11 successful checks each at unchanged heads; independent acceptance execution remains pending.
