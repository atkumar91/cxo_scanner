# T4-05 · Spec · Reasons in the job and the alert never seen live

Ticket 4 · What to do #4 · Priority: Medium · Fixable: Yes (check)

## Issue

Reasons are wired into the report product page, the team alert and the lab header, but no live job has shown them yet.

## Evidence (staging, 16–17 Dec 2026)

- lib/fullReport/run.ts (captureGaps on ReportPageSnapshot, reportProblems)
- lib/lab/store.ts checkoutGap
- Handoff 14 Dec: "Live verification of Tasks 2 and 4 was never run"

## Requirements

- Customer sees a plain sentence; team alert lists each gap with its code

## Implementation tasks (start only after approval)

1. Open the first new report with a missing picture; read the sentence
2. Check the matching alert email

## Done when

- Sentence shown, alert lists the gap code

## Dependencies

- T2-01 or T4-01
- info@ access

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T4-05-questions.md](../questions/T4-05-questions.md)
