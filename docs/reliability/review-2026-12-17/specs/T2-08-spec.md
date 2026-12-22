# T2-08 · Spec · Slow scans (6 stores over 120 s)

Ticket 2 · What to do #3 (sheet) · Priority: Medium · Fixable: Partly (code)

## Issue

Target is 60–120 s. Slow: doreandrose 136 s, nuori 249 s, skinlovers 125 s, tiege 132 s, loopearplugs 121 s, jeffreestarcosmetics 8 min 2 s (admin page 16 Dec).

## Evidence (staging, 16–17 Dec 2026)

- Each scan stores its time split in scan_jobs.answers.timing (resolveMs, captureMs, judgeMs, stageMs, combineMs, totalMs)
- Suspects: full retry after a failed batch, fixed waits in capture, PageSpeed (up to 55 s), second look on hard rules

## Requirements

- Median ≤ 120 s on the test set
- No drop in results quality on healthy stores

## Implementation tasks (start only after approval)

1. Read timing split for the slow stores
2. Name the slowest part; change one thing at a time
3. Re-measure 10 stores before/after

## Done when

- Median ≤ 120 s; before/after table

## Dependencies

- Supabase read approval
- OpenRouter approval for re-measure

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T2-08-questions.md](../questions/T2-08-questions.md)
