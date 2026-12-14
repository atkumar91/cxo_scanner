# Weekly accuracy email: what it says — design

Status: approved for planning (owner defaults, 2026-12-14) · Date: 2026-12-14 · Branch: `feat/weekly-accuracy-email`
(from `staging`) · ClickUp: [9 | Weekly accuracy email](https://app.clickup.com/t/123yxub0t76), item 1 (content) ·
Line numbers as of `2197b88`.

> 1. A weekly Vercel cron (Monday morning) that reads the lab table and emails info@cxo.studio:
>    Ready for Live (agreement %, number of stores, one link each to promote) · Back to Draft (Live checkpoints
>    below 90% or unstable) · Most flagged checkpoints this week · Totals: Live / Draft / Off, and the average
>    accuracy of Live checkpoints.

Other specs: `2026-12-14-weekly-email-sending-design.md` (the cron), `2026-12-14-weekly-email-promote-design.md`
(item 2: the promote link). Subtask 8 was skipped on Louis's comment ("done for the paid report, please don't start").

## 1. Intent

One short email that says what to do this week, in the order Louis acts: promote, demote, look at flags, then
the totals.

## 2. Findings

- The lab already decides per checkpoint: `verdictOf()` (`lib/lab/verdict.ts`) → `ready` (Ready for Live),
  `demote` (Back to Draft: a Live checkpoint with enough labels under 90% or unstable), `audit`, `testing`, `live`.
  `scoreboard(loadAllLabScans())` (`lib/lab/scoreboard.ts:31, :54`) returns the rows with `labelled`, `agree`,
  `flips`, `status`, `title`, `verdict`, `min`. The lab home and the Drafts page read the same function.
- Airtable totals: the scanner only fetches Live and Draft (`SCANNER_FORMULA`, `getCheckpointRules.ts:140`);
  Off needs its own count (`fetchAllRecordsForFormula`, `:170`).
- "Most flagged" needs the flags store (`feat/looks-wrong-flags`, not merged; `listFlags`, `flagCounts`).
- Email style: the team alerts (`lib/scanJobs/alertCore.ts`, `lib/fullReport/run.ts alertTeam`) send plain HTML
  + text through `sendEmail` with an `[TEST]` prefix off production.

## 3. Design

Pure module `lib/lab/weekly.ts` (no imports, testable):

```ts
export type WeeklyRow = { id: string; title: string; status?: string; labelled: number; agree: number; flips: number; verdict: string }
export type WeeklyInput = {
  rows: WeeklyRow[]
  totals: { live: number; draft: number; off: number }
  flags: { id: string; title: string; total: number; undecided: number }[] | null   // null: flags not available
  promoteLink: (row: WeeklyRow) => string
  now: Date
  test?: boolean
}
export function weeklyReport(input: WeeklyInput): { subject: string; text: string; html: string; counts: { ready: number; demote: number; flagged: number } }
```

- **Ready for Live**: rows with `verdict === 'ready'`, highest agreement first: "Title — 94% on 7 stores —
  Promote" (link).
- **Back to Draft**: `verdict === 'demote'`, lowest agreement first: "Title — 82% on 9 stores" plus "unstable"
  when `flips > 0`. No link (demoting stays in the lab; ticket asks only for promote links).
- **Most flagged this week**: top 5 by flags in the last 7 days, with undecided count; when `flags === null`:
  "Flag counts start once the flags feature is merged."
- **Totals**: Live / Draft / Off from Airtable; Live accuracy = pooled agreement over Live rows with labels
  (Σ agree / Σ labelled), with the number of Live checkpoints it covers.
- Subject: `Scanner accuracy · week of 14 Dec · 3 ready, 1 to demote` (`[TEST] ` prefix when `test`).
  Nothing to report → still sent ("Nothing to promote or demote this week"), so silence never means "broken".
- Escaping: every title is HTML-escaped (titles come from Airtable).

## 4. How we know it works

`tests/weekly.test.mjs`: ordering of both lists, unstable marker, pooled average, flags `null` sentence, top-5
cap, subject wording (counts, test prefix, empty week), HTML escaping of a title with `<`.

## 5. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| Live accuracy | Pooled agreement (Σ agree / Σ labelled) over Live checkpoints with labels |
| Empty week | Email still goes out, saying so |
| Back to Draft | Listed, no link (demoting stays a lab action) |
| Most flagged | Top 5, last 7 days; placeholder line until the flags branch merges |
| Order | Ready, Back to Draft, Most flagged, Totals |
