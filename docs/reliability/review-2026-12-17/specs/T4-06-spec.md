# T4-06 · Spec · Order/payment guard not checked live

Ticket 4 · What to do #5 · Priority: High · Fixable: Yes (check)

## Issue

Never placing an order is covered by unit tests, but the guard has not been watched on a real checkout. The reviewer also asked to confirm shipping rates still load and Browserbase captcha solving still works with the guard on.

## Evidence (staging, 16–17 Dec 2026)

- lib/scanV2/checkoutSafety.ts, tests/checkoutSafety.test.mjs (pass)
- Handoff 14 Dec §7 checks 1–4

## Requirements

- No order request leaves the scanner; shipping rates and checkout page still load

## Implementation tasks (start only after approval)

1. During the T4-01 run, search logs for "BLOCKED order/payment request" (expect none)
2. Check checkoutShippingNote and checkout times in the result file

## Done when

- 0 blocked-order lines, checkout times not slower than before

## Dependencies

- T4-01
- Vercel logs

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T4-06-questions.md](../questions/T4-06-questions.md)
