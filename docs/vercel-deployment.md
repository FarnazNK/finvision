# Free portfolio API deployment on Vercel

Deploy only this personal portfolio demo on Vercel Hobby. The plan is free within
its quotas and is restricted to non-commercial personal projects. Do not enable
paid upgrades or paid model/data providers to run the demo.

## Project setup
1. Import this GitHub repository into your Vercel Hobby account.
2. Set Root Directory to `ai-service` and Framework Preset to FastAPI.
3. Do not use the frontend npm build command for this API project.
4. Set `DATABASE_URL` to your Neon **Free** pooled PostgreSQL URL, using
   `postgresql+psycopg://...` with `sslmode=require`.
5. Set `FINVISION_ALLOWED_ORIGINS=https://farnaznk.github.io`.
6. Leave `ANTHROPIC_API_KEY` and `FINNHUB_API_KEY` unset. AI stays off until you add the [Workers AI settings](setup.md#optional-cloudflare-workers-ai).
7. Deploy and copy the actual production URL returned by Vercel.

The application creates missing tables when it first needs them. It does not change existing ones. Reuse the existing
database; do not replace it with ephemeral SQLite. Database credentials belong
in Vercel environment variables, never in GitHub source or the browser bundle.

## Connect the frontend
Set GitHub repository variable `VITE_AI_SERVICE_URL` to the deployed API origin
(no path), then rerun the `Deploy public demo` workflow. The Pages build now uses
this variable. GitHub Pages requires this variable for backend features. Without it, production
uses same-origin requests rather than calling Render.

## Verify and update the resume
- `GET /health`: must return 200 and JSON.
- `GET /docs`: must display the interactive API reference.
- `GET /api/system/slo`: must return the goals, which shows that the database can be read.
- Open the Calculator, load the example and run **Find a way out**.
- Link the resume's Backend API label to the actual production URL plus `/docs`.
Do not guess a vercel.app hostname before deployment.

With a database, server copies share the rate limit, AI limits and circuit breaker. Without one,
each copy counts by itself. If an old Render service is still running, remove it through its
account controls once this one is verified, so that it cannot add charges.

The live-api-smoke workflow has its three API addresses written in
[the file](../.github/workflows/live-api-smoke.yml). Change them there if an address changes.
