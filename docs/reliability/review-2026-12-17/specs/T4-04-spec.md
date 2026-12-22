# T4-04 · Spec · Missing pictures in old reports have no reason

Ticket 4 · What to do #2 · Priority: Low · Fixable: No (old data)

## Issue

The 24 Nov reports predate the reasons code, so their missing cart/checkout pictures have no reason. New reports store captureGaps.

## Evidence (staging, 16–17 Dec 2026)

- captureGaps absent in all 32 staging reports read on 17 Dec

## Requirements

- New reports: a reason for every missing cart/checkout picture

## Implementation tasks (start only after approval)

1. Confirm on the first new report (T2-01 / T4-01) that captureGaps is stored and shown

## Done when

- New report shows a reason for each missing picture

## Dependencies

- T2-01 or T4-01

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T4-04-questions.md](../questions/T4-04-questions.md)
