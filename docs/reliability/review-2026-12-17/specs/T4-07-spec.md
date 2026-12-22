# T4-07 · Spec · Deferred minor issues from the Ticket 4 review

Ticket 4 · What to do #3 · Priority: Low · Fixable: Yes (code)

## Issue

Known small gaps left after the 14 Dec review.

## Evidence (staging, 16–17 Dec 2026)

- Handoff 14 Dec §10: fillPersonalisation ignores placeholder/id/aria-label "email"; /products.json blocked is reported as "all sold out" and may pick a gift card or subscription; "another product" wording lost on min-quantity retry; confirmAge runs on homepage/category scans; mobile checkout timeout coded "other"

## Requirements

- Each fixed only if the audit shows it costs coverage, or it is a safety risk

## Implementation tasks (start only after approval)

1. Rank after T4-01
2. Fix "email" detection in fillPersonalisation first (safety: never type into an email field)

## Done when

- Tests per fix; audit not worse

## Dependencies

- T4-01

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T4-07-questions.md](../questions/T4-07-questions.md)
