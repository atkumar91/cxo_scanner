# "This Looks Wrong" Flags Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A store owner flags any finding on the free results page or the report; the flag shows up in the
lab with the screenshots the AI used; Louis decides right/wrong and that decision becomes a lab label the
accuracy table counts; the lab table shows flags per checkpoint over the last 30 days.

**Architecture:** Every customer scan is already a lab scan (`app/api/scan/route.ts:1261–1283`), so a flag is
a small JSON record pointing at that lab scan (`labId` + checkpoint), stored as a versioned folder in the lab
bucket like labels and decisions. All rules a test can pin live in one pure module `lib/lab/flagRules.ts`;
`lib/lab/flags.ts` does the storage and job lookups; routes and pages stay thin.

**Tech Stack:** Next.js 14.2.5 (basePath `/scan`), TypeScript 5.5, Supabase storage (lab bucket via
`lib/lab/store.ts`), Node 24 test runner with type stripping (`npm test` = `node --test tests/*.test.mjs`).

**Specs:**
- `docs/superpowers/specs/2026-12-14-flags-capture-design.md` (items 1+2)
- `docs/superpowers/specs/2026-12-14-flags-lab-page-design.md` (item 3)
- `docs/superpowers/specs/2026-12-14-flags-decision-design.md` (item 4)
- `docs/superpowers/specs/2026-12-14-flags-accuracy-column-design.md` (item 5)

## Global Constraints

- Branch `feat/looks-wrong-flags` (from `staging` at `2197b88`). Commit per task, **locally only**: no push,
  no PR, no deploy unless the user says so.
- **No token usage:** no step runs `/api/scan`, a lab re-judge, the second judge, or anything else that calls
  OpenRouter, Gemini or Browserbase. This feature itself calls no AI. Checks that would need a fresh scan are
  listed in the handoff (Task 7) instead.
- **No writes to the shared lab bucket or `scan_jobs` during verification:** local Supabase is production's.
  Verification uses unit tests and the routes' refusal paths (400/403/404), which write nothing. Any
  write-path check is deferred to the handoff.
- No new npm dependencies. `lib/lab/flagRules.ts`: **no imports**, never throws, type-strippable TypeScript.
- Flag storage: folder `flags/<safeId(labId)>__<safeId(checkpoint)>` in the lab bucket, via the store's own
  `writeVersion` / `readLatest` (same as `labels/`, `decisions/`). No Supabase table, no migration.
- Comment ≤ 300 chars; decision "why" ≤ 500 chars. Customer email never copied into a flag.
- Owner decisions (2026-12-14): link on every shown row (fail, pass, couldn't check; not locked rows); both
  "AI was right" and "AI was wrong" save a label; labels on free scans count like any label; label mode
  `review`; report flags keep emailing the team, free-scan flags don't; lab only, no Airtable sync;
  flagged-but-unlabelled checkpoints not in the table; no customer email shown; Flags page defaults to
  Undecided, newest first.
- Lab routes: `labAllowed(req.nextUrl.searchParams.get('key'))` → 403 otherwise (lab convention).
- `npx tsc --noEmit` and `npm test` pass after every task. `npm run lint` is not configured; don't run it.
- Browser checks by Claude use the cmux browser, never Chrome.
- Line numbers below are as of `2197b88`.

## Review Focus

1. A flag request that sends its own `answer`/`reason` → ignored; answer and reason always come from the
   job's stored results. Test in Task 1 (`flagFromRow`).
2. A job that is not `done` (running, failed) or has no snapshot → 404, nothing written. Test in Task 2
   (route refusal checked locally).
3. A report flag on a cart, checkout or store-wide checkpoint → found in the **product** page job, not the
   page the buyer was looking at. Test in Task 1 (`pageJobFor`).
4. "AI was right" on a `couldn't check` answer → no label written, flag marked decided. Test in Task 1
   (`labelForDecision`).
5. The same scan + checkpoint flagged twice → one record, comment and `updatedAt` change, first `at` kept.
   Test in Task 1 (`mergeFlag`).

---

### Task 1: Pure flag rules (`lib/lab/flagRules.ts`)

Specs: capture §3.1–3.3, decision §3.1, column §3.

**Files:**
- Create: `lib/lab/flagRules.ts`, `tests/flagRules.test.mjs`
- Modify: `app/api/scan/route.ts:1266` (use `labIdFor`)

**Interfaces (Produces):**
```ts
export type FlagSource = 'test' | 'free' | 'report'
export type FlagAnswer = 'pass' | 'fail' | 'na' | 'unknown'
export type FlagLabel = 'pass' | 'fail' | 'na'
export type LabFlag = { labId: string; checkpoint: string; title: string; url: string; source: FlagSource; answer: FlagAnswer; reason: string; comment: string; where: 'results' | 'report'; at: string; updatedAt: string; decision?: { verdict: 'right' | 'wrong'; label?: FlagLabel; previous?: string; why?: string; at: string } }
export function labIdFor(source: FlagSource, scanId: string | null | undefined, reportJob?: string | null, now?: number): string
export function sourceOf(job: { email?: string | null; scan_id: string }, isTest: boolean): FlagSource
export function flagFromRow(row: { ruleId: string; ruleTitle?: string; status?: string; passed?: boolean; reason?: string }, ctx: { labId: string; url: string; source: FlagSource; where: 'results' | 'report'; comment: string; now: string }): LabFlag
export function mergeFlag(existing: LabFlag | null, next: LabFlag): LabFlag
export function pageJobFor(checkpoint: string, pages: { id: string; results: { ruleId: string }[] }[]): string | null
export function labelForDecision(answer: FlagAnswer, verdict: 'right' | 'wrong', picked?: FlagLabel): { label: FlagLabel | null } | { error: string }
export function flagCounts(flags: LabFlag[], now: Date, days?: number): Record<string, { total: number; undecided: number }>
export function groupFlags(flags: LabFlag[], undecidedOnly: boolean): { checkpoint: string; title: string; flags: LabFlag[] }[]
```

- [ ] **Step 1: Write the failing tests** (`tests/flagRules.test.mjs`, imports `../lib/lab/flagRules.ts`):
  - `labIdFor('test', 'abc')` → `'abc'`; `labIdFor('test', '', null, 5)` → `'scan-5'`;
    `labIdFor('free', 'job/1.x')` → `'free-job1x'`; `labIdFor('report', 'report_ab__product')` →
    `'paid-report_ab__product'`; `labIdFor('report', '', 'uuid-1')` → `'paid-uuid-1'` (same as `route.ts:1266`).
  - `sourceOf({ scan_id: 'report_a__product' }, false)` → `'report'`; `sourceOf({ scan_id: 'x' }, true)` →
    `'test'`; else `'free'`.
  - `flagFromRow`: status `'fail'` → answer `fail`; no status and `passed: true` → `pass`; status `'unknown'`
    → `unknown`; reason copied from the row; comment trimmed to 300; `at === updatedAt === now`.
    Review Focus 1: the context has no answer field, so a body's answer cannot reach the flag.
  - `mergeFlag(existing, next)`: keeps `existing.at` and `existing.decision`, takes `next.comment` and
    `next.updatedAt`; `mergeFlag(null, next)` → `next`.
  - `pageJobFor('rec1', [{ id: 'home', results: [{ ruleId: 'x' }] }, { id: 'prod', results: [{ ruleId: 'rec1' }] }])`
    → `'prod'`; not found → `null`.
  - `labelForDecision`: every row of decision spec §3.1, e.g. (`fail`,`right`) → `fail`; (`fail`,`wrong`) →
    `pass`; (`fail`,`wrong`,`na`) → `na`; (`na`,`wrong`) → error; (`na`,`wrong`,`pass`) → `pass`;
    (`unknown`,`right`) → `{ label: null }`; (`unknown`,`wrong`) → error; (`unknown`,`wrong`,`na`) → `na`;
    (`pass`,`wrong`,`pass`) → error (the same answer is not "wrong").
  - `flagCounts`: flags at 29 days and 31 days → only the 29-day one; undecided counted apart; two checkpoints
    kept apart.
  - `groupFlags`: groups ordered by newest `updatedAt`, flags newest first inside; `undecidedOnly` drops
    decided flags and empty groups.

- [ ] **Step 2:** `npm test`. Expected: FAIL, `Cannot find module …flagRules.ts`.
- [ ] **Step 3: Implement** `lib/lab/flagRules.ts`. `labIdFor` reproduces `route.ts:1266` exactly, including
  the unsanitised test id. Then replace the inline expression in `route.ts:1266` with
  `labIdFor(labSource, scanId, reportJob)`.
- [ ] **Step 4:** `npm test`, `npx tsc --noEmit`. Expected: pass.
- [ ] **Step 5: Commit** `"Flags: pure rules (lab id, flag record, decision label, counts, grouping)"`.

### Task 2: Store flags and accept them (`POST /scan/api/flags`, report feedback)

Spec: capture §3.1, §3.3.

**Files:**
- Modify: `lib/lab/store.ts` (add `saveFlag`, `getFlag`, `listFlags`)
- Create: `lib/lab/flags.ts`, `app/api/flags/route.ts`
- Modify: `app/api/report/feedback/route.ts` (record the flag on `kind: 'wrong'`)

**Interfaces:**
- Consumes: Task 1's `LabFlag`, `labIdFor`, `sourceOf`, `flagFromRow`, `mergeFlag`, `pageJobFor`.
- Produces: `saveFlag(f: LabFlag)`, `getFlag(labId, checkpoint): Promise<LabFlag | null>`,
  `listFlags(limit = 500): Promise<LabFlag[]>` (folders under `flags/`, newest version each);
  `recordFlag(input: { jobId: string; checkpoint: string; comment?: string; where: 'results' | 'report' }): Promise<{ ok: true } | { status: 400 | 404; error: string }>`.

- [ ] **Step 1:** Store functions with `writeVersion` / `readLatest`, folder per Global Constraints.
- [ ] **Step 2:** `recordFlag`: `getJob(jobId)` → must be `status === 'done'` with `snapshot.results`
  (Review Focus 2 → 404). For a report parent job (`scan_id` starts `report_` and has no `__`): load its page
  jobs (`listJobsByPrefix(`${scan_id}__`)`), `pageJobFor` picks the page holding the checkpoint (Review Focus
  3). Row must exist in that job's results (404). `labId = labIdFor(sourceOf(job, isTestEmail(job.email)), job.scan_id)`,
  then `saveFlag(mergeFlag(await getFlag(...), flagFromRow(row, …)))`.
- [ ] **Step 3:** `POST /scan/api/flags` `{ jobId, checkpoint, comment? }` → `recordFlag(..., where: 'results')`;
  400 on a missing/odd `jobId` (`/^[0-9a-f-]{36}$/i`) or `checkpoint` (`/^rec[a-zA-Z0-9]{8,20}$/`).
  `runtime = 'nodejs'`, `dynamic = 'force-dynamic'`.
- [ ] **Step 4:** `/api/report/feedback`: when `kind === 'wrong'` and `ruleId` is set, call
  `recordFlag({ jobId: reportId, checkpoint: ruleId, comment: message, where: 'report' })` before the email;
  a failed record is logged, never blocks the email (G4).
- [ ] **Step 5: Verify (no writes):** `npx tsc --noEmit`, `npm test`; against the local dev server:
  `POST /scan/api/flags` with `{}` → 400; with a random UUID `jobId` and a valid-looking checkpoint → 404.
- [ ] **Step 6: Commit** `"Flags: stored in the lab bucket, accepted from the results page and the report"`.

### Task 3: The "This looks wrong" link

Spec: capture §3.4.

**Files:**
- Create: `app/components/FlagLink.tsx`
- Modify: `app/results/page.tsx` (`:95`, `:544`), `lib/scanJobs/client.ts` (write `scanJobId`),
  `app/report/page.tsx:669-695` (`FlagWrong` label text)

**Interfaces:**
- Consumes: `POST /scan/api/flags` (Task 2).
- Produces: `<FlagLink jobId={string} checkpoint={string} />`: idle "This looks wrong" → one-line input
  (maxLength 300, placeholder "What did we get wrong? (optional)") + Send / Cancel → "Thanks, we'll look at
  this one." or "Not sent. Try again." Uses `api('/flags')` from `lib/base.ts`.

- [ ] **Step 1:** `startScanJob` saves the job id to `localStorage.scanJobId` when the job is created (in the
  same try/catch style as its other `localStorage` writes).
- [ ] **Step 2:** Results page: `jobId = ?id= || localStorage.scanJobId`; render `<FlagLink>` under each
  shown finding next to `CheckpointResultBody` (`:544`); none on locked rows; none when there is no `jobId`.
- [ ] **Step 3:** Report `FlagWrong`: button text "This looks wrong" (was "Is this wrong? Tell us"); payload
  unchanged (the server finds the page job).
- [ ] **Step 4:** `npx tsc --noEmit`. Visual check of the component in isolation is optional and only through
  the cmux browser; a full results page needs a stored scan, so the end-to-end check is in the handoff.
- [ ] **Step 5: Commit** `"Results and report: a This looks wrong link on every finding"`.

### Task 4: Lab Flags page

Spec: lab page §3.

**Files:**
- Create: `app/api/lab/flags/route.ts` (GET), `app/api/lab/flags/images/route.ts` (GET),
  `app/lab/flags/page.tsx`
- Modify: `app/lab/page.tsx` (header link next to Disputes / Drafts / Queue)

**Interfaces:**
- Consumes: `listFlags`, `groupFlags`, `getTestScan`, `imageUrls`.
- Produces: `GET /scan/api/lab/flags?key=&all=1&checkpoint=` → `{ groups }` (undecided only unless `all=1`;
  one checkpoint when `checkpoint` is set); `GET /scan/api/lab/flags/images?key=&labId=` → `{ images: string[] }`.

- [ ] **Step 1:** Both routes, `labAllowed` → 403; images route 404 when the lab scan is missing.
- [ ] **Step 2:** Page: client component in the style of `app/lab/disputes/page.tsx`; key from `?key=`;
  Undecided / All toggle; group header (title, count, undecided count); rows (store host link, source chip,
  date, answer + reason, comment or "no comment", decision state); row opens to lazy images + link to
  `/scan/lab/<labId>`; empty state "No flags yet".
- [ ] **Step 3: Verify (no writes):** `npx tsc --noEmit`; local `GET /scan/api/lab/flags` without key → 403,
  with key → 200 and `groups` (empty or existing flags, read-only).
- [ ] **Step 4: Commit** `"Lab: Flags page, grouped by checkpoint, with the scan's screenshots"`.

### Task 5: Decide a flag

Spec: decision §3.

**Files:**
- Create: `app/api/lab/flags/decide/route.ts`
- Modify: `app/lab/flags/page.tsx` (buttons, pick, why, undo)

**Interfaces:**
- Consumes: `labelForDecision`, `getFlag`, `saveFlag`, `getLabels`, `saveLabels`, `getNotes`, `saveNotes`,
  `addDecision`, `getModes`, `saveModes`.
- Produces: `POST /scan/api/lab/flags/decide?key=` `{ labId, checkpoint, verdict: 'right' | 'wrong' | 'undo', label?, why? }`
  → `{ ok: true, label: FlagLabel | null, replaced?: string }`.

- [ ] **Step 1:** Route: `labAllowed` → 403; flag and lab scan must exist → 404; `labelForDecision` error →
  400. On a label: remember the previous label in `decision.previous`, `saveLabels`, mode `review` via
  `saveModes`, note via `saveNotes` when `why`, `addDecision(checkpoint, { winner: verdict === 'wrong' ? 'you' : 'scanner', … })`.
  Always `saveFlag` with `decision`. `undo`: restore `decision.previous` (or remove the label when there was
  none), clear `decision`.
- [ ] **Step 2:** Page: "AI was right" · "AI was wrong"; Pass / Fail / Not relevant pick shown when the table
  needs it (or to pick `na`); optional "why"; after saving "Labelled <label>" (+ "replaced <old>") and Undo.
- [ ] **Step 3: Verify (no writes):** `npx tsc --noEmit`, `npm test`; local POST without key → 403; with key
  and a made-up `labId` → 404.
- [ ] **Step 4: Commit** `"Lab: decide a flag; the decision is a lab label the accuracy table counts"`.

### Task 6: "Flags 30d" column

Spec: column §3.

**Files:**
- Modify: `app/api/lab/scans/route.ts:15-44` (add `flags30`), `app/lab/page.tsx` (`AccRow` `:20`, the table)

**Interfaces:**
- Consumes: `listFlags`, `flagCounts`.
- Produces: response field `flags30: Record<checkpoint, { total: number; undecided: number }>`.

- [ ] **Step 1:** Route adds `flags30` (a `listFlags` failure → `{}` and a console warning, never a 500).
- [ ] **Step 2:** Table column "Flags 30d": `total`, `(n new)` when undecided; links to
  `/scan/lab/flags?checkpoint=<id>&key=…`; sortable like the other columns; `0` shown as `–`.
- [ ] **Step 3:** `npx tsc --noEmit`; local `GET /scan/api/lab/scans?key=…` returns `flags30` (read-only).
- [ ] **Step 4: Commit** `"Lab: flags in the last 30 days per checkpoint"`.

### Task 7: Docs, changelog, handoff

**Files:**
- Modify: `docs/how-it-works.md` (report + lab sections), `knowledge/CHANGELOG.md` (new entry, branch not merged),
  `docs/checkpoints-and-testing.md` (Flags page in the lab list)
- Create: `docs/superpowers/handoffs/2026-12-14-looks-wrong-flags-handoff.md`

- [ ] **Step 1:** Docs and changelog in their existing styles (Why / What / Undo).
- [ ] **Step 2:** Handoff in the shape of `docs/superpowers/handoffs/2026-12-14-cart-checkout-handoff.md`:
  status, files, commits, local setup, what each task built, **owner decisions** (Global Constraints list),
  **token usage: none spent; the checks that need a fresh scan or a write to the shared lab bucket** (the
  "Done when": a flag from a real results page reaches the lab within a minute, and a decision moves the
  accuracy table), open items, rulings, review results, deferred minors, relation to
  `feat/cart-checkout-updates` (independent; small overlap in `lib/lab/store.ts` and `app/lab/[id]/page.tsx`).
- [ ] **Step 3:** `npx tsc --noEmit`, `npm test`; commit locally `"Docs: flags how-to, changelog and handoff"`.
