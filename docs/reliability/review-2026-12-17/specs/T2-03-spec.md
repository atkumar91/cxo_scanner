# T2-03 · Spec · Alert email to info@cxo.studio not verified

Ticket 2 · What to do #6 / Done when C · Priority: High · Fixable: Yes (check)

## Issue

Failures now alert at once, but nobody has checked that the email arrives at info@cxo.studio and within 2 minutes.

## Evidence (staging, 16–17 Dec 2026)

- Bad URL test 16 Dec ~13:01 UTC (18:31 IST), job a7d70630-08b6-4074-8266-33856fee7d3d, status failed at once
- Admin page Alerted column: needs checking for that job
- Alert code: lib/scanJobs/alert.ts, lib/scanJobs/alertCore.ts

## Requirements

- Alert arrives within 2 minutes of the failure
- It names the store, the step and the error

## Implementation tasks (start only after approval)

1. Look for the alert in info@ (search the store name)
2. Compare the email time with the job time on the admin page
3. If missing: check Vercel logs for "[alert]" lines and the Resend dashboard

## Done when

- Email found, < 2 min after the failure, with store, step and error

## Dependencies

- Access to info@cxo.studio
- Vercel / Resend access if the email is missing

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T2-03-questions.md](../questions/T2-03-questions.md)
