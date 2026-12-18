# T4-01 · Spec · 20-store cart and checkout audit never run

Ticket 4 · What to do #1–2 / Done when · Priority: High · Fixable: Yes (test run)

## Issue

The audit runner and the capture-only route are merged into staging, but no store has been run. This is the only way to measure "at least 18 of 20".

## Evidence (staging, 16–17 Dec 2026)

- scripts/eval/cart.py --selftest: ok (17 Dec)
- POST /scan/api/lab/capture on staging: 403 without the key
- LAB_KEY is empty in .env.local; /scan/lab on staging says "Not allowed"

## Requirements

- One capture per store, desktop + mobile
- Per store: cart drawer, cart page, checkout picture, and a reason for each missing one
- Never place an order or type payment details

## Implementation tasks (start only after approval)

1. Run: LAB_KEY=… python3 scripts/eval/cart.py --base https://cxo-scanner-git-staging-cxo-studio.vercel.app --workers 2
2. Save scripts/eval/runs/cart-<stamp>.json
3. Count good stores and reasons by frequency
4. Check Vercel logs: no "[capture] BLOCKED order/payment request"

## Done when

- 20 stores run, a reason for every missing picture, result file saved

## Dependencies

- LAB_KEY
- Browserbase keys on staging
- Approval for 20 Browserbase sessions

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T4-01-questions.md](../questions/T4-01-questions.md)
