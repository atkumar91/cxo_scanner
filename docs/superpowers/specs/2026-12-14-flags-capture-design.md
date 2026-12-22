# "This looks wrong": the flag link and what a flag saves — design

Status: approved for planning (owner defaults, 2026-12-14) · Date: 2026-12-14 · Branch: `feat/looks-wrong-flags` (from `staging`) ·
ClickUp: [6 | "This looks wrong" button](https://app.clickup.com/t/123yxub0t73), items 1 and 2 ·
Line numbers as of `2197b88`.

> 1. On the free results page and in the full report: a small "This looks wrong" link on each finding.
>    Optional one-line comment.
> 2. Save the flag: scan id, checkpoint id, store, the AI's answer, the comment, and the screenshots the AI
>    used (keep them, even for customer scans, only for flagged findings).

Item 1 (the link) and item 2 (what it saves) are one request path, so one spec. The other items:
`2026-12-14-flags-lab-page-design.md` (item 3), `2026-12-14-flags-decision-design.md` (item 4),
`2026-12-14-flags-accuracy-column-design.md` (item 5).

## 1. Intent

A store owner who thinks a finding is wrong taps one link, optionally writes a line, and the flag lands in the
lab next to the exact screenshots and answer the AI gave, within a minute.

### Goals

- G1. One link per finding on `/scan/results` and on `/scan/report`, same words and behaviour on both.
- G2. A flag points at the lab scan that already holds that scan's screenshots and answers (§2 finding 1):
  nothing is copied, nothing new is captured.
- G3. One flag per scan and checkpoint: a second tap updates the comment, never a second row.
- G4. The report's existing "Is this wrong? Tell us" keeps emailing the team (§2 finding 3).

### Non-goals

- The lab page, Louis's decision, the accuracy column: their own specs.
- Bug reports (the report's `kind: 'bug'`): unchanged.

## 2. Findings that shape the design

> **Correction (final review, 2026-12-14):** finding 1 is wrong for background scans (cxo.studio `/start`):
> they call `/api/scan` without an email and were not saved to the lab. Fixed on this branch by
> `labSourceFor` (a scan with a `jobId` is saved as a free lab scan). See the handoff, §5.

1. **Every customer scan is already in the lab, with its screenshots.** Since `8672943`, `/api/scan` saves
   test scans, free scans and each paid-report page with `saveTestScan` (`app/api/scan/route.ts:1261–1283`):
   lab id `free-<scanId>` or `paid-<scanId or reportJob>`, `source: 'free' | 'report'`, evidence images in the
   lab bucket. Nothing deletes them (`deleteTestScan` is only called by hand). So "keep the screenshots the AI
   used" is already true for every scan, flagged or not. The parent ticket's "customer scans are never stored
   there" is out of date.
2. **The accuracy table already counts labels on customer scans:** `scoreboard()` (`lib/lab/scoreboard.ts:54`)
   reads every lab scan, whatever its `source`.
3. **The report already has a flag:** `FlagWrong` in `app/report/page.tsx:669` posts
   `{ reportId, kind: 'wrong', message, ruleId, ruleTitle, area, verdict, tab, device }` to
   `/api/report/feedback`, which saves a JSON file under `feedback/` in the reports bucket and emails the team.
   It does not reach the lab.
4. **The free results page does not always know its scan.** Background scans and email links open
   `/scan/results?id=<job id>` (`app/results/page.tsx:95`); a foreground scan lands on `/scan/results` with no id
   (`app/run/page.tsx:1370`), though `startScanJob` (`lib/scanJobs/client.ts`) holds the job id.
5. **The lab id is built inline** in `route.ts:1266`; a flag needs the same mapping from a job.

## 3. Design

### 3.1 Where flags live

One JSON file per scan and checkpoint in the lab bucket, `flags/<labId>__<checkpointId>.json` (lab
convention: decisions, labels and notes are JSON files there, `lib/lab/store.ts`). No Supabase table, no
migration. The deterministic name gives G3. Listing `flags/` sorted by `updated_at` gives newest first.

```ts
export type LabFlag = {
  labId: string            // the lab scan holding the screenshots and answers
  checkpoint: string       // Airtable record id
  title: string            // checkpoint title, for the email and the lab page
  url: string              // the store page scanned
  source: 'free' | 'report' | 'test'
  answer: string           // the AI's answer when flagged: pass | fail | na | unknown
  reason: string           // the AI's reason, as the customer saw it
  comment: string          // ≤ 300 chars, may be empty
  where: 'results' | 'report'
  at: string               // first flagged (ISO)
  updatedAt: string
  decision?: { verdict: 'right' | 'wrong'; label?: 'pass' | 'fail' | 'na'; by: string; at: string }  // decision spec
}
```

New in `lib/lab/store.ts`: `saveFlag(f)`, `getFlag(labId, checkpoint)`, `listFlags(limit = 500)`.

### 3.2 The lab id, in one place

New pure `lib/lab/labId.ts` (no imports): `labIdFor(source, scanId, reportJob)` returning exactly what
`route.ts:1266` builds today; `route.ts` calls it instead of the inline expression.

### 3.3 API: `POST /scan/api/flags`

Body `{ jobId, checkpoint, comment? }`. Public (customers call it), so:

- `jobId` must be a `scan_jobs` row that is `done` (`getJob`); a report page's own job id for the report.
- `checkpoint` must be one of that job's `snapshot.results[].ruleId`; the answer and reason are taken from
  there, never from the body.
- `comment` trimmed to 300 chars. Same flag again → comment and `updatedAt` updated.
- The lab scan must exist (`getTestScan(labIdFor(...))`); if the lab save had failed for that scan, the flag is
  still kept (`labId` set, page shows "screenshots missing").
- 200 `{ ok: true }`; 400 bad input; 404 unknown job or checkpoint. No rate limit beyond G3 (one file per
  scan × checkpoint caps it at the scan's checkpoint count).

The report's `/api/report/feedback` with `kind: 'wrong'` also writes the flag (same function), then emails as
today (G4). The report page needs the page job id per finding; `ReportPageSnapshot` pages carry their job
`id` (`ReportSnapshot.pages[].id`, `lib/fullReport/run.ts`).

### 3.4 The link

- `/scan/results`: under each finding's detail (where `CheckpointResultBody` renders, `results/page.tsx:544`),
  "This looks wrong" → a one-line input ("What did we get wrong? (optional)") + Send → "Thanks, we'll look at
  this one." Hidden when the page has no job id.
- Foreground scans: `startScanJob` writes the job id to `localStorage.scanJobId`; the results page reads
  `?id=` first, then `scanJobId`.
- `/scan/report`: `FlagWrong` keeps its look; its label changes to "This looks wrong" (ticket wording) and it
  also sends the page job id.
- Which findings get the link: every result row shown (fail, pass, couldn't check). A wrong pass is as useful
  as a wrong fail. Locked rows (free scan gate) get none.

## 4. How we know it works

- `tests/labId.test.mjs`: `labIdFor` gives the ids `route.ts` gives today for a test, free and report scan.
- Route checks (local, no AI): unknown job → 404; checkpoint not in the job → 404; a 400-char comment saved at
  300; the same flag twice → one file, updated comment.
- Manual: a flag from `/scan/results?id=…` appears in `flags/` within a minute (the lab page spec shows it).
- `npx tsc --noEmit`, `npm test`.

## 5. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| Which rows get the link | Every shown row: fail, pass and couldn't check (locked rows none) |
| Customer email on a flag | Not copied into the flag, not shown in the lab |
| Team email | Report flags keep emailing the team (as today); free-scan flags go to the lab only |
