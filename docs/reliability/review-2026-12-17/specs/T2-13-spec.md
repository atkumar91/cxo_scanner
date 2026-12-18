# T2-13 · Spec · Checkpoint title does not match its rule (bellroy, Header #1)

Ticket 2 · Found during testing · Priority: Low · Fixable: Yes (data)

## Issue

Reported from a Lab run on 16 Dec: checkpoint 1 (Header) is titled "Are search results optimized for mobile with touch-friendly design?" but its pass/fail rule is about the main menu linking to the money pages.

## Evidence (staging, 16–17 Dec 2026)

- User's Lab run result (16 Dec); not yet re-checked by the reviewer
- Checkpoint rules live in Airtable (LAB.md)

## Requirements

- Each checkpoint's title matches its rule

## Implementation tasks (start only after approval)

1. Find the checkpoint record id in the bellroy Lab scan
2. Compare title and rule in Airtable
3. Fix in Airtable (Louis) or fix the mapping in code

## Done when

- Title and rule match on a re-judged scan

## Dependencies

- Airtable access (Louis)

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T2-13-questions.md](../questions/T2-13-questions.md)
