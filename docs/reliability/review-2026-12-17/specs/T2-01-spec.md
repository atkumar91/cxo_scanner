# T2-01 · Spec · Full report not run on 30–50 stores with the new code

Ticket 2 · What to do #1 / Done when A · Priority: High · Fixable: Yes (test run)

## Issue

The ticket asks for the free scan and the full report on 30–50 stores. Free scans were run on 49 stores on 16 Dec. Full reports were last run on 24 Nov (32 stores), before the reliability and cart/checkout changes.

## Evidence (staging, 16–17 Dec 2026)

- docs/test-stores.csv: 32 report ids, all created 24 Nov
- 50_tested_stores_updated.xlsx: free scans only
- OpenRouter balance 16 Dec: $53.64 left, $29.72 used that day

## Requirements

- A full report per chosen store on staging, test email, no customer email sent
- Every report ends done or failed with a reason
- Results added to the problem list with store, step and error

## Implementation tasks (start only after approval)

1. Agree the store list and budget
2. Run reports a few at a time (2–3 in parallel) and watch the admin jobs page
3. Record per store: status, time taken, failed pages and their reason, missing cart/checkout pictures
4. Add rows to the problem list; rank problems by count

## Done when

- 30+ full reports run on the current staging code
- Each in a final status with a reason
- Problem list updated

## Dependencies

- OpenRouter approval and credit
- Supabase approval (writes report jobs)
- Browserbase keys on staging

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T2-01-questions.md](../questions/T2-01-questions.md)
