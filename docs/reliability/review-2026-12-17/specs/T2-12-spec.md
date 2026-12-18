# T2-12 · Spec · Report jobs: "never stuck" not re-tested on current code

Ticket 2 · What to do #4 · Priority: Medium · Fixable: Yes (test run)

## Issue

Free scans were confirmed on 16 Dec. Report jobs have their own sweeper (sweepStuckReports) and were not re-tested on the current staging code.

## Evidence (staging, 16–17 Dec 2026)

- lib/fullReport/run.ts sweepStuckReports
- Latest reports on staging: 24 Nov

## Requirements

- Each report and report page ends done or failed with a reason

## Implementation tasks (start only after approval)

1. During the T2-01 run, check every report and page status on the admin page after 15 minutes

## Done when

- No report or page left in an open status

## Dependencies

- T2-01

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T2-12-questions.md](../questions/T2-12-questions.md)
