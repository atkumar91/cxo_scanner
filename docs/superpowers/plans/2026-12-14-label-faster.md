# Label Faster and Better Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Labelling in the lab gets an Unsure key with a required reason and a list of those for Louis, opens on the
screenshots a checkpoint is about, lets a second person calibrate against Louis without touching his labels, puts
Measured checkpoints first, and measures how long a label takes.

**Architecture:** All rules in one pure module `lib/lab/labelling.ts` (keys, unsure list, tile focus, calibration
agreement, queue order, timing). The label page (`app/lab/[id]/page.tsx`), its two routes (`/lab/scans/[id]` GET,
`/lab/labels/[id]` PUT) and the queue route get small additions; two new lab pages (`/lab/unsure`,
`/lab/calibration`) with their routes. Storage: lab bucket via `lib/lab/store.ts` (`calib/<name>/<scan>`,
`timing/<scan>`).

**Tech Stack:** Next.js 14.2.5, TypeScript 5.5, Supabase storage, Node 24 test runner.

**Specs:** `docs/superpowers/specs/2026-12-14-label-{keys-unsure,zoom,calibration,speed-order}-design.md`

## Global Constraints

- Branch `feat/label-faster` (from `staging` at `2197b88`). Commit per task locally; push at the end.
- **Referee model (Step 3 point 3) is not built**: Louis's ClickUp comment (30 Nov) says it's his.
- **No writes to the shared lab bucket or Airtable during verification**, **no tokens**: refusal paths, read-only
  GETs, unit tests, and visual checks in the cmux browser without clicking any label button.
- No new dependencies. `lib/lab/labelling.ts`: no imports.
- Owner decisions: Unsure = stored `skip`, renamed, key U (S kept), one-line reason required; Louis's list at
  `/scan/lab/unsure`; zoom = relevant screenshots first, rest folded behind one click, "Seen in" first then "Page
  area"; calibration via `?as=<name>` (`/^[a-z0-9]{1,20}$/i`), always blind, saved to `calib/<name>/<scan>`, never
  counted in accuracy, calibrated at ≥ 90% over ≥ 3 scans; Measured first among checkpoints still needing labels;
  timing from showing to labelling, capped at 5 min, not for calibration; speed = median seconds last 7 days vs the
  30 days before.
- Lab routes: `labAllowed(key)` → 403. `npx tsc --noEmit` and `npm test` pass after every task.

## Review Focus

1. Calibration labels must never overwrite or reach `labels/<scan>` (Louis's) or the accuracy table. Test in
   Task 1 (`labelPath`) and check in Task 4.
2. Pressing U while typing in the note field must not trigger a label. Test in Task 1 (`keyAction` with
   `typing: true`).
3. An Unsure save without a reason must not be stored as Unsure. Test in Task 1 (`canSaveUnsure`).
4. A checkpoint with no Seen in / Page area, or tiles with no footer label, must still show every screenshot.
   Test in Task 1 (`focusTiles`).
5. Calibration in a scan where only one side labelled a checkpoint, or one side said Unsure → not counted. Test in
   Task 1 (`calibration`).

---

### Task 1: Pure labelling rules (`lib/lab/labelling.ts`)

**Files:** Create `lib/lab/labelling.ts`, `tests/labelling.test.mjs`

**Interfaces (Produces):**
```ts
export type LabelValue = 'pass' | 'fail' | 'na' | 'skip'
export function keyAction(key: string, s: { typing: boolean; aiShown: boolean }): 'pass' | 'fail' | 'na' | 'unsure' | 'accept' | 'disagree' | 'prev' | 'next' | null
export function canSaveUnsure(note: string | undefined): boolean
export function unsureItems(scans: { id: string; url: string; createdAt: string; checkpoints: { id: string; title: string }[]; labels: Record<string, string>; notes: Record<string, string> }[]): { scan: string; url: string; checkpoint: string; title: string; note: string; createdAt: string }[]
export function focusTiles(labels: string[], seenIn: string[] | undefined, area?: string): { focus: number[]; rest: number[] }
export function labelPath(scanId: string, as?: string | null): string   // 'labels/<id>' or 'calib/<as>/<id>'
export function validLabeller(as: string | null | undefined): string | null
export function calibration(louis: Record<string, string>, other: Record<string, string>): { agree: number; compared: number; disagreements: string[] }
export function calibrated(perScan: { agree: number; compared: number }[]): { rate: number | null; scans: number; ok: boolean }
export function queueOrder<T extends { labelled: number; method?: string; min?: number; title: string }>(rows: T[], minFor: (method?: string) => number): T[]
export function capTiming(ms: number): number | null
export function labelSpeed(entries: { ms: number; at: string }[], now: Date): { week: { median: number | null; count: number }; before: { median: number | null; count: number } }
```

- [ ] **Step 1: Failing tests:**
  - `keyAction`: `p`/`P`→pass, `f`→fail, `n`→na, `u`→unsure, `s`→unsure, `ArrowLeft`→prev, `ArrowRight`→next;
    `a`→accept and `d`→disagree only when `aiShown`; anything when `typing: true` → null (Review Focus 2).
  - `canSaveUnsure('')`, `('   ')`, `(undefined)` → false; `('rule unclear')` → true (Review Focus 3).
  - `unsureItems`: only `skip` labels, note carried (empty → `''`), newest scan first, title from checkpoints.
  - `focusTiles(['desktop screenshot 1/4','desktop screenshot 2/4','desktop screenshot 3/4','desktop page bottom / footer'], ['First screen'])`
    → `{ focus: [0], rest: [1,2,3] }`; `['Footer']` → `[3]`; footer with no footer label → last tile;
    `['Header','Footer']` → `[0,3]`; `[]` / undefined / `['Page sections']` → focus all, rest `[]`; area fallback
    `'Header'` when seenIn empty → `[0]` (Review Focus 4).
  - `labelPath('s1')` → `labels/s1`; `labelPath('s1','ashish')` → `calib/ashish/s1`; `validLabeller('Ashish')` →
    `'ashish'`; `'a b'`, `'../x'`, `''`, 21 chars → null (Review Focus 1).
  - `calibration({a:'pass',b:'fail',c:'na',d:'skip',e:'pass'},{a:'pass',b:'pass',c:'na',d:'pass'})` →
    `{ agree: 2, compared: 3, disagreements: ['b'] }` (Review Focus 5).
  - `calibrated`: 3 scans 27/30 → ok true rate .9; 2 scans → ok false; 3 scans 26/30 → false; none → rate null.
  - `queueOrder`: needing rows first, Measured first among them, then by title; done rows after.
  - `capTiming(-1)`/`(0)` → null; `(4000)` → 4000; `(400000)` → 300000.
  - `labelSpeed`: entries 2 and 9 days old split into week/before; medians for odd and even counts; none → null.
- [ ] **Step 2:** `npm test` → FAIL (module missing).
- [ ] **Step 3:** Implement. Footer tile = label matching `/footer|page bottom/i`.
- [ ] **Step 4:** tests + tsc pass. **Step 5: Commit** `"Labelling: pure rules (keys, unsure, focus, calibration, order, speed)"`.

### Task 2: Unsure with a reason, keys, and Louis's Unsure list

**Files:** Modify `app/lab/[id]/page.tsx` (`BUTTONS` `:50`, key handler `:220`, label buttons and note field);
Create `app/api/lab/unsure/route.ts`, `app/lab/unsure/page.tsx`; Modify `app/lab/page.tsx` (link)

- [ ] **Step 1:** `BUTTONS`: `skip` word "Unsure", key `U`. Key handler uses `keyAction` (typing = focus in input
  or textarea). `unsure` → open the note field focused with placeholder "Why are you unsure? (one line, goes to
  Louis)"; Enter in it saves `skip` only if `canSaveUnsure(note)`; Esc cancels. Clicking Unsure does the same.
  Legend under the buttons: `P pass · F fail · N not relevant · U unsure · ← →`.
- [ ] **Step 2:** `GET /scan/api/lab/unsure?key=` → `{ items: unsureItems(…) }` from `loadAllLabScans()`;
  page lists them (store, checkpoint, note, date, link `/lab/<scan>?cp=<checkpoint>&key=…`); lab home link
  "Unsure →" next to "Disputes →".
- [ ] **Step 3: Verify (no writes):** tsc; GET unsure without key → 403, with key → 200; label page in the cmux
  browser shows "Unsure (U)" and the legend (no label clicked).
- [ ] **Step 4: Commit** `"Lab: Unsure with a required reason (U), key legend, Louis's Unsure list"`.

### Task 3: Zoom to the screenshots a checkpoint is about

**Files:** Modify `app/api/lab/scans/[id]/route.ts` (add `seenIn` per checkpoint from `scan.rules`),
`app/lab/[id]/page.tsx` (images rendering, `:234`)

- [ ] **Step 1:** GET adds `seenIn: string[]` to each checkpoint (from the scan's rules by id; absent → `[]`).
- [ ] **Step 2:** For the desktop and mobile tabs, `focusTiles(images.map(i=>i.label), cp.seenIn, cp.area)`:
  render focus tiles; "Show the whole page (n more screenshots)" toggles the rest (resets when the checkpoint
  changes). Other tabs unchanged.
- [ ] **Step 3: Verify (read-only):** tsc; a lab scan in the cmux browser on a "First screen" checkpoint shows 1
  desktop tile and the toggle.
- [ ] **Step 4: Commit** `"Lab: open on the screenshots a checkpoint is about (Seen in), rest one click away"`.

### Task 4: Calibration as a second labeller

**Files:** Modify `lib/lab/store.ts` (`getCalib(name, scan)`, `saveCalib(name, scan, { labels, notes })`),
`app/api/lab/scans/[id]/route.ts` and `app/api/lab/labels/[id]/route.ts` (`?as=`), `app/lab/[id]/page.tsx`
(banner, forced blind, `as` on load and save); Create `app/api/lab/calibration/route.ts`, `app/lab/calibration/page.tsx`

- [ ] **Step 1:** Store: folder `labelPath(scan, as)` via `writeVersion`/`readLatest`.
- [ ] **Step 2:** `?as=` on GET: `validLabeller` else 400; returns the calibration labels/notes, never Louis's,
  and never the AI's answers (`reveal` ignored). On PUT: saves to `calib/…` only (no `saveLabels`, no modes, no
  timing).
- [ ] **Step 3:** Page: `as` from the URL; banner "Calibration labels as <name>: Louis's labels are not changed";
  mode forced blind; `as` passed on load, save and queue links.
- [ ] **Step 4:** `GET /scan/api/lab/calibration?key=&as=` → per scan both labelled `calibration(louis, other)`, overall
  `calibrated(…)`, disagreements with titles and notes; page shows the rate, "Calibrated" when ok, and links.
- [ ] **Step 5: Verify (no writes):** tsc; calibration GET without key 403, bad `as` 400, with key and an unused
  name → 200 with 0 scans; label GET with `as` returns empty labels (read-only).
- [ ] **Step 6: Commit** `"Lab: calibrate a second labeller against Louis without touching his labels"`.

### Task 5: Measured first, and the time per label

**Files:** Modify `app/api/lab/queue/route.ts` (`:46`), `app/lab/queue/page.tsx`, `app/api/lab/labels/[id]/route.ts`
(`timings`), `lib/lab/store.ts` (`getTimings`, `saveTimings`), `app/lab/[id]/page.tsx` (measure and send)

- [ ] **Step 1:** Queue route uses `queueOrder(rows, minLabels)`; adds `speed: labelSpeed(allTimings, now)` (reads
  `timing/<scan>` for loaded scans; failure → nulls). Queue page: "Measured · needs 3" on those rows; header
  "Median 12 s per label this week (was 19 s)" or "No timing yet".
- [ ] **Step 2:** Label page: record when the current checkpoint was shown; on a label, `capTiming(now - shownAt)`;
  send `timings: { [cp]: ms }` with the PUT (not when `as` is set). PUT merges into `timing/<scan>` with `at`.
- [ ] **Step 3: Verify (no writes):** tsc; queue GET with key → 200 with `speed` and Measured first (read-only).
- [ ] **Step 4: Commit** `"Lab: Measured checkpoints first in the queue; time per label measured"`.

### Task 6: Review, docs, handoff, diagram, push

- [ ] Fresh whole-branch review (no writes, no tokens); fix Critical/Important test-first.
- [ ] `docs/how-it-works.md` (§7 lab pages), `docs/checkpoints-and-testing.md`, `knowledge/CHANGELOG.md`.
- [ ] Handoff `docs/superpowers/handoffs/2026-12-14-label-faster-handoff.md` (same shape; includes Louis's comment,
  what is human work — Steps 1 and 2 labelling and calibrating — vs what was built, decisions, no-write rules, open
  items).
- [ ] Diagram page `docs/superpowers/diagrams/2026-12-14-label-faster.html`; commit; push; preview address; open the
  diagram and the lab pages in the cmux browser.
