# T4-03 · Spec · Coverage below target: 13 of 20 (last measured 24 Nov)

Ticket 4 · Done when · Priority: High · Fixable: Partly

## Issue

On the draft list, 13 of 20 stores had cart + checkout on desktop and mobile in the 24 Nov reports. Misses: bellroy (cart only), chubbiesshorts (checkout only), rothys (checkout only), gymshark (none), skims (none), tiege (product page redirected), bombas (blocked).

## Evidence (staging, 16–17 Dec 2026)

- Staging /scan/api/report/<id> for the 32 report ids in docs/test-stores.csv (read 17 Dec)
- Fixes built after 24 Nov are not measured yet

## Requirements

- ≥ 18 of 20 good, every miss with a reason

## Implementation tasks (start only after approval)

1. Run the audit (T4-01) as the new baseline
2. Fix the most frequent reason first; re-run with --compare after each fix
3. Run the final audit twice

## Done when

- ≥ 18/20 twice in a row, or Louis accepts the reasons for the rest

## Dependencies

- T4-01
- T4-02

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T4-03-questions.md](../questions/T4-03-questions.md)
