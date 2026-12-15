# "This looks wrong": a "flags last 30 days" column in the lab table — design

Status: approved for planning (owner defaults, 2026-12-14) · Date: 2026-12-14 · Branch: `feat/looks-wrong-flags` (from `staging`) ·
ClickUp: [6 | "This looks wrong" button](https://app.clickup.com/t/123yxub0t73), item 5 ·
Depends on: capture spec (`listFlags`).

> 5. In the lab table, a column "flags last 30 days" per checkpoint.

## 1. Intent

Next to each checkpoint's accuracy, how many customers flagged it in the last 30 days, and how many of those
are still undecided: a checkpoint customers keep flagging is a candidate for Draft even before labels say so.

## 2. Findings

- The lab home table (`app/lab/page.tsx`, rows typed `AccRow` at `:20`) is fed by `GET /scan/api/lab/scans`
  (`app/api/lab/scans/route.ts:15`, `scoreboard(scans)`).
- The same numbers sync to Airtable (`app/api/lab/sync/route.ts`) and the nightly snapshot
  (`app/api/lab/export/route.ts`).

## 3. Design

- Pure `flagCounts(flags: LabFlag[], now: Date, days = 30): Record<checkpoint, { total: number; undecided:
  number }>` in a new `lib/lab/flagCounts.ts` (no imports).
- `GET /scan/api/lab/scans` adds `flags30: Record<checkpoint, { total, undecided }>` from `listFlags(500)`.
- Lab table: a column "Flags 30d", showing `total` and, when some are undecided, `(n new)`; the number links to
  `/scan/lab/flags` filtered on that checkpoint (`?checkpoint=<id>`). Sortable like the other columns.
- Checkpoints with flags but no labels yet still show a row? No: the table lists labelled checkpoints only
  (`scoreboard` filters `labelled > 0`); a flagged checkpoint with no labels shows on the Flags page only.
  Open question 2.
- Not synced to Airtable in this change (open question 1).

## 4. How we know it works

- `tests/flagCounts.test.mjs`: a flag at 29 days counts, at 31 does not; undecided counted apart; flags of two
  checkpoints kept apart.
- Manual: a new flag raises its checkpoint's "Flags 30d" on reload.
- `npx tsc --noEmit`, `npm test`.

## 5. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| Sync to Airtable | No, lab only |
| Flagged checkpoints without labels in the table | Not shown; they live on the Flags page |
