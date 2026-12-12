# Figma workspace redesign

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
- [ ] Integrate PR #99 Market Explorer without duplicating provider work.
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
