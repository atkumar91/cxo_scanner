# Teach the AI with past corrections: storing examples — design

Status: approved for planning (owner defaults, 2026-12-14) · Date: 2026-12-14 · Branch: `feat/teach-with-examples`
(from `staging`) · ClickUp: [7 | Teach the AI with past corrections](https://app.clickup.com/t/123yxub0t74),
items 1 and 2 · Line numbers as of `2197b88`.

> 1. Per checkpoint, store up to 3 examples: a cropped screenshot of the relevant part, the correct answer, one
>    line why. They come from lab labels and from flags where the AI was wrong.
> 2. Louis picks which examples to keep (a "use as example" button in the lab). Prefer the tricky cases.

Items 1 and 2 are one path (the button makes what is stored), so one spec. The others:
`2026-12-14-examples-judge-design.md` (items 3 + 4), `2026-12-14-examples-measure-design.md` (item 5),
`2026-12-14-examples-lab-view-design.md` ("Done when": before / after in the lab).

## 1. Intent

From any labelled lab scan, Louis crops the part of a screenshot that decides a checkpoint, states the correct
answer and one line why, and it becomes one of that checkpoint's (at most 3) teaching examples.

## 2. Findings

1. **A crop tool already exists, for a different job.** `app/lab/[id]/ExampleCrop.tsx` ("Good example") crops a
   lab screenshot in the browser and `POST /api/lab/example` attaches it to the checkpoint's Airtable
   **"Examples"** field (`saveExample`, `lib/lab/store.ts:405`). That field is shown **to customers** as
   illustration images (`app/components/CheckpointResultBody.tsx:82`). Teaching examples carry an answer and a
   reason and must not appear there.
2. Lab labels live per lab scan (`labels/<id>`); the accuracy rows already list each checkpoint's
   disagreements (`lib/lab/scoreboard.ts:24`, `mismatches: { scan, url, ai, louis }`): exactly the "tricky cases".
3. Flags (ClickUp subtask 6, branch `feat/looks-wrong-flags`, not merged) end as ordinary lab labels when Louis
   decides them, so "examples from flags" needs no flag code here: a decided flag is a labelled lab scan.
4. The ticket says "subtask 5" for flags; it is subtask 6 in ClickUp.

## 3. Design

### 3.1 Storage

One versioned JSON per checkpoint in the lab bucket: `teach/<checkpointId>` (via the store's
`writeVersion` / `readLatest`), and the crop images under `teach/<checkpointId>/img/<id>.jpg`. Lab bucket only:
never Airtable (finding 1).

```ts
export type TeachExample = { id: string; answer: 'pass' | 'fail' | 'na'; why: string; image: string /* storage path */; labId: string; store: string; aiAnswer?: string; at: string }
export type TeachSet = { checkpoint: string; examples: TeachExample[]; active: boolean; measured?: Measurement; updatedAt: string }
// Measurement: measure spec
```

Rules (pure, `lib/scanV2/examples.ts`): at most 3 examples; adding a 4th is refused (Louis removes one first);
`why` ≤ 200 chars, required; answer `pass | fail | na`; any change to the examples sets `active = false` and
clears `measured` (an old measurement no longer describes the new set).

### 3.2 Image size (cost, item 4)

The crop is resized in the browser before upload: longest side ≤ 768 px, JPEG quality 0.8, refused above 150 KB.

### 3.3 "Use as example" in the lab

- In `ExampleCrop`, next to "Good example" (unchanged), a second button **"Teach the AI"** with the same crop
  box, plus: correct answer (prefilled from Louis's label on that scan), one line why (prefilled from his note
  on that checkpoint, if any), Save.
- `POST /scan/api/lab/teach?key=` `{ checkpoint, labId, answer, why, image (data:image/jpeg;base64) }` →
  `{ ok, set }`; 400 bad input, 409 set full, 403 no key.
- `DELETE /scan/api/lab/teach?key=&checkpoint=&id=` removes one example (and its image).
- "Prefer the tricky cases": the accuracy row's mismatch list (where the AI and the label differ) links
  straight to the scan at that checkpoint (`/lab/<scan>?reveal=1#<checkpoint>`, existing), where the button is.

## 4. How we know it works

- `tests/examples.test.mjs`: add up to 3, 4th refused; why required and trimmed; answer validated; any change
  deactivates and clears the measurement.
- Lab route refusal paths (403, 400) checked locally; saving writes to the shared lab bucket, so a real save is
  in the handoff, not run during the build.

## 5. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| Where examples live | Lab bucket (`teach/`), never the customer-facing Airtable "Examples" field |
| Max per checkpoint | 3; a 4th is refused until one is removed |
| Crop size | ≤ 768 px longest side, ≤ 150 KB |
| Source | Any labelled lab scan (decided flags included, once that branch merges) |
| Changing a set | Turns it off and clears its measurement |
