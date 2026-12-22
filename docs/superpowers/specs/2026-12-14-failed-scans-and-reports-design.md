# Fix failed scans and reports: design

Ticket: "2 | Fix failed scans and reports" (parent ticket sections 3 and 5).
Date: 2026-12-14. Branch: all work on `staging`, merged to `main` only when the whole ticket is done.

## 1. Why

A customer who pays €69 and gets no report is the worst outcome for the business. Louis is starting
distribution now, so real traffic will hit every weak spot of the free scan and the full report.
The goal is that **no scan or report ever disappears silently**: it either finishes, or it fails with a
reason the team sees within minutes.

## 2. Goals

1. Every scan job and report job ends as `done` or `failed` with a reason stored on the job in
   Supabase (`scan_jobs.status`, `scan_jobs.error`). Never stuck in an in-between status.
2. A report with one failed page (e.g. checkout) still finishes; that page/area says "could not be
   checked". Never a blank report.
3. On a failure: one retry, then an alert email to **info@cxo.studio** with the store, the step and
   the error. Same alert for a paid order with no finished report after 10 minutes.
4. An admin page: the last 50 scans and reports with status, step, time taken and error.
5. A test run on 30–50 different stores (free scan + full report), a written problem list
   (store, step, error), and the most common problems fixed.

## 3. Non-goals

- No change to how checkpoints are judged or what they say (rules live in Airtable, golden rule).
- No new queue system or infrastructure (no Inngest, no QStash). The existing Vercel functions, the
  5-minute cron and Supabase stay the mechanism.
- No customer-facing redesign of the results or report pages beyond the "could not be checked" state.
- No automatic refund flow. A failed paid report alerts a human; Louis decides what to do.

## 4. Anti-goals (would be a failure even if it "works")

- A buyer gets a report email for an empty or near-empty report.
- The team inbox gets flooded: the same job must alert **once**, not every cron run.
- A lead gets a results email for a scan where most checks did not run (today's `lowCoverage` guard
  in `lib/scanJobs/finish.ts` must keep working).
- A healthy, slow scan gets killed as "stuck" while it is still working.
- Test runs send follow-up / offer emails to test addresses or count against real store limits in a
  way that blocks the test.

## 5. How it works today (what this builds on)

- **Jobs table:** `public.scan_jobs` (`supabase/scan_jobs.sql`, `lib/scanJobs/store.ts`).
  Statuses: `running | server | capturing | captured | judging | done | failed`. `error` text exists.
  No column for the failing step and no "alerted" marker.
- **Free scan, background path** (`lib/scanJobs/background.ts`, URL-first `/start`): `capturing →
  judging → done/failed`. Capture/scan is already retried once (except 422 = page can't be scanned).
  `failJob` stores the error but **sends no alert**. If the function dies (timeout, crash), the job
  stays `capturing`/`judging` forever: **no sweeper covers free scans**.
- **Free scan, classic path** (browser runs it, heartbeat; `lib/scanJobs/takeover.ts`): server takes
  over when the tab goes quiet (`watch` for 2 min, then the `leave` beacon). If both are missed the
  job stays `running` or `server` forever.
- **Full report** (`lib/fullReport/run.ts`): parent job `report_<orderId>` + one job per page
  (`__homepage`, `__category`, `__product`). Pages retry once; `finalize()` closes the report with
  the pages that succeeded; `sweepStuckReports()` (5-min cron, `app/api/followups/run`) fails pages
  quiet for 8 minutes. `alertTeam()` emails `FEEDBACK_TO || EMAIL_REPLY_TO`, not info@cxo.studio,
  and without a step name.
- **Paid order start** (`lib/fullReport/order.ts`): Stripe webhook or thank-you page, whoever is
  first. **Nothing checks** that a paid Stripe session actually got a report.
- **Capture errors:** `PageCheckError` codes `not_found | redirected | blocked | unreachable`
  (`lib/scanV2/capture.ts`), returned as HTTP 422 by `/api/scan`.
- **Existing low-coverage alert:** `finishJob` emails info@cxo.studio when most checks are
  "couldn't check" (classic path only).
- **Admin:** `/admin/leads` behind `LAB_KEY` (≥ 24 chars). No jobs page.
- **Test report without paying:** `POST /api/report/test` (CXO studio and `+test` emails only,
  `quiet: true` skips the buyer email).

## 6. Approaches considered

- **A. Safety net first, then the 50-store run, then fixes. (Chosen.)** Build step tracking, the
  sweeper, alerts and the admin page first. Then every failure in the test run is recorded on the job
  automatically, and the admin page *is* the problem list. Costs ~1 day before the first test run.
- **B. 50-store run first, then fixes.** Faster first numbers, but errors are collected by hand from
  Vercel logs and stuck jobs look like slow jobs, so the problem list would be incomplete.
- **C. Move jobs to a real queue (Inngest/QStash) with built-in retries.** Most robust long term,
  but new infrastructure and a rewrite of a working pipeline right before launch. Rejected for now.

A was chosen by Claude (the user did not pick between A and B; recommended in conversation).

## 7. Design

### 7.1 Data: two new columns on `scan_jobs`

New migration `supabase/scan_jobs_reliability.sql` (idempotent, run once in Supabase SQL editor):

| Column | Type | Meaning |
|---|---|---|
| `step` | text, null | Last step the job reached: `resolve`, `capture`, `pagespeed`, `judge`, `pin`, `checkout`, `email`, `finalize`. Set as the job advances; on failure it names where it failed. |
| `alerted_at` | timestamptz, null | Set when the info@ alert for this job was sent. An alert is sent only if this is null (one alert per job, ever). |
| `attempts` | int, default 0 | How many times the job was run (for "retry once" from the sweeper). |

Plus an index on `(status, updated_at)` for the sweeper.

`failJob(id, message, step?)` gains the step. Error messages are stored short and human-readable
(e.g. `capture: blocked (bot wall)`, `judge: OpenRouter 402 out of credits`).

### 7.2 Step tracking

Each pipeline sets `step` as it moves (cheap `update` on the job):

- background free scan: `resolve` → `capture` → `judge` → `email`
- classic free scan (server takeover): `capture` → `judge` → `email`
- report page: `capture` (incl. PageSpeed + checkout via Browserbase inside `/api/scan`) → `pin`
  → done; parent: `finalize` → `email`

`pagespeed` and `checkout` are sub-steps inside one `/api/scan` call. They are recorded in the error
text when that sub-step is the cause (the scan route already knows which sub-step threw), not as
separate status updates.

### 7.3 One retry, then fail with a reason

- Keep the existing in-function retries (capture/scan once; report page once).
- **Sweeper retry (free scans only):** a free scan that died silently (see 7.4) and has
  `attempts < 2` is re-run once from the start. Report pages get **no** sweeper retry: they already
  retry inside `runPage`, and a second 8-minute wait would break the 10-minute paid promise. A dead
  report page is failed and the report closes with "could not be checked" for it. *(Claude's call,
  after the builder check: keeps every check inside its time limit.)*
- 422 `PageCheckError` (bad URL, password page, bot wall, 404) is **not** retried: it fails
  immediately with a clear reason, so the "forced error → alert within 2 minutes" check passes.

### 7.4 Sweeper: nothing stays stuck

Extend the 5-minute cron (`app/api/followups/run` → new `sweepStuckJobs()` next to
`sweepStuckReports()`):

| Job kind | Considered stuck when | Action |
|---|---|---|
| Free scan (`bg_…` or classic) in `running`, `server`, `capturing`, `captured`, `judging` | no `updated_at` change for **5 minutes** | retry once (7.3), else `failed` with `timed out at <step>` |
| Report page | quiet **8 minutes** (as today) | `failed` with `timed out at <step>`; then `finalize()` |
| Report parent with no pages | **8 minutes** after creation (as today) | `failed`, alert |

Exception: a background scan in `captured` waiting for the visitor's email is **not** stuck (the
visitor is still answering questions). It is only failed after 60 minutes with no email, silently
(no alert: the visitor left, nothing broke).

Thresholds are constants at the top of the sweeper so they can be tuned after the test run.

### 7.5 Alerts to info@cxo.studio

One function, `alertFailure(job, { step, error })` in `lib/scanJobs/alert.ts`:

- To: `info@cxo.studio` (constant, as the ticket says; `FEEDBACK_TO` keeps its other uses).
- Subject: `Scan failed · <store> · <step>` or `Report failed · <store> · <step> · PAID|sandbox|test`.
- Body: store URL, customer email, step, error, time taken, link to the job on the admin page, link
  to results/report page.
- Sent once per job (`alerted_at` guard). For a report, the alert is on the parent and lists every
  failed page (reuse today's `reportProblems()` text).
- Called from: `failJob` call sites after the final attempt, the sweeper, `finalize()` (replaces
  today's `alertTeam` recipient), and the paid-order watchdog.
- Test-run jobs (`quiet` reports, `+test`/CXO test addresses) still alert, but the subject is
  prefixed `[TEST]` so the inbox can filter them.

### 7.6 Paid order watchdog (10 minutes)

In the same cron: list Stripe Checkout sessions created in the last 2 hours with
`payment_status = paid` and `metadata.product = full_report`. For each:

- no `scan_jobs` row with `scan_id = report_<session id>` and the session is > 10 min old → try
  `startPaidReport(session)` once, and alert `Paid order without a report`.
- a parent job exists but is not `done` 10 min after payment → alert once (`alerted_at`) with its
  pages' status. (The sweeper keeps working on it in parallel.)

### 7.7 "Could not be checked" instead of blank

- A report finalizes with the pages that succeeded (already true). The report page
  (`app/report`) shows each missing page and each mostly-unknown area (cart, checkout) as a clear
  block: "This page could not be checked" + short reason in plain words. Never an empty section.
- If **no** page succeeded: no "report ready" email to the buyer; parent `failed`; alert. The buyer
  keeps today's failed state on the report link ("We couldn't finish your report… we've been
  notified", `app/report/page.tsx`), which already fits. *(Claude's call.)*
- Free scan: unchanged rule: never email a lead a score built on a few checks (`lowCoverage`); the
  background path gets the same guard (today only the classic path has it).

### 7.8 Admin page: last 50 jobs

- Page: `app/admin/jobs/page.tsx` → `/scan/admin/jobs?key=LAB_KEY`.
- API: `app/api/admin/jobs/route.ts`, same `LAB_KEY` check as `app/api/admin/leads/route.ts`.
- Shows the last 50 rows of `scan_jobs`, newest first, **parents only** for reports (pages folded
  under their report, expandable). Excludes `prospect` jobs.
- Columns: time, kind (free scan / report), store, email, status (badge), step, time taken
  (`updated_at − created_at` for done/failed, "running for Xm" otherwise), error, alerted (yes/no),
  link to results/report.
- Filters: all / failed only / test only / real only.
- "Copy as table" button: exports store, step, error as tab-separated text = the problem list.

### 7.9 Test run (50 stores)

- **Where:** the staging deployment, same Supabase (jobs are marked test by email).
- **Free scans:** go through the real URL-first `/start` flow with addresses
  `info+s01@cxo.studio` … `info+s50@cxo.studio`. **Not** `+test`: those are routed to the classic
  lab scan, not the customer path. Test-run jobs are marked `answers.reliabilityTest = true` (set by
  the run script through a `LAB_KEY`-protected parameter). That flag exempts them from
  `DOMAIN_DAILY_LIMIT`, follow-up/offer emails and lead stats, drives the admin page's test filter and
  the `[TEST]` alert prefix. *(Claude's call: no change to how real `info+` addresses behave.)*
- **Full reports:** `POST /api/report/test` with `quiet: true` for each store (same run as a paid
  order, no buyer email).
- **Paid path once:** one real Stripe **sandbox** order, to prove webhook → report → email, and one
  sandbox order where the report is forced to fail, to prove the 10-minute watchdog.
- **Script:** `scripts/reliability/run.mjs` reads `scripts/reliability/stores.json`, starts the free
  scans and reports a few at a time, waits, and writes `docs/reliability/2026-12-problem-list.md`
  from the admin API (store, step, error, time). Runs from a laptop against the staging URL.
- **Store list** (`stores.json`, ~50): the 16 stores in `scripts/eval/pages.json` + stores already
  used in the knowledge docs (brooklinen, martinecosmetics, tiptoe.fr, livemomentous,
  kyliejennercosmetics.eu, drinkolipop, loopearplugs) + new ones to reach 50, covering: big
  Shopify Plus brands, bot walls/Cloudflare challenge, heavy pop-ups/age gates, slow app-heavy themes,
  more non-English (DE/ES/IT), and 3 forced errors (bad URL, password-protected store, non-Shopify
  site). **The final list is approved by Louis before the run.**

### 7.10 Done when (acceptance checks)

1. 50 test stores run; `docs/reliability/2026-12-problem-list.md` written; the top problems
   (by count) fixed and re-run.
2. Closing the tab mid-scan (classic and URL-first flows): the scan finishes and the email arrives.
3. Bad URL and password-protected store: job shows `failed` + clear reason + step on the admin page,
   alert email at info@ within 2 minutes.
4. Force-kill a report page (e.g. a test flag that makes `runPage` hang): within ~10 minutes the
   report closes with "could not be checked" for that page and one alert arrives.
5. No job in the admin page older than 15 minutes is in a non-final status, except background
   scans in `captured` still waiting for the visitor's email (failed silently after 60 minutes).

## 8. Order of work

1. Migration + `step`/`attempts`/`alerted_at` in `store.ts`.
2. `alertFailure` + wire into existing fail points (incl. replacing `alertTeam`'s recipient).
3. Sweeper for free scans + retry-once; paid-order watchdog.
4. Admin jobs page + API.
5. "Could not be checked" states on the report page; `lowCoverage` guard on background scans.
6. Test-run script + store list (Louis approves) → run → problem list.
7. Fix the most common problems; re-run the failing stores; run the 5 acceptance checks.
8. Merge staging → main.

## 9. Constraints

- Vercel function limits: `/api/scan` 300 s; cron route 120 s. The sweeper must do small, bounded
  work per run (≤ 200 jobs, retries fire-and-forget via the existing internal endpoints).
- Region `fra1`; Browserbase for checkout; OpenRouter credits (a 402 must fail fast with a clear
  reason, as staging already does).
- Emails via Resend (`lib/email/send.ts`), from info@cxo.studio.
- No secrets or customer emails in logs beyond what is already logged.

## 10. Left to the builder

- Exact wording of the "could not be checked" block (EN + FR), following existing report copy.
- Admin page styling (match `/admin/leads`).
- How the sweeper re-runs a classic free scan (likely `runScanOnServer` + `finishJob`).
- Which sub-step names `/api/scan` reports in its error text for PageSpeed and checkout.

## 11. Open points

- **Store list:** Louis to provide or approve the 50 stores.
- **Test-run cost:** ~50 free scans + ~50 full reports on OpenRouter/Browserbase/PageSpeed. Louis to
  confirm the budget before step 6.
