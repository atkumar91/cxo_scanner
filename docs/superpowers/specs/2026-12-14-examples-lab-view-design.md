# Teach the AI with past corrections: examples and before/after in the lab — design

Status: approved for planning (owner defaults, 2026-12-14) · Date: 2026-12-14 · Branch: `feat/teach-with-examples`
· ClickUp: [7](https://app.clickup.com/t/123yxub0t74), "Done when" · Depends on: store and measure specs.

> Done when: examples can be added from the lab, the judge uses them, and the lab shows the accuracy before /
> after for each checkpoint that got examples.

## 1. Intent

On the lab home accuracy list, each checkpoint shows its teaching examples (n/3), whether they are on, and the
measured before → after; the expanded row shows the examples, Measure (with the cost first), on/off, remove.

## 2. Findings

- The lab home (`app/lab/page.tsx`) lists accuracy rows (`AccRow`, `:20`) from `GET /scan/api/lab/scans`
  (`app/api/lab/scans/route.ts:15`); a row expands to Promote / Draft / Audit buttons and its mismatches.
- Signed image links: the store's `createSignedUrls`, as `imageUrls` does.

## 3. Design

- `GET /scan/api/lab/teach?key=` → `{ sets: TeachSet[] }` with signed image links (`imageUrl` per example).
- Lab home: the scans route is unchanged; the page fetches `/lab/teach` alongside it.
- Row (collapsed): after the accuracy, `examples 2/3 · on · 62% → 81%` (or `· off`, or `· not measured`).
- Row (expanded): a "Teaching examples" block: thumbnails with answer and why, Remove per example; "Measure"
  → shows "about N calls, ≈ $X" → "Run" (the confirmed measure call) → shows before → after and on/off; an
  On/Off switch (on only allowed after a positive measurement, as the measure spec says).
- Empty state in the block: "No examples yet. Open a mismatch below and use Teach the AI on the screenshot."

## 4. How we know it works

- `npx tsc --noEmit`; `GET /scan/api/lab/teach` with and without key locally (read-only).
- Visual check: through the cmux browser only, if done at all.

## 5. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| Where it shows | Lab home accuracy rows (collapsed summary + expanded block); no new page |
| Before / after shown | Rates and counts from the last measurement, with its date |
