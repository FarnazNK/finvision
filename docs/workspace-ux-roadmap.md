# Figma workspace redesign

> **Historical record.** This describes work from December 2026 before the site became a cash-flow calculator. Market Explorer, Research, holdings and accounts have since been removed, and unchecked items are not planned. For what comes next, see the [README](../README.md#next).

Source: [four approved reference frames](https://www.figma.com/design/975TPmMKJdQbuKP6e5nR7i/Untitled?node-id=0-1).
Scope: frontend only, existing landing page and public routes unchanged; market data contracts and ingestion belong to PR #99. All model and financial calculation safeguards remain in the existing backend.

## First increment (CI pending)
- [x] Workspace-scoped Figma slate colors, 220px desktop sidebar, responsive navigation and command palette routes.
- [x] Dedicated Portfolio Lab with editable synthetic target weights, capital, rebalance, period and transaction costs; real existing backtest API; equal-weight reference; no fabricated results.
- [x] Move risk/review/performance to separately labeled fixed synthetic examples.
- [x] Simplify overview and link to AI Research near summary.
- [x] Research page with actual response citation sources; signed-in activity suggestion removed; readable source labels and expandable details.
- [x] Mobile holdings sort and day change.
- [x] System Health uses real manual API health probe; explicitly unavailable pipeline and trace metrics.
- [x] Add browser route regression coverage; adjust existing citation test expectations.
- [ ] Visual comparison of rendered implementation with Figma at desktop and mobile sizes.
- [x] Bring merged PR #99 into the workspace branch: existing Market Explorer is accessible through redesigned navigation and shared theme; ingestion code unchanged.
- [ ] Integrate PR #95 workbench and replace separate fixed synthetic examples with explicit selected-portfolio inputs.
- [x] Human-readable review TXT and JSON export; local hypothetical portfolio persistence, duplicate/add/remove; bounded validated local models.
- [ ] Benchmark selection beyond the existing equal-weight reference.
- [ ] Research session isolation across account changes, richer trace and actual health telemetry.
- [ ] Verify CI, accessibility and full interaction coverage.
No deployment, paid service or AWS resources. No landing-page edits.

## CI correction
The first commit be2d367 failed TypeScript in both frontend and Chromium jobs: the nested ThemeProvider callback must accept an undefined parent theme. Default to the existing dark theme, preserve light mode and add regression tests. New commit validation pending.

## Second increment
Prior commit 4b3812f: Chromium passed; frontend lint failed on four custom control labels. Explicit htmlFor/id associations added. Local synthetic-only persistence, save/duplicate/delete, add/remove assets, export and readable committee report added with browser regression journeys. New checks pending. No market data changes.

## Third increment
Merged current main (6d107e2) into the feature branch, preserving its public data integration and other changes. System Health consumes validated fetchDataHealth responses, shows recorded failures/attempts/observation dates, and explicitly labels missing runtime metrics. Added synthetic browser health fixture and all four screen captures at existing viewport sizes; capture is not yet visual approval. Fixed the frontend Jest import.meta failure by mocking the auth client. CI pending. No landing page changes or deployment.

## Rendered visual review
Commit 2884eaa: all ten executed checks passed (optional review skipped); Chromium produced 36 screenshots at 320/390/768/1024/1440/1920 px. Inspected desktop and phone captures from artifact 16645261276. Shared slate sidebar and research/health panels match the intended direction; market page was vertically stacked without adjacent watchlist, and allocation input width was cramped on phones. Portfolio screenshot was captured after scrolling. Changed presentation to a watchlist/opt-in chart grid, prioritized stock explorer, made allocation table horizontally scrollable with wider inputs, and reset scroll for captures. Actual price, volume and fundamentals are not invented; external chart remains opt-in, user CSV independent. Full tracing, live numerical verification rates, integration with PR #95 and final screenshot comparison remain open. New CI pending.

## Market explorer browser regression
Commit f434d47 passed frontend, backend and security checks but Chromium timed out finding the stock symbol selector by its exact accessible label. Add a stable explicit label association and accessible name, and assert the combobox is visible and changes to MSFT before checking the chart heading. No provider calls or skipped test assertions. New CI pending.

## Security follow-up
Commit aa8c7e2: frontend and Chromium passed, but aggregate CodeQL reported one new high-severity alert. The connector denied access to the exact annotation, so its root cause is unconfirmed. Harden the chart embed proactively: select from fixed prebuilt documents and fixed external URLs, reject unexpected DOM symbol values, escape script-delimiting characters. Preserve opt-in and iframe sandbox. Do not consider the alert resolved until the new CodeQL check passes or the exact annotation is reviewed.
