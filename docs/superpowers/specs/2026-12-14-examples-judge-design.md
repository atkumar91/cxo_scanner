# Teach the AI with past corrections: the judge uses examples — design

Status: approved for planning (owner defaults, 2026-12-14) · Date: 2026-12-14 · Branch: `feat/teach-with-examples`
· ClickUp: [7](https://app.clickup.com/t/123yxub0t74), items 3 and 4 · Depends on: examples-store spec
(`TeachSet`) · Line numbers as of `2197b88`.

> 3. In `lib/scanV2/judge.ts`, add the checkpoint's examples to the question sent to the AI.
> 4. Watch the cost: examples only for checkpoints under 90%, small crops, max 3.

## 1. Intent

When a checkpoint has an **active** example set, the judge's request for that checkpoint's group carries the
examples (image + "correct answer: FAIL, because …") right after the checkpoint list, clearly marked as
examples from other stores, not evidence of this page.

## 2. Findings

- `judge()` (`judge.ts:366`) groups rules by page part and device, `GROUP_SIZE = 8` per request; each request is
  `judgeGroup()` (`:283`): one text with the page text, the page's images, then "CHECKPOINTS TO JUDGE". The
  double check (`VERIFY_MODEL`) and the lab's second judge (`lib/lab/referee.ts:19`) call the same functions.
- The scan path calls `judge()` from `judgeEvidence()` (`lib/scanV2/index.ts:186`); verdict memory
  (`lib/scanV2/memory.ts`) reuses answers for the same page for 24 h.
- Images are sent as data URLs.

## 3. Design

- `judge(ev, rules, apiKey, { …, examples?: Record<checkpointId, JudgeExample[]> })` where
  `JudgeExample = { answer, why, dataUrl }`. `judgeGroup` appends, after the checkpoint list:
  `WORKED EXAMPLES FROM OTHER STORES (already judged by CXO studio; they show how to apply the rule, they are not
  this page):` then per example `[example for <id> "<title>": correct answer <ANSWER>, because <why>]` + image.
- Pure helper `examplesFor(rules, sets): Record<id, JudgeExample-without-image>` in `lib/scanV2/examples.ts`:
  only `active` sets, at most 3 per checkpoint, only checkpoints in `rules`.
- Loading for real scans: `judgeEvidence` loads active sets (`listActiveTeachSets()`, lab bucket) with their
  images as data URLs, cached in memory for 10 minutes; a load failure means "no examples" (a scan never fails
  because of examples).
- Cost guard (item 4): a set can only be turned on through the measure step (measure spec), which requires the
  checkpoint's lab accuracy **under 90%** at that time and an improvement. Small crops (store spec §3.2), max 3.
- Double check and second judge: examples are passed to the main judge only (default); the second judge stays an
  independent opinion.
- Verdict memory: answers cached before a set was turned on can be reused up to 24 h; accepted.

## 4. How we know it works

- `tests/examples.test.mjs`: `examplesFor` keeps active sets only, caps at 3, ignores checkpoints not judged;
  the prompt text helper (`exampleText`) produces the exact wording above.
- `npx tsc --noEmit`. No live judge call during the build (tokens): a measured run is in the handoff.
- With no active set (the state at merge), the request sent to the AI is byte-for-byte unchanged: a test on the
  pure content builder (`withExamples(content, [])` returns `content`).

## 5. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| Which judge gets examples | Main judge only; not the double check, not the lab's second judge |
| When examples are sent | Only for active sets (turned on by a measurement), max 3, small crops |
| Verdict memory | Not cleared when a set is turned on (≤ 24 h lag accepted) |
| Load failure | No examples, the scan goes on |
