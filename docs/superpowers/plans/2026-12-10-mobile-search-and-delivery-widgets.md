# Plan: mobile header search and delivery date widgets

Spec: `docs/superpowers/specs/2026-12-10-mobile-search-and-delivery-widgets-design.md`
Branch: staging (no feature branch). Two commits, one per issue.

## Issue 1: mobile header search

1. **Baseline** (before any change): run today's `measureHeaderSearch` on the test set and save the results in the
   scratchpad. Stores: esteden.be, graza.co/products/sizzle-drizzle-combo-pack, doreandrose.com (product page and
   collection), beardbrand, bellroy, bombas, brightland, cafedesguerriers.fr, chubbiesshorts.com.
2. **Change `measureHeaderSearch`** (`lib/scanV2/capture.ts`):
   - add the new signals: svg `<title>`, `aria-labelledby` text, `aria-controls` / `data-*` / `#hash` targets holding a
     search field, a circle-plus-line magnifier, and the `search-drawer` / `search-modal` elements;
   - return `null` when the header bar has an icon control that no rule can name. Known names: menu, cart/bag,
     account/login, wishlist, logo/home, country/language/currency.
3. **No change** to `measured.ts`: `null` already means "let the AI decide".
4. **Verify**: typecheck. Re-run the test set, compare with the baseline, and explain every change. Required:
   esteden.be and graza.co `true`, doreandrose.com `false`.
5. Commit: "Mobile search check: more ways to recognise the search button, no code fail when unsure".

## Issue 4: delivery date widgets

1. **Test pages** (scratchpad, served locally): a product-like page with "Order in: -, Get it by: ---" that fills
   after 1.5 s, one that never fills, one with no widget.
2. **Add `settleDeliveryDates(page)`** (`lib/scanV2/capture.ts`): detect placeholders, check every 200 ms for up to 3 s,
   return `{ state, text }` or `null` when no widget.
3. **Call it** on product pages only, desktop and mobile, after the scroll and settle steps and before the
   screenshots. Save it as `facts.deliveryDate` / `mobileFacts.deliveryDate` only when not null. Add a timing mark
   (`d.delivery`).
4. **After the AI** (`lib/scanV2/index.ts`, next to `applyGuards`): a small `applyUnfilledDelivery` step. For
   `recdjjHNmb8MYKOm3` and `rec1P19dSzhUvS4hp`, a fail with an empty widget becomes unknown, with the reason, `by: 'Code check'`.
5. **Verify**:
   - typecheck;
   - the helper on the 3 test pages: filled after ~1.5 s / empty after 3 s / no wait;
   - the after-AI step with a small script on hand-made answers: fail + empty → unknown; pass + empty → pass;
     fail + filled → fail; no fact → unchanged;
   - one full capture of a product page with no widget (esteden.be): no `deliveryDate` fact, no extra time.
6. Commit: "Delivery date widgets: wait up to 3 s for the date; an empty widget is couldn't check, never fail".

## After both

- Report the results, with a before/after table for issue 1.
- Lab, your side: re-scan the 4 mobile-search false-fail pages, and re-judge the arrival-date labels.
- Optional, paid: a US Browserbase scan of drsquatch.com/products/pine-tar.
