# T4-08 · Spec · Password stores: refuse the paid report before payment? (decision)

Ticket 4 · What to do #4 · Priority: Medium · Fixable: Decision

## Issue

A password-protected store cannot be captured at all. Today nothing stops a customer paying for a report on one.

## Evidence (staging, 16–17 Dec 2026)

- lib/fullReport/eligible.ts (no password check); plan open question O6

## Requirements

- The customer knows before paying, or gets a clear reason after

## Implementation tasks (start only after approval)

1. Decision from Louis
2. If refuse: password check in eligible.ts + message on the offer page

## Done when

- Decision recorded; behaviour matches it

## Dependencies

- Louis

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T4-08-questions.md](../questions/T4-08-questions.md)
