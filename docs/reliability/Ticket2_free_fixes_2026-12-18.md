# Ticket 2: fixes and tests (18 Dec 2026)

Branch `staging`, not committed. Fixes tested locally with paid keys off: no OpenRouter credit used.
Type check passes; all 188 tests pass (12 new).

## Fixed

| Problem | Fix | Tested |
|---|---|---|
| No mobile screenshot ("Detached Frame", 9 stores) | Retry on a detached frame, then one more mobile shot in a new tab | 9 of 9 stores give a mobile shot (local) |
| Slow scans (6 stores) | Removed a second page load after the country switch | 4 stores: opening 27–29 s → 18–19 s (local) |
| No retry before the alert | Our-side failures (network, timeout, 502/503/504, browser crash) retry once, then alert. Store-caused failures (bad URL, password, 404, bot wall) alert at once | 7 unit tests. Needs the migration |
| Stuck report pages | A page with no answer for 8 min runs once more, then fails with its step | Unit tests |

Files: `lib/previewRetry.ts` (new), `lib/analyzeWebsiteStream.ts`, `lib/scanV2/capture.ts`,
`lib/scanJobs/retryOnce.ts` (new), `lib/scanJobs/sweepRules.ts`, `lib/scanJobs/takeover.ts`,
`app/api/scan/job/[id]/fail/route.ts`, `lib/fullReport/run.ts`, `lib/scanJobs/store.ts`.

## Tested on staging (18 Dec)

- Tab closed mid-scan: scan finished on the server, results email 92 s after the start.
- Bad URL: fails in 17 s with a clear error, Alerted: yes (12 min 40 s on 16 Dec).
- Password-protected store: fails in 20 s, Alerted: yes.
- 50 stores: 49 ran: 27 no issue, 18 with an issue, 3 failed, 1 stuck (bombas.com).

## Still open

1. Run the migration `supabase/scan_jobs_reliability.sql` (Louis). Retry needs it.
2. Check the mobile-screenshot and speed fixes on Vercel.
3. Force a network error to confirm one retry, then one alert.
4. Find the cause of the two ~8-minute scans.
5. Full report on 30 to 50 stores.

## OpenRouter credit needed

| Test | Runs | Estimated cost |
|---|---|---|
| Fixes above | No AI calls | $0 |
| Re-scan 9 "Detached Frame" + 6 slow stores on Vercel | 15 free scans | About $1.50 |
| Retry once, then alert | 2 to 3 scans | $0.20 to $0.50 |
| Checking results pages | Per view | About $0.10 each |
| **Subtotal** | | **$2 to $3** |
| Full report on 30 to 50 stores | 30 to 50 reports | $8 to $20 (estimate) |
| **Total** | | **$10 to $23** |
| Credit left (18 Dec) | | $11.44 |
