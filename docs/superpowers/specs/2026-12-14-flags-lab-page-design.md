# "This looks wrong": the lab's Flags page — design

Status: approved for planning (owner defaults, 2026-12-14) · Date: 2026-12-14 · Branch: `feat/looks-wrong-flags` (from `staging`) ·
ClickUp: [6 | "This looks wrong" button](https://app.clickup.com/t/123yxub0t73), item 3 ·
Depends on: `2026-12-14-flags-capture-design.md` (`LabFlag`, `listFlags`).

> 3. In the lab: a "Flags" page listing them, newest first, grouped by checkpoint, with the screenshot.

## 1. Intent

Louis opens `/scan/lab/flags` and sees every flag: which checkpoint, which store, what the AI said and why,
the customer's comment, and the screenshots the AI judged, so he can decide on the spot (decision spec).

## 2. Findings

- Lab pages are client pages under `app/lab/*` (`disputes`, `drafts`, `grid`, `queue`, `review`), each with a
  `GET` route under `app/api/lab/*` gated by `labAllowed(key)` (`lib/lab/store.ts:353`). The key travels as
  `?key=` (`disputes/page.tsx` pattern).
- Screenshots of a lab scan: `imageUrls(scan)` (`lib/lab/store.ts:341`) returns signed links; the scan page
  `app/lab/[id]/page.tsx` already shows them per checkpoint.
- The checkpoint's "Seen in" decides which images matter; the lab scan page already filters by it.

## 3. Design

### 3.1 `GET /scan/api/lab/flags?key=…`

`listFlags(500)`, newest first, then grouped by checkpoint: `{ groups: [{ checkpoint, title, status, flags:
LabFlag[] (newest first) }] }`, groups ordered by their newest flag. Signed image links are **not** included
(one scan can hold 20+ images): the page asks per flag when opened.

`GET /scan/api/lab/flags/images?key=…&labId=…` → `imageUrls` for that scan (reuse, no new storage call).

### 3.2 `/scan/lab/flags`

- Linked from the lab home header next to Disputes / Drafts / Queue.
- One block per checkpoint: title, Airtable status, count ("3 flags, 1 undecided").
- One row per flag: store host (link to the page), source chip (free scan / paid report / test), when, the AI's
  answer and reason, the comment (or "no comment"), decision state.
- A row opens in place: the screenshots (lazy, `loading="lazy"`), a link to the full lab scan
  (`/scan/lab/<labId>`), and the decision buttons (decision spec).
- Filter: Undecided (default) / All.
- Same styling tokens as the other lab pages (`app/lab/disputes/page.tsx`).

## 4. How we know it works

- A flag saved through `POST /scan/api/flags` appears at the top of its group on reload.
- Without the key (with `LAB_KEY` set): the API answers 403.
- 0 flags: an empty state ("No flags yet"), not an error.
- `npx tsc --noEmit`.

## 5. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| Customer email on a flag | Not shown |
| Default view | Undecided filter, newest first inside it |
