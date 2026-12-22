# T4-02 · Spec · Louis's 20-store list not provided (draft in use)

Ticket 4 · What to do #1 · Priority: Medium · Fixable: No (needs Louis)

## Issue

The ticket says Louis gives the list (Dawn, Impulse, Prestige, custom themes). The repo has a draft: 11 small Shopify stores, 5 headless/custom, bombas as a homepage URL (it rate-limits us).

## Evidence (staging, 16–17 Dec 2026)

- scripts/eval/cart-stores.json (draft)
- Handoff 14 Dec §6

## Requirements

- 20 real Shopify stores covering Dawn, Impulse, Prestige and custom themes

## Implementation tasks (start only after approval)

1. Get the list
2. Update cart-stores.json with product URLs
3. Run cart.py --selftest

## Done when

- List approved by Louis in the file

## Dependencies

- Louis

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T4-02-questions.md](../questions/T4-02-questions.md)
