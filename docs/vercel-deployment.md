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
5. Set a long random `FINVISION_JWT_SECRET` and
   `FINVISION_ALLOWED_ORIGINS=https://farnaznk.github.io`.
6. Leave `ANTHROPIC_API_KEY` and `FINNHUB_API_KEY` unset for the offline demo.
7. Deploy and copy the actual production URL returned by Vercel.

The application already creates its tables when imported. Reuse the existing
database; do not replace it with ephemeral SQLite. Database credentials belong
in Vercel environment variables, never in GitHub source or the browser bundle.

## Connect the frontend
The Pages workflow currently uses the explicit FinVision API origin. For other frontend builds set `VITE_AI_SERVICE_URL` to the verified API origin (no path). Never place a service credential in a Vite variable or frontend bundle.

## Verify and update the resume
- `GET /health`: must return 200 and JSON.
- `GET /docs`: must display the interactive API reference.
- Verify registration/login and portfolio persistence with synthetic test data.
- Link the resume's Backend API label to the actual production URL plus `/docs`.
Do not guess a vercel.app hostname before deployment.

The research document store and rate limiter are process-local and do not persist
across function instances. This is a limited portfolio demo. Verify the FinVision replacement before retiring an existing service. If a service key was ever exposed in a browser build, treat it as compromised and have the maintainer rotate it server-side; removing the build input does not revoke old keys.
