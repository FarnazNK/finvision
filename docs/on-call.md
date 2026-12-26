# Goals, alerts and on-call

## Goals

| Goal (last 7 days) | Target | Why |
| --- | --- | --- |
| Requests answered without a server error | 99% or more | Visitors get an answer |
| 95% of requests answered within | 3 seconds or less | The page feels quick |
| Age of the newest exchange rates | 5 days or less | Results use current data; weekends and holidays have no new rates |
| Weekly test of the live AI | 80% or more | Answers stay correct |

The first three are measured in [slo.py](../ai-service/app/slo.py) and shown on [System Health](https://farnaznk.github.io/finvision/system-health). With fewer than 100 requests, the first two say "not enough data" instead of guessing.

**Error budget:** 99% allows 1 failed request in 100. When the goal is missed, fix reliability before adding features.

## Who is on call

Farnaz Nasehi, best effort. This is a free project with one person, so there is no night or weekend cover and no promised response time.

## How alerts work

[A GitHub job](../.github/workflows/alerts.yml) checks the site every hour. If something is wrong, it opens one issue and assigns it to the person on call, and GitHub emails them. It stays quiet while the same problem continues, and closes the issue when the check passes. GitHub can start scheduled jobs late, so an alert may take more than an hour. If GitHub itself is down, there is no alert.

**Order of work:** website or server down first, then errors, then everything else.

## Website down

1. Open the [site](https://farnaznk.github.io/finvision/) yourself.
2. Check [GitHub status](https://www.githubstatus.com/).
3. Open the latest [deployment](https://github.com/FarnazNK/finvision/actions/workflows/pages.yml). If it failed, re-run it.
4. If a recent change broke it, revert that pull request on GitHub.

## Server down

1. Open [/health](https://finvision-api.vercel.app/health). It should say `ok`.
2. Check [Vercel status](https://www.vercel-status.com/), then the latest deployment in Vercel.
3. If a recent deployment broke it, use **Instant Rollback** in Vercel, then revert the pull request.

## Goals unavailable

The server runs but the goals cannot be read. Open [System Health](https://farnaznk.github.io/finvision/system-health). If the database section is also empty, check the Neon project: it may be paused or over its free limit.

## Errors

1. On System Health, find the day the errors happened.
2. In Vercel, open **Logs** and filter for status 500 and above. The free plan keeps logs for one hour, so look soon.
3. Status 503 usually means a data provider did not answer and nothing was saved yet.
4. The goal covers 7 days, so an old problem can keep it missed after it is fixed. Check that the last day has no new errors.

## Slow

1. Check whether one page is slow or all of them.
2. The first request after a quiet period is slower, because the server and database wake up.
3. If the AI is slow, set `FINVISION_LLM_PROVIDER=deterministic` in Vercel and redeploy. Code then answers without AI.

## Old rates

1. Check the [Bank of Canada](https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/) for newer rates. After a long holiday there may be none.
2. If there are, open the [daily data job](https://github.com/FarnazNK/finvision/actions/workflows/public-market-ingestion.yml) and re-run it.

## AI test

1. Open the latest [AI scores](https://github.com/FarnazNK/finvision/actions/workflows/live-ai-scores.yml) and read which questions failed.
2. If many say "code, api error", Cloudflare was busy. Run it again later.
3. If the AI chose badly, undo the latest prompt or model change.

## After an incident

Add a comment to the issue with four lines: what visitors saw, how long it lasted, the cause, and one change that would prevent it.
