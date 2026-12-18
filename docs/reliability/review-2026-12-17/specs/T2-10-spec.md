# T2-10 · Spec · Report summary claims areas were checked when they were not

Ticket 2 · What to do #5 · Priority: Medium · Fixable: Yes (code / copy)

## Issue

When pages fail, the overview still says "We ran N checkpoints on your homepage, a collection, your best seller, the cart and checkout". In the doreandrose report only the homepage was checked (11 checkpoints).

## Evidence (staging, 16–17 Dec 2026)

- Staging report 62c87a57-96e9-402b-ba3d-509d17ad9544 (doreandrose): 4 areas "Could not be checked", summary lists all areas
- Both doreandrose and manscaped show "about €15k per month" from very different checks

## Requirements

- The summary names only the areas actually checked
- Unchecked areas are listed with their reason

## Implementation tasks (start only after approval)

1. Agree the copy
2. Build the summary from the pages that finished
3. Check on the doreandrose and manscaped reports

## Done when

- Summary matches the checked areas on both reports

## Dependencies

- Copy from Louis

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T2-10-questions.md](../questions/T2-10-questions.md)
