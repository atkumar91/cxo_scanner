# T2-07 · Spec · "Detached Frame" error: no mobile screenshot (9 stores)

Ticket 2 · What to do #3 (sheet) · Priority: High · Fixable: Yes (code)

## Issue

On 8 stores the live preview failed with "Attempted to use detached Frame" and no mobile screenshot was saved; huel also had no mobile screenshot. The red banner is gone since 16 Dec, but the missing mobile picture remains.

## Evidence (staging, 16–17 Dec 2026)

- Stores: tenthousand.cc, tentree, thesill, tiege, loopearplugs, glossier, fashionnova, armedangels, huel
- lib/analyzeWebsiteStream.ts ~377–460: mobile shot taken on the same tab right after desktop; falls back to the desktop frame on error

## Requirements

- A real mobile screenshot on stores that reload during capture
- Fallback to today's behaviour if the retry also fails
- No slower scans on stores that work today

## Implementation tasks (start only after approval)

1. Reproduce on one store (tentree) and capture the exact error point
2. Retry the mobile shot once in a fresh tab on a detached-frame error
3. Unit-test the retry decision
4. Re-scan the 9 stores and 3 healthy controls; compare time and screenshots

## Done when

- ≥ 7 of 9 stores get a real mobile screenshot
- Healthy stores unchanged

## Dependencies

- OpenRouter approval for re-scans

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T2-07-questions.md](../questions/T2-07-questions.md)
