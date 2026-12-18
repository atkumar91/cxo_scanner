# Job steps + admin jobs page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every scan/report job records the step it reached (and the step it failed at), and a key-protected admin page lists the last 50 scans and reports with status, step, time taken and error.

**Architecture:** Three new nullable columns on `public.scan_jobs` (migration run by hand in Supabase). Step writes are separate, best-effort updates so the code keeps working before the migration is run. The admin page is a client page over a new `LAB_KEY`-protected API route; all row shaping (grouping report pages under parents, time taken, filters, TSV export) lives in one pure module tested with `node --test`.

**Tech Stack:** Next.js 14 App Router (`basePath: /scan`), TypeScript, `@supabase/supabase-js` (service role), Node 23 (native type stripping for tests).

**Spec:** `docs/superpowers/specs/2026-12-14-failed-scans-and-reports-design.md` (sections 7.1, 7.2, 7.8). Only these sections are in scope; alerts, sweeper, watchdog and the test run are NOT.

## Global Constraints

- Work on branch `staging` in the existing checkout. **No `git push`, no merge, no commits** — leave changes in the working tree for the user to review.
- **Nothing existing may break.** No change to scan results, emails, statuses, retries or timings. Only additive writes.
- **Code must work before the migration is run** (staging and production share one Supabase). A missing `step` column must never make `failJob`, `completeJob`, `moveStatus` or any existing write fail.
- Step values (exact): `resolve`, `capture`, `pagespeed`, `judge`, `pin`, `checkout`, `email`, `finalize`.
- New columns (exact): `step text`, `attempts int not null default 0`, `alerted_at timestamptz`. Plus index `scan_jobs_status_updated_idx on (status, updated_at)`.
- Admin access: same rule as `app/api/admin/leads/route.ts` → `process.env.LAB_KEY?.trim()`, length ≥ 24, exact match of `?key=`. Never open without the key, previews included.
- No new npm dependencies. Tests: `npm test` with `.test.mjs` files importing pure `.ts` modules by explicit `.ts` path; those pure modules use no `@/` imports and only erasable TS syntax (no enums, no namespaces, no parameter properties).
- Verification for every task: `npx tsc --noEmit -p .` exits 0, `npx next lint` shows no new errors in touched files, `npm test` passes.

## Review Focus

1. **Migration not yet run** → every existing flow behaves exactly as today; step writes log one warning and are skipped. Test: `setStep` swallows a Supabase "column does not exist" error (Task 1 test with a fake client).
2. **`failJob` with a step on a job that is already `done`** → status stays `done` (today's `.neq('status','done')` guard), step not overwritten. Test in Task 1.
3. **Report with pages** → admin shows one row per report with its pages nested, not 4 unrelated rows; a report whose parent is outside the last 50 still groups correctly. Test in Task 2 (`groupJobs`).
4. **Running jobs** → time taken shows "running for Xm", not a negative or a frozen number; a `failed` job uses `updated_at − created_at`. Test in Task 2 (`timeTaken`).
5. **Rows that hold real emails and errors with HTML** → rendered as text (React escaping), TSV export strips tabs/newlines inside fields. Test in Task 2 (`toTsv`).

---

### Task 1: Step tracking (Agent 1)

**Files:**
- Create: `supabase/scan_jobs_reliability.sql`
- Create: `lib/scanJobs/steps.ts` (pure: types + helpers, no imports)
- Create: `tests/steps.test.mjs`
- Modify: `lib/scanJobs/store.ts` (types, `failJob`, new `setStep`)
- Modify: `lib/scanJobs/background.ts`, `lib/scanJobs/takeover.ts`, `lib/fullReport/run.ts` (call sites)

**Interfaces:**
- Produces (in `lib/scanJobs/steps.ts`):
  - `export type JobStep = 'resolve' | 'capture' | 'pagespeed' | 'judge' | 'pin' | 'checkout' | 'email' | 'finalize'`
  - `export const JOB_STEPS: readonly JobStep[]` (in the order above)
  - `export function isJobStep(x: unknown): x is JobStep`
  - `export function isMissingColumnError(message: string): boolean` — true for Postgres/PostgREST "column ... does not exist" / "Could not find the 'step' column" messages
- Produces (in `store.ts`):
  - `ScanJob` gains optional `step?: JobStep | null; attempts?: number; alerted_at?: string | null`
  - `export async function setStep(id: string, step: JobStep): Promise<void>` — separate update of `step` + `updated_at`, `.neq('status','done')`; never throws (logs `[scan-job] step not saved` once per process if the column is missing, otherwise warns)
  - `failJob(id: string, message: string, step?: JobStep): Promise<void>` — existing update unchanged; if `step` given, then `setStep` semantics on the same row but allowed while `failed` (write `step` where `id` matches and status is `failed`). Existing callers without a step keep identical behaviour.

- [ ] **Step 1: Write the migration** `supabase/scan_jobs_reliability.sql`: header comment in the style of `supabase/scan_jobs.sql` ("Run this ONCE … Safe to run again"), `alter table public.scan_jobs add column if not exists …` ×3, `create index if not exists …`. No data changes.
- [ ] **Step 2: Write failing tests** `tests/steps.test.mjs` (import `../lib/scanJobs/steps.ts`):
  - `JOB_STEPS` deep-equals the 8 values in order
  - `isJobStep('judge') === true`, `isJobStep('nope') === false`, `isJobStep(null) === false`
  - `isMissingColumnError('column scan_jobs.step does not exist') === true`; `isMissingColumnError("Could not find the 'step' column of 'scan_jobs' in the schema cache") === true`; `isMissingColumnError('duplicate key value') === false`
- [ ] **Step 3: Run** `npm test` → FAIL (module not found).
- [ ] **Step 4: Implement `steps.ts`.** Run tests → PASS.
- [ ] **Step 5: Add `setStep` and the `failJob` step parameter in `store.ts`** using `isMissingColumnError` to stay silent-but-logged when the migration is missing.
- [ ] **Step 6: Wire call sites** (only add `setStep`/step argument; do not change control flow, retries, or awaited ordering of existing writes; `setStep` is awaited but cannot throw):
  - `background.ts` `captureInBackground`/`runInBackground`: `resolve` before resolve-product, `capture` before the `/scan` call (in `runInBackground` the `/scan` phase `both` does capture + judge in one call: a failed `/scan` call fails with step `capture` when its status is 422, else `judge`), `email` before `sendResultsOnce`. `judgeInBackground`: `judge`. Every `failJob` here gets the step it was at.
  - `takeover.ts`: `capture` on take-over; `failJob(..., 'capture')` on server-run failure (the scan call is where it fails).
  - `fullReport/run.ts`: `runPage` → `capture` at start, failJob step `capture`; `locatePage` → `pin`; `finalize` → `finalize` on parent before completing, `email` before the buyer email; `kickoff` failure → step `resolve` (page picking); `startPageJob` start failure → `capture`; `sweepStuckReports` timeout → keep the job's current step (no step argument).
- [ ] **Step 7: Verify** `npx tsc --noEmit -p .` exit 0; `npx next lint --file lib/scanJobs/store.ts --file lib/scanJobs/background.ts --file lib/scanJobs/takeover.ts --file lib/fullReport/run.ts --file lib/scanJobs/steps.ts` no errors; `npm test` PASS; `git diff --stat` shows only the files listed.

### Task 2: Admin jobs page (Agent 2)

**Files:**
- Create: `lib/scanJobs/jobsView.ts` (pure, no imports)
- Create: `tests/jobsView.test.mjs`
- Create: `app/api/admin/jobs/route.ts`
- Create: `app/admin/jobs/page.tsx`

**Interfaces:**
- Consumes: `scan_jobs` columns `id, scan_id, created_at, updated_at, email, url, status, error, answers, step, alerted_at` (step/alerted_at may be absent before the migration).
- Produces (in `jobsView.ts`):
  - `export type JobRow = { id: string; scan_id: string; created_at: string; updated_at: string; email: string; url: string; status: string; error: string | null; step?: string | null; alerted_at?: string | null; answers?: { kind?: string; page?: string; prospect?: boolean; quiet?: boolean } | null }`
  - `export type JobKind = 'free' | 'report'`
  - `export type JobView = { id: string; kind: JobKind; store: string; email: string; status: string; step: string | null; error: string | null; createdAt: string; ms: number; running: boolean; alerted: boolean; test: boolean; link: string; pages: JobView[] }`
  - `export function kindOf(scanId: string): JobKind` — `report_` prefix → `report`, else `free`
  - `export function isTestJob(row: JobRow): boolean` — email matches `/\+test@|@cxo\.studio$/i` or `answers.quiet === true`
  - `export function timeTaken(row: JobRow, now: number): { ms: number; running: boolean }` — `done`/`failed`: `updated_at − created_at`; otherwise `now − created_at`, running true; never negative
  - `export function groupJobs(rows: JobRow[], now: number): JobView[]` — drops `answers.prospect`; report pages (`scan_id` contains `__`) nested under the parent with the same prefix before `__`; pages whose parent is not in `rows` become their own top-level row; newest first; link `/scan/results?id=<id>` for free, `/scan/report?id=<id>` for reports
  - `export function toTsv(views: JobView[]): string` — header `store\tkind\tstatus\tstep\terror\tseconds\tcreated`, one line per top-level row plus one per failed page; tabs/newlines in fields replaced by spaces
- API: `GET /scan/api/admin/jobs?key=…&filter=all|failed|test|real` → `{ jobs: JobView[] }`, 403 `{ error: 'Not allowed' }` without the key. Reads the 50 newest top-level jobs (`scan_id not like '%\_\_%'`, `scan_id` not prospects) then one query for their pages (`scan_id like '<parent>__%'` via `or` of the parent prefixes, max 50 prefixes). Selects `step, alerted_at` and, if Supabase answers with a missing-column error, retries the same query without them. `export const dynamic = 'force-dynamic'`, `runtime = 'nodejs'`.

- [ ] **Step 1: Write failing tests** `tests/jobsView.test.mjs` (import `../lib/scanJobs/jobsView.ts`):
  - `kindOf('report_cs_test_x') === 'report'`, `kindOf('bg_1') === 'free'`
  - `timeTaken({status:'done', created_at:'2026-01-01T00:00:00Z', updated_at:'2026-01-01T00:01:30Z',…}, anyNow)` → `{ ms: 90000, running: false }`; running job with `now` = created + 120 000 → `{ ms: 120000, running: true }`; `now` before `created_at` → `ms: 0`
  - `groupJobs`: parent `report_a` + `report_a__homepage` + `report_a__product` → 1 row, 2 pages; orphan page `report_b__product` alone → top-level row; prospect row dropped; order newest first
  - `isTestJob` true for `info+test@x.com`, `louis@cxo.studio`, `answers.quiet:true`; false for `jane@shop.com`
  - `toTsv`: header exact; an error `"a\tb\nc"` becomes `a b c`
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement `jobsView.ts`.** Run tests → PASS.
- [ ] **Step 4: Implement the API route** (key check copied from `app/api/admin/leads/route.ts`, own Supabase client like that file, filter applied after grouping).
- [ ] **Step 5: Implement the page** `app/admin/jobs/page.tsx` (`'use client'`, reads `key` from the URL, fetches `api('/admin/jobs?…')` from `@/lib/base`, style like `app/admin/leads/page.tsx`): filter tabs (All / Failed / Test / Real), table columns time · kind · store · email · status badge (done green, failed red, others amber) · step · time taken (`1m 30s`, or `running 4m`) · error (truncated, full on hover) · alerted · open link; report rows expand to show pages; "Copy as table" button copies `toTsv` to the clipboard; "Refresh" button. No auto-polling.
- [ ] **Step 6: Verify** tsc exit 0; lint clean on the 4 files; `npm test` PASS; `npm run dev` then `curl -s localhost:3000/scan/api/admin/jobs` → 403, `curl -s "localhost:3000/scan/api/admin/jobs?key=$LAB_KEY" | head -c 400` → JSON with `jobs` (needs `.env.local`; do not print the key).

### Task 3: Review (Agent 3, after 1 and 2)

- [ ] Read the spec sections 7.1/7.2/7.8, this plan, and `git diff` + new files.
- [ ] Check: Global Constraints and every Review Focus line; no change in behaviour of existing flows (diff of `background.ts`, `takeover.ts`, `run.ts` only adds step writes); the code is safe with and without the migration; admin route never returns data without the key; no secrets or emails logged.
- [ ] Run tsc, lint on touched files, `npm test`, `npx next build`.
- [ ] Report findings ranked by severity with file:line; do not edit code.
