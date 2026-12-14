# Teach the AI with past corrections: measure, keep only what helps — design

Status: approved for planning (owner defaults, 2026-12-14) · Date: 2026-12-14 · Branch: `feat/teach-with-examples`
· ClickUp: [7](https://app.clickup.com/t/123yxub0t74), item 5 · Depends on: store and judge specs.

> 5. Measure: re-judge in the lab with and without examples. Keep them only where accuracy goes up.

## 1. Intent

For one checkpoint, Louis clicks "Measure": the checkpoint is judged again on every labelled lab scan, once
without and once with its examples, on the same saved evidence. Agreement with his labels before and after is
stored on the set; the set turns on only if the checkpoint was under 90% and the score went up.

## 2. Findings

- The lab already re-judges saved evidence (`app/api/lab/rejudge/route.ts`, `loadEvidence`, `judgeEvidence`),
  all checkpoints of a scan at once. It costs OpenRouter tokens; that is the nature of item 5.
- Agreement = same answer as the label, "skip" labels and the scanner's "couldn't check" left out (the
  scoreboard's rule, `lib/lab/scoreboard.ts:52`).
- A scan's examples must not be judged with **its own** crop as an example (it would be told the answer).

## 3. Design

- Pure (`lib/scanV2/examples.ts`):
  - `agreement(pairs: { label: string; answer: string }[]): { agree; labelled }` (scoreboard's rule).
  - `shouldActivate(before, after, target = 0.9): boolean` = `before.labelled > 0`, before rate < target, after
    rate > before rate.
  - `estimateCalls(scans: number): number` = `2 × scans` (one call without, one with, per scan).
- `POST /scan/api/lab/teach/measure?key=` `{ checkpoint, confirm?: true }`:
  - Without `confirm`: returns `{ scans, calls, estimatedUsd }` only (no AI call): the page shows it first.
  - With `confirm`: for each lab scan that has a label for the checkpoint and saved evidence (max 40 scans, newest
    first), `judge(ev, [rule], key, { verify: false })` without, then with the examples **minus any taken from
    that scan**; stores `measured = { before, after, scans, costUsd, at, model }`, `active = shouldActivate(…)`.
    `maxDuration = 300`; at most 4 scans in parallel.
- Manual switch: `POST /scan/api/lab/teach/active?key=` `{ checkpoint, active }` turns a set off any time; on
  only if its stored measurement says `shouldActivate` (no turning on unmeasured sets).
- `estimatedUsd` uses the average `costUsd` per call from the lab scans' saved costs when available, else 0.003.

## 4. How we know it works

- `tests/examples.test.mjs`: `agreement` skips `skip` and `unknown`; `shouldActivate` false at ≥ 90%, false when
  equal, true when up; `estimateCalls`.
- Route refusal paths locally (403, 400, 404 unknown checkpoint). The confirmed run costs tokens: **not run
  during the build**; it is the first thing to do with Louis (handoff).

## 5. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| What "goes up" means | After agreement rate strictly above before, and before under 90% |
| Scope of a run | One checkpoint per run, up to 40 newest labelled scans |
| Spending | Always shows the call count and estimate first; runs only on an explicit confirm |
| Own-crop leakage | A scan never sees an example cropped from itself |
| Unmeasured sets | Cannot be turned on |
| Not measurable (after final review) | Checkpoints with a double check (`DOUBLE_CHECK`) or measured in code (`MEASURED`) |
| Same store (after final review) | Measure and lab re-judge never show a crop from the same store |
| Time budget (after final review) | No new scans after 240 s; what was measured is saved |
