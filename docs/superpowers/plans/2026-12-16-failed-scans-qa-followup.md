# Failed scans and reports: QA follow-up plan

Ticket: "2 | Fix failed scans and reports". Spec (unchanged, still valid):
`docs/superpowers/specs/2026-12-14-failed-scans-and-reports-design.md`.
Date: 2026-12-16. Branch: `staging` only. No production changes.

This plan covers the five open questions raised on the ticket. Everything the spec already built
(steps, alerts, sweeper, watchdog, admin jobs page, "could not be checked") is committed on staging;
`npm test` 147/147 pass on 2026-12-16. What is missing: the test-run script, the 50-store run, the
problem list, the bellroy fix, the speed work, the migration and the three "Done when" checks.

## Rules for every task

- One task at a time. After each task: results, evidence (query output, screenshots, logs), issues.
  Explicit approval before the next task.
- **Supabase gate:** staging and production share one Supabase project. Any Supabase work (read
  queries included, test jobs that write rows, the migration) is named in the task and needs
  approval **before** it runs. Tasks marked 🔒 have this gate.
- No migration is run by the agent. Louis runs `supabase/scan_jobs_reliability.sql`.
- Louis-owned actions are not done by the agent: flag decisions, labels, promotes, merges.
- No result is claimed without evidence.

## The five questions → tasks

| Question | Answered / done by |
|---|---|
| Q1. How many of the 50 stores are run, where is the problem list? | T1 (count today), T5 + T6 (run and list) |
| Q2. Why did bellroy fail with "checkpoints 404", no step, no alert? | T1 + T2 (cause), T3 (fix) |
| Q3. Why are scans 3–4.5 min, target 1–2? | T1 (timing data), T7 (fix and re-measure) |
| Q4. The three "Done when" tests | T8 |
| Q5. Which migration is pending for the Step column, who runs it? | T1 (is it run?), T4 (Louis runs, agent verifies) |

## What is known so far (from code, not yet from data)

- **Q1:** 0 of 50 run for this ticket. `docs/test-stores.csv` has 32 stores from the earlier
  cart/checkout work (full reports only, 31 done, bombas failed). `docs/reliability/` and
  `scripts/reliability/` do not exist.
- **Q2:** the error is thrown in `lib/scanJobs/background.ts:30` (`rulesFor`) when
  `<selfOrigin>/scan/api/conversion-checkpoints` answers 404. That route never returns 404 itself,
  so the address is wrong. Main suspect: `.env.example:68` says
  `SCAN_SELF_URL=http://localhost:3000/scan`, but the code adds `/scan/api` itself, so the request
  goes to `/scan/scan/api/…` → 404. No step: the step write is skipped while the `step` column is
  missing (migration not run). No alert: without the `alerted_at` column the code still tries to
  send, so the send itself failed or was skipped (`RESEND_API_KEY` missing in that environment, or
  info@ in `NO_EMAIL_TO`).
- **Q3:** each background scan stores its time split in `scan_jobs.answers.timing` (`resolveMs`,
  `captureMs`, `judgeMs`, `stageMs`, `combineMs`, `totalMs`). Suspects from code: a full retry of
  capture + judge on any non-422 failure (doubles the time), fixed waits in capture, PageSpeed (up to
  55 s timeout), the second look on hard rules.
- **Q5:** `supabase/scan_jobs_reliability.sql` (`step`, `attempts`, `alerted_at`, index
  `scan_jobs_status_updated_idx`). Additive, idempotent, no data change. Whether it is already run is
  unknown until T1.

## Needed from Louis before T1

1. Approval of the 50-store list (below).
2. The staging URL to test against (Vercel staging deployment or local `npm run dev`).
3. A password-protected store URL for the forced-error test.
4. Budget for ~50 free scans + ~50 full reports (OpenRouter, Browserbase, PageSpeed).

## Tasks

### T1 🔒 Read-only diagnosis (Supabase reads only, no writes)
- Check the migration: `select step, attempts, alerted_at from scan_jobs limit 1` (error = not run).
- Q1: count jobs for this ticket's test addresses (`info+s01…s50@cxo.studio`) → expected 0.
- Q2: read bellroy's job row (status, error, step, answers, created/updated).
- Q3: time split of the last 50 finished background scans (`answers.timing`), median and p90 for
  each part.
- **Done when:** query output pasted in the task report, each of Q1/Q2/Q3/Q5 has a data-backed answer.

### T2 Staging configuration check (Vercel, names and shapes only, no values shown)
- Shape of `SCAN_SELF_URL` on staging (ends in `/scan` or not), `RESEND_API_KEY` present,
  `NO_EMAIL_TO` contains info@ or not. Vercel logs for the bellroy job.
- **Done when:** the cause of the bellroy 404 and the missing alert is confirmed by config or logs.

### T3 Fix bellroy's "checkpoints 404" (code on staging)
- Write a failing unit test first: `selfOrigin()` with `SCAN_SELF_URL` ending in `/scan` or `/`
  still gives the plain origin.
- Fix `selfOrigin()` to strip a trailing `/scan`; fix the `.env.example` comment.
- If T2 shows a wrong value in Vercel, give Louis the corrected value (the agent does not change
  Vercel env).
- **Done when:** test passes, `tsc` clean, 🔒 one bellroy free scan on staging ends `done` (or
  `failed` with a clear step and reason) — this writes one test job, so it needs the Supabase gate.

### T4 🔒 Migration (Louis runs it)
- The agent sends the SQL and the one-line instructions; Louis runs it in Supabase → SQL Editor.
- After Louis confirms: the agent re-runs the T1 column check.
- **Done when:** the three columns and the index exist; a new failed test job shows its step and
  `alerted_at`.

### T5 🔒 Test-run script + store list (code on staging, 3-store dry run writes test jobs)
- `scripts/reliability/stores.json` (the approved 50) and `scripts/reliability/run.mjs` (spec 7.9):
  free scan via `/start` flow with `info+sNN@cxo.studio`, full report via `POST /api/report/test`
  with `quiet: true`, a few at a time, writes the problem list from the admin API.
- **Done when:** dry run on 3 stores, each job visible on `/scan/admin/jobs` with status and step.

### T6 🔒 The 50-store run + problem list
- Run all 50. Write `docs/reliability/2026-12-problem-list.md`: store, step (capture, PageSpeed,
  judge, pin, checkout, email), error, time; problems ranked by count.
- **Done when:** 50/50 jobs in a final status (done or failed with reason), list written,
  admin-page screenshots attached.

### T7 Speed: from 3–4.5 min to 1–2 min
- Using T1 + T6 timings, name the slowest part; fix the top cause (one change at a time).
- **Done when:** 🔒 re-run of 10 stores, median total ≤ 2 min, before/after table.

### T8 🔒 The three "Done when" checks
1. Close the tab mid-scan (classic and URL-first flows): the scan finishes and the email arrives.
2. Forced errors: bad URL and the password-protected store → `failed`, clear reason and step on the
   admin page.
3. The alert email at info@cxo.studio arrives within 2 minutes of each forced error.
- **Done when:** admin-page screenshots plus email timestamps vs job `updated_at`, each under 2 min.

### T9 Fix the most common problems from T6
- Top problems by count, one fix per task, re-run the failing stores (🔒).
- **Done when:** before/after table, ticket "Done when" bullets all met. Merge to `main` is Louis's.

## Proposed 50-store list (for Louis's approval)

- 32 from `docs/test-stores.csv`: beardbrand, bellroy, bombas, brightland, cafedesguerriers.fr,
  chubbiesshorts, cornhole.dk, doreandrose, esteden.be, eu.hismileteeth, gigi-store.be, gymshark,
  huel, helmboots, kettleandfire, manscaped, na-kd, nuori, ohpolly, packagefreeshop, partakefoods,
  rothys, ruggable, sezane, skims, skinlovers, tenthousand.cc, tentree, thesill, tiege, tiptoe.fr,
  yellowleafhammocks.
- 6 named in the spec (knowledge docs): brooklinen, martinecosmetics, livemomentous,
  kyliejennercosmetics.eu, drinkolipop, loopearplugs.
- 9 new hard cases: allbirds.com, glossier.com, fashionnova.com, jeffreestarcosmetics.com (big brand,
  Cloudflare, heavy pop-ups); snocks.com, armedangels.com (DE), ecoalf.com (ES), velasca.com (IT),
  singularu.com (ES). All 9 confirmed Shopify on 2026-12-16 (response headers). Approved swaps:
  hawkersco.com → ecoalf.com (hawkersco is Salesforce Commerce Cloud), mrmarvis.com → singularu.com
  (mrmarvis answers 403 to every request, platform unknown).
- Test emails: store #NN uses `info+sNN@cxo.studio` (s01…s50). List approved by the user 2026-12-16.
- 3 forced errors: a non-existent domain, a password-protected store (URL from Louis), a non-Shopify
  site.
