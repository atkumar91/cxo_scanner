# "This looks wrong": Louis's decision becomes a label — design

Status: approved for planning (owner defaults, 2026-12-14) · Date: 2026-12-14 · Branch: `feat/looks-wrong-flags` (from `staging`) ·
ClickUp: [6 | "This looks wrong" button](https://app.clickup.com/t/123yxub0t73), item 4 ·
Depends on: capture spec (`LabFlag`, `getFlag`, `saveFlag`), lab page spec (where the buttons live).

> 4. Louis decides per flag: AI was right / AI was wrong. "AI was wrong" saves a label, exactly like a lab
>    label, so it counts in the accuracy table.
>
> Done when: … Louis's decision changes the accuracy table.

## 1. Intent

One click per flag. The decision is stored on the flag, and the label goes where every lab label goes
(`labels/<labId>.json`), so `scoreboard()` counts it with no change to the accuracy maths.

## 2. Findings

- Labels: `getLabels(id)` / `saveLabels(id, labels)` (`lib/lab/store.ts:332–340`), values
  `pass | fail | na | skip`. The lab's own label route (`app/api/lab/labels/[id]/route.ts`) and the dispute
  decision route (`app/api/lab/decide/route.ts`) both read the labels, merge one, save.
- `scoreboard()` (`lib/lab/scoreboard.ts:54`) counts a label as agreement when it equals the scanner's answer;
  "couldn't check" answers are counted apart, never as agreement or disagreement.
- `decide` also writes a note and a per-checkpoint decision (`addDecision`): the material for rule rewrites.

## 3. Design

### 3.1 `POST /scan/api/lab/flags/decide?key=…`

Body `{ labId, checkpoint, verdict: 'right' | 'wrong', label?, why? }`.

| AI answer | "AI was right" saves label | "AI was wrong" saves label |
|---|---|---|
| fail | `fail` | `pass` by default; `na` if Louis picks "not relevant" |
| pass | `pass` | `fail` by default; `na` selectable |
| na | `na` | Louis picks `pass` or `fail` (required) |
| unknown | nothing (no label; flag closed) | Louis picks `pass`, `fail` or `na` (required) |

- **Both buttons save a label** (open question 1): the ticket names only "wrong", but labelling only the
  wrong ones would drag the accuracy of every flagged checkpoint down by construction (customers flag what
  they disagree with). A label for "right" keeps the table honest.
- Writes, in order: `saveLabels(labId, { ...labels, [checkpoint]: label })`; `why` (optional, ≤ 500) into the
  scan's notes, as `decide` does; `addDecision(checkpoint, …)` with `winner: 'you'`/`'scanner'` mapped from
  wrong/right; the flag's `decision` field (`saveFlag`).
- A label already on that scan and checkpoint (labelled in the lab before): the flag decision overwrites it
  and the response says `replaced: '<old>'`, shown on the page.
- 400: unknown answer combination (table above), 404: flag or lab scan missing, 403: no key.

### 3.2 Buttons (on the Flags page row)

"AI was right" · "AI was wrong" → for `na`/`unknown`, or to pick `na`, a small choice Pass / Fail / Not
relevant appears before saving. Optional one-line "why". After saving: "Labelled <label>" and the row moves
out of the Undecided filter. "Undo" clears the flag's decision and restores the previous label (kept in the
flag's `decision.previous`).

## 4. How we know it works

- `tests/flagLabel.test.mjs` for a pure `labelForDecision(answer, verdict, picked?)` covering the table,
  including the 400 cases.
- Manual: decide a flag → the checkpoint's labelled count in the lab table goes up by one and its agreement
  moves the expected way (Done-when).
- `npx tsc --noEmit`, `npm test`.

## 5. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| Which decision saves a label | Both: "AI was right" and "AI was wrong" (table §3.1) |
| Free-scan labels in the accuracy table | Counted like any lab label |
| Label mode | `review` (Louis saw the AI's answer) |
