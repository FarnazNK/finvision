# What a paid version still needs

Nothing here is on sale. This lists what is ready and what is missing.

| Part | Ready | Missing |
| --- | --- | --- |
| Saving | [WorkbookStore](../src/features/ledger/storage.ts), three calls that a database can implement. The browser version works today | Accounts, a database table, and a privacy policy |
| Daily alert | [dailyCheck](../src/features/alerts/dailyCheck.ts) finds shortfalls with the same forecast as the page and emails once for each. Tested with made-up accounts | A daily job to run it, stored accounts, and an email provider |
| Payments | A [pricing page](../src/pages/PricingPage.tsx) that says nothing is for sale | Prices, Stripe keys, and terms of sale |
| AI on a customer's own papers | The [plan checks](../src/features/wayout/plan.ts) work on any paper | Consent to send papers to an AI provider, masking, and a paid AI allowance |

## Daily check

1. Once each business day, after the Bank of Canada publishes, load the rates.
2. For each account, run the forecast for the next 90 days.
3. If a bill leaves the account short, email a link. The email has a date but no amounts or company names.
4. Remember that alert, so the same bill on the same date is not emailed twice. Forget it once the shortfall is gone.
