# T2-04 · Spec · Password-protected store not tested

Ticket 2 · What to do #1 / Done when C · Priority: Medium · Fixable: Yes (test run)

## Issue

The forced-error test needs a password-protected Shopify store. No URL has been provided.

## Evidence (staging, 16–17 Dec 2026)

- Sheet row #49: "Not tested: no password-protected store URL provided"

## Requirements

- Scan ends failed with a clear reason ("store is password protected")
- Alert within 2 minutes

## Implementation tasks (start only after approval)

1. Get the URL
2. Run one free scan with a test email
3. Check status, reason, step and the alert time

## Done when

- failed + clear reason + alert < 2 min

## Dependencies

- Store URL
- OpenRouter approval

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T2-04-questions.md](../questions/T2-04-questions.md)
