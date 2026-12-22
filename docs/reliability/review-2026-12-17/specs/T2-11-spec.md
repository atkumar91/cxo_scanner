# T2-11 · Spec · Paid report finds no product page: product, cart and checkout never checked

Ticket 2 · What to do #5 (paid report) · Priority: High · Fixable: Partly (code)

## Issue

In the manscaped and sezane reports (24 Nov) no product page was found, so the product page, cart and checkout all say "Could not be checked". A paying customer gets about a third of the report.

## Evidence (staging, 16–17 Dec 2026)

- Staging report c96b8f0f-5043-4898-ac5f-fe26886e243a (manscaped): "We could not find a product page on your store to scan"
- sezane report 536d8f22…: only homepage + category
- lib/fullReport/pages.ts uses /api/resolve-product (fixed for /products/category/… on 16 Dec)

## Requirements

- A product page is found on Shopify stores that block the best-sellers page
- If none is found, the customer is told and offered a way to give one

## Implementation tasks (start only after approval)

1. Check why resolve-product failed for manscaped and sezane today (public request, no cost)
2. Add a fallback: first product link on the collection page that was scanned
3. Re-run the two reports (OpenRouter approval)

## Done when

- manscaped and sezane reports include a product page, cart and checkout

## Dependencies

- Decision on customer flow
- OpenRouter approval

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T2-11-questions.md](../questions/T2-11-questions.md)
