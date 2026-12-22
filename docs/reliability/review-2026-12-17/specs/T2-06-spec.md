# T2-06 · Spec · Paid order with no report after 10 minutes: watchdog not verified

Ticket 2 · What to do #6 · Priority: High · Fixable: Yes (test, no payment)

## Issue

The watchdog alerts info@ when a paid order has no finished report 10 minutes after payment. It has never been seen working. A real payment must not be made to test it.

## Evidence (staging, 16–17 Dec 2026)

- lib/fullReport/watchdog.ts + watchdogRules.ts (unit tests: tests/watchdog.test.mjs)

## Requirements

- No real payment, no card details typed by anyone but the owner
- Alert once, with the order and each page's status

## Implementation tasks (start only after approval)

1. Agree the test method
2. If Stripe test mode: owner makes a test-mode order; stop the report or let it run past 10 min
3. Check the alert and its content
4. Otherwise: run the watchdog dry-run and its unit tests and document

## Done when

- One alert received for a late test order, or a documented dry run approved by Louis

## Dependencies

- Stripe test mode on staging (owner)
- Owner places any test order

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T2-06-questions.md](../questions/T2-06-questions.md)
