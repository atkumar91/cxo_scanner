# Label faster: keys and "Unsure" — design

Status: approved for planning (owner defaults, 2026-12-14) · Date: 2026-12-14 · Branch: `feat/label-faster` (from
`staging`) · ClickUp: [5 | Label faster and better](https://app.clickup.com/t/123yxub0t8u), Step 1 (unsure) and
Step 3 point 1 · Line numbers as of `2197b88`.

> Step 1: Not sure? Mark it unsure with one line why. Never guess. Unsure labels go to Louis.
> Step 3.1: Keyboard shortcuts on the label page: P = pass, F = fail, N = not relevant, U = unsure, then next.

Louis's comment (30 Nov): Step 3 point 3 (referee model) is his; skip it. Customer scans (Free scans / Paid
reports tabs) are labelled the same way. Other specs on this branch: `2026-12-14-label-zoom-design.md`,
`2026-12-14-label-calibration-design.md`, `2026-12-14-label-speed-order-design.md`.

## 1. Findings

- The label page (`app/lab/[id]/page.tsx`) already has keys: `BUTTONS` (`:50`) P = pass, F = fail, N = not relevant,
  S = "Can't tell" (stored as `skip`), A = accept the AI's answer (review mode), D = disagree, ←/→ to move; a label
  saves and moves to the next checkpoint (`:205`), or to the next store in the queue (`:192`).
- `skip` is left out of accuracy (`lib/lab/scoreboard.ts`). Notes per checkpoint exist (`saveNotes`).
- No U key, nothing requires a reason for "Can't tell", no list of them for Louis.

## 2. Design

- **Rename** "Can't tell" to **Unsure** (value stays `skip`: no data migration, accuracy unchanged), key **U**;
  **S** still works.
- **A reason is required**: pressing U or clicking Unsure opens the note field focused with the placeholder "Why
  are you unsure? (one line, goes to Louis)"; the label is saved, and the page moves on, only when the note has
  text (Enter saves). Esc cancels.
- **Unsure list for Louis**: `GET /scan/api/lab/unsure?key=` → every `skip` label with its note across lab scans
  (scan, store, checkpoint, note), newest scans first; page `/scan/lab/unsure` with links to the scan at that
  checkpoint; linked from the lab home next to Disputes. Louis resolves one by labelling it (the item disappears
  when the label is no longer `skip`).
- A small key legend under the buttons: `P pass · F fail · N not relevant · U unsure · ← →`.

Pure helpers (`lib/lab/labelling.ts`, no imports): `keyAction(key, state) → 'pass' | 'fail' | 'na' | 'unsure' |
'accept' | 'disagree' | 'prev' | 'next' | null`; `unsureItems(scans) → Item[]`.

## 3. How we know it works

`tests/labelling.test.mjs`: key mapping (P/F/N/U/S, case, A and D only when the AI answer is shown, arrows); unsure
items only for `skip` labels, carry the note, newest first. Locally: `GET /lab/unsure` with/without key (read-only).

## 4. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| Unsure storage | Same value as "Can't tell" (`skip`), renamed Unsure in the UI |
| Keys | P, F, N, U (S kept), A/D in review mode, ← → |
| Reason | Required for Unsure, one line |
| Louis's list | `/scan/lab/unsure`, linked from the lab home |
