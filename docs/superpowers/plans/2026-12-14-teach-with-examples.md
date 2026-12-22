# Teach the AI With Past Corrections Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Louis crops a screenshot in the lab into a teaching example (correct answer + one line why, max 3
per checkpoint); a measurement re-judges the checkpoint with and without them and turns them on only where
accuracy goes up; the judge then shows those examples to the AI; the lab shows before → after.

**Architecture:** All rules live in a pure module `lib/scanV2/examples.ts` (sets, validation, prompt text,
which examples a judge call gets, agreement, activation). Sets are versioned JSON in the lab bucket
(`teach/<checkpoint>`), loaded and cached by `lib/lab/teach.ts`. `judge()` takes an optional `examples` map and
appends them to the group request; with no active set the request is unchanged.

**Tech Stack:** Next.js 14.2.5 (basePath `/scan`), TypeScript 5.5, OpenRouter SDK (judge), Supabase storage
(lab bucket via `lib/lab/store.ts`), Node 24 test runner (`npm test`).

**Specs:**
- `docs/superpowers/specs/2026-12-14-examples-store-design.md` (items 1 + 2)
- `docs/superpowers/specs/2026-12-14-examples-judge-design.md` (items 3 + 4)
- `docs/superpowers/specs/2026-12-14-examples-measure-design.md` (item 5)
- `docs/superpowers/specs/2026-12-14-examples-lab-view-design.md` (Done when)

## Global Constraints

- Branch `feat/teach-with-examples` (from `staging` at `2197b88`). Commit per task, locally; push only at the end
  with the handoff (the user asked for the same flow as the flags branch).
- **No token usage:** never call `/api/scan`, a re-judge, the measure run with `confirm`, or `judge()` against
  OpenRouter. Measure runs are built and refusal-tested only.
- **No writes to the shared lab bucket during verification** (local Supabase is production's): refusal paths
  and unit tests only. Real saves are listed in the handoff.
- No new npm dependencies. `lib/scanV2/examples.ts`: no imports, never throws, type-strippable.
- Teaching examples never go to Airtable's "Examples" field (customer-facing).
- Owner decisions (2026-12-14): max 3 per checkpoint, 4th refused; crops ≤ 768 px longest side and ≤ 150 KB;
  any change turns a set off and clears its measurement; main judge only (not double check, not second
  judge); examples only for active sets; a set turns on only through a measurement with before < 90% and
  after > before; measure = one checkpoint, ≤ 40 newest labelled scans, estimate first, run only on confirm;
  a scan never sees an example cropped from itself; verdict memory not cleared; load failure = no examples.
- Lab routes: `labAllowed(key)` → 403. `npx tsc --noEmit` and `npm test` pass after every task.
- Browser checks by Claude: cmux browser only.

## Review Focus

1. No active set → the judge's request content is identical to today's. Test in Task 1 (`withExamples`).
2. A measured scan must not be shown its own crop as an example. Test in Task 1 (`examplesFor` with `exceptLabId`).
3. Measuring a checkpoint already at ≥ 90%, or one that doesn't improve → stays off. Test in Task 1
   (`shouldActivate`).
4. A 4th example, an empty why, or an answer other than pass/fail/na → refused, set unchanged. Test in Task 1.
5. Editing an active set (add/remove) → it turns off and loses its measurement. Test in Task 1.

---

### Task 1: Pure example rules (`lib/scanV2/examples.ts`)

**Files:** Create `lib/scanV2/examples.ts`, `tests/examples.test.mjs`

**Interfaces (Produces):**
```ts
export type TeachAnswer = 'pass' | 'fail' | 'na'
export type TeachExample = { id: string; answer: TeachAnswer; why: string; image: string; labId: string; store: string; aiAnswer?: string; at: string }
export type Rate = { agree: number; labelled: number }
export type Measurement = { before: Rate; after: Rate; scans: number; costUsd: number; model: string; at: string }
export type TeachSet = { checkpoint: string; examples: TeachExample[]; active: boolean; measured?: Measurement; updatedAt: string }
export const MAX_EXAMPLES = 3
export function emptySet(checkpoint: string, now: string): TeachSet
export function addExample(set: TeachSet, ex: TeachExample, now: string): TeachSet | { error: string }
export function removeExample(set: TeachSet, id: string, now: string): TeachSet
export function examplesFor(rules: { id: string }[], sets: TeachSet[], opts?: { exceptLabId?: string; includeInactive?: boolean }): Record<string, TeachExample[]>
export function exampleText(checkpoint: { id: string; title?: string }, ex: { answer: string; why: string }): string
export function withExamples<T>(content: T[], blocks: T[]): T[]
export function agreement(pairs: { label?: string; answer?: string }[]): Rate
export function shouldActivate(m: { before: Rate; after: Rate } | undefined, target?: number): boolean
export function estimateCalls(scans: number): number
```

- [ ] **Step 1: Failing tests** (`tests/examples.test.mjs`):
  - `addExample` up to 3 → `examples.length === 3`; a 4th → `{ error }`; why `'  '` → error; why trimmed to 200;
    answer `'unknown'` → error; adding to an active measured set → `active === false`, `measured === undefined`.
  - `removeExample` drops by id and also turns the set off and clears `measured`.
  - `examplesFor([{id:'a'},{id:'b'}], [activeA(3 ex), inactiveB])` → `{ a: [3] }`; with `includeInactive` → `b`
    too; `exceptLabId: 'scan1'` drops examples whose `labId === 'scan1'`; a checkpoint not in `rules` → absent;
    more than 3 stored (old data) → first 3.
  - `exampleText({ id: 'rec1', title: 'Reviews' }, { answer: 'fail', why: 'stars only' })` →
    `'[example for rec1 "Reviews": correct answer FAIL, because stars only]'`.
  - `withExamples(c, [])` returns `c` itself (same reference); `withExamples([x], [h, i])` → `[x, h, i]`.
  - `agreement([{label:'pass',answer:'pass'},{label:'fail',answer:'pass'},{label:'skip',answer:'pass'},{label:'pass',answer:'unknown'},{answer:'pass'}])`
    → `{ agree: 1, labelled: 2 }`.
  - `shouldActivate`: before 6/10 after 8/10 → true; before 9/10 after 10/10 → false (already 90%); before 6/10
    after 6/10 → false; before 0/0 → false; undefined → false.
  - `estimateCalls(12)` → 24.
- [ ] **Step 2:** `npm test` → FAIL (module missing).
- [ ] **Step 3:** Implement. The header text for the examples block lives here too:
  `EXAMPLES_HEADER = 'WORKED EXAMPLES FROM OTHER STORES (already judged by CXO studio; they show how to apply the rule, they are not this page):'`.
- [ ] **Step 4:** `npm test`, `npx tsc --noEmit` → pass.
- [ ] **Step 5: Commit** `"Teaching examples: pure rules (sets, prompt text, agreement, activation)"`.

### Task 2: Storage and the teach API

**Files:** Modify `lib/lab/store.ts` (add `getTeachSet`, `saveTeachSet`, `listTeachSets`, `saveTeachImage`,
`removeTeachImage`, `teachImageUrls`, `teachImageData`); Create `app/api/lab/teach/route.ts` (GET, POST, DELETE)

**Interfaces:**
- Consumes: Task 1 types, `emptySet`, `addExample`, `removeExample`.
- Produces: `GET /scan/api/lab/teach?key=` → `{ sets: (TeachSet & { examples: (TeachExample & { imageUrl: string })[] })[] }`;
  `POST /scan/api/lab/teach?key=` `{ checkpoint, labId, answer, why, image }` → `{ ok: true, set }`;
  `DELETE /scan/api/lab/teach?key=&checkpoint=&id=` → `{ ok: true, set }`.
  `teachImageData(path): Promise<string | null>` (data URL, for the judge).

- [ ] **Step 1:** Store functions: set folder `teach/<safeId(checkpoint)>` (`writeVersion`/`readLatest`); images at
  `teach/<safeId(checkpoint)>/img/<id>.jpg`; `listTeachSets` lists `teach/` folders and reads each (same
  approach as other lab lists).
- [ ] **Step 2:** Route: `labAllowed` → 403. POST validates `checkpoint` `/^rec[A-Za-z0-9]{14}$/`, `labId` present
  and `getTestScan(labId)` exists (404), image is `data:image/jpeg;base64,` and ≤ 150 KB decoded (413), then
  `addExample` (error → 400, full → 409); upload the image first, save the set; on a set-save failure remove the
  uploaded image. `aiAnswer` taken from the lab scan's own answer for that checkpoint. DELETE removes the image
  and the example.
- [ ] **Step 3: Verify (no writes):** `npx tsc --noEmit`; locally GET without key → 403, with key → 200
  (read-only); POST with key and a bad checkpoint → 400; with an unknown `labId` → 404.
- [ ] **Step 4: Commit** `"Teaching examples: stored in the lab bucket, lab API to add, list and remove"`.

### Task 3: "Teach the AI" in the lab crop tool

**Files:** Modify `app/lab/[id]/ExampleCrop.tsx`, `app/lab/[id]/page.tsx:468`

**Interfaces:** Consumes `POST /scan/api/lab/teach`.

- [ ] **Step 1:** `ExampleCrop` gets `labId`, `label?: string`, `note?: string` props (page passes `scan.id`,
  `labels[cp.id]`, `notes[cp.id]`). A second button "Teach the AI" uses the same crop box; its save resizes the
  crop so the longest side ≤ 768 px (JPEG 0.8), refuses above 150 KB in the browser, and shows answer
  (Pass / Fail / Not relevant, prefilled from `label` when it is one of them) and why (prefilled from `note`,
  maxLength 200, required) before posting. "Good example" (Airtable) is unchanged.
- [ ] **Step 2:** `npx tsc --noEmit`. (A real save writes to the shared bucket: handoff.)
- [ ] **Step 3: Commit** `"Lab: Teach the AI from a cropped screenshot (answer and why)"`.

### Task 4: The judge shows active examples

**Files:** Modify `lib/scanV2/judge.ts` (`judgeGroup` `:283`, `judge` `:366`), `lib/scanV2/index.ts` (`:186`);
Create `lib/lab/teach.ts`

**Interfaces:**
- Consumes: `examplesFor`, `exampleText`, `withExamples`, `EXAMPLES_HEADER`, store's `listTeachSets`, `teachImageData`.
- Produces: `judge(ev, rules, apiKey, { model?, verify?, examples?: Record<string, { answer: string; why: string; dataUrl: string }[]> })`;
  `loadJudgeExamples(rules, opts?: { exceptLabId?: string; includeInactive?: boolean; fresh?: boolean }): Promise<Record<string, { answer; why; dataUrl }[]>>`
  in `lib/lab/teach.ts` (10-minute in-memory cache of sets and image data; any error → `{}`).

- [ ] **Step 1:** `judgeGroup` gets an optional `examples` arg; builds `blocks` = `[]` when no checkpoint of the
  group has examples, else `[{text: EXAMPLES_HEADER}, …per example {text: exampleText(rule, ex)}, {image_url: dataUrl}]`;
  `content = withExamples(base, blocks)` so content is unchanged without examples (Review Focus 1).
- [ ] **Step 2:** `judge()` passes `opts.examples` to the main groups and the skipped-retry groups only; the
  double check passes none.
- [ ] **Step 3:** `judgeEvidence` (index.ts) loads `loadJudgeExamples(freshRules)` before calling `judge` and
  passes them; failure → none.
- [ ] **Step 4:** `npx tsc --noEmit`, `npm test`. No judge call is run (tokens).
- [ ] **Step 5: Commit** `"Judge: active teaching examples go with their checkpoint's request"`.

### Task 5: Measure, and turn sets on or off

**Files:** Create `app/api/lab/teach/measure/route.ts`, `app/api/lab/teach/active/route.ts`

**Interfaces:**
- Consumes: `agreement`, `shouldActivate`, `estimateCalls`, `loadJudgeExamples`, `judge`, `loadEvidence`,
  `getLabels`, `listTestScans`, `getTestScan`, checkpoint rules (`getConversionCheckpointRules`).
- Produces: `POST /scan/api/lab/teach/measure?key=` `{ checkpoint, confirm? }` → without confirm
  `{ scans, calls, estimatedUsd }`; with confirm `{ set }`. `POST /scan/api/lab/teach/active?key=`
  `{ checkpoint, active }` → `{ set }` (400 when turning on without a positive measurement).

- [ ] **Step 1:** Measure route: 403/400 (bad checkpoint)/404 (no set or no examples, or checkpoint not in
  Airtable rules); collect lab scans with a non-skip label for it and saved evidence (newest first, ≤ 40);
  without `confirm` return the estimate (no AI call). With `confirm`: per scan (4 at a time) `judge(ev, [rule],
  OPENROUTER_API_KEY, { verify: false })` and `judge(…, { verify: false, examples: loadJudgeExamples([rule],
  { exceptLabId: scan.id, includeInactive: true, fresh: true }) })`; `agreement` before/after; save
  `measured`, `active = shouldActivate(measured)`. `maxDuration = 300`. Estimated $ = average saved
  `costUsd` per call of lab scans when known, else 0.003 per call.
- [ ] **Step 2:** Active route: off always allowed; on only when `shouldActivate(set.measured)`.
- [ ] **Step 3: Verify (no writes, no tokens):** `npx tsc --noEmit`; locally measure without key → 403, bad
  checkpoint → 400, unknown checkpoint set → 404; active without key → 403.
- [ ] **Step 4: Commit** `"Lab: measure a checkpoint with and without its examples; on only when it helps"`.

### Task 6: Examples and before/after on the lab home

**Files:** Modify `app/lab/page.tsx`

- [ ] **Step 1:** Fetch `/lab/teach` with the page's data; collapsed row summary `examples n/3 · on|off|not
  measured · 62% → 81%`; expanded "Teaching examples" block: thumbnails + answer + why + Remove; Measure →
  estimate → Run; On/Off switch (On disabled unless the measurement allows it); empty state text from the spec.
- [ ] **Step 2:** `npx tsc --noEmit`; local GET `/scan/api/lab/teach?key=` (read-only) → 200.
- [ ] **Step 3: Commit** `"Lab: teaching examples, measurement and before/after on each checkpoint"`.

### Task 7: Review, docs, changelog, handoff, push

- [ ] **Step 1:** Final whole-branch review (fresh reviewer, no tokens, no writes); fix Critical/Important with
  tests first.
- [ ] **Step 2:** `docs/how-it-works.md` (§7 lab), `docs/checkpoints-and-testing.md`, `knowledge/CHANGELOG.md`.
- [ ] **Step 3:** Handoff `docs/superpowers/handoffs/2026-12-14-teach-with-examples-handoff.md` in the shape of
  the flags handoff: quick start, status, files, commits, how it flows, owner decisions, token rule and
  estimates, what's not run (first real example save, first measurement with Louis), relation to the other
  branches, rulings, review results, deferred minors, preview, security notes.
- [ ] **Step 4:** Commit, push the branch (user asked for the same flow), record the preview address in the
  handoff, push again.
