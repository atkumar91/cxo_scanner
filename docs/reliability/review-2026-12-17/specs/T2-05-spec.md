# T2-05 · Spec · Retry-once and stuck-job sweeper not verified on staging

Ticket 2 · What to do #4 and #6 · Priority: Medium · Fixable: Yes (check / process)

## Issue

The sweeper (retry once, then fail + alert) runs only as a Vercel cron on production. Staging jobs share the database, so production's sweeper closes them with production's code. The 16 Dec staging changes (10-minute heartbeat cap) only reach the sweeper once merged to main.

## Evidence (staging, 16–17 Dec 2026)

- vercel.json crons: /scan/api/followups/run every 5 min (production deployments only)
- lib/scanJobs/sweepRules.ts: STUCK_MS 6 min, MAX_RETRIES 1, MAX_BROWSER_MS 10 min
- Hang case could not be reproduced: bombas did not block on 16 Dec (done in 2m 46s)

## Requirements

- A stuck job is retried once, then failed with its step and one alert

## Implementation tasks (start only after approval)

1. After merge (Louis), watch one stuck job in the logs: retry, then fail + alert
2. Or call /scan/api/followups/run?dry=1 with CRON_SECRET to list what it would do

## Done when

- Log or admin page shows retry → failed + alerted for one stuck job

## Dependencies

- Merge to main (Louis)
- Vercel logs / CRON_SECRET

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T2-05-questions.md](../questions/T2-05-questions.md)
