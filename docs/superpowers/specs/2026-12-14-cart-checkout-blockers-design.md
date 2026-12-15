# Cart and checkout: fix the common blockers — design

Status: draft, owner decisions recorded (§5) · Date: 2026-12-14 · Branch: `feat/cart-checkout-updates` (from `staging`) ·
ClickUp: [4 | Cart and checkout screenshots on every store](https://app.clickup.com/t/123yxub0t72), item 3 ·
Line numbers as of `2197b88`.

> 3. Fix the common blockers: cookie banners, newsletter and country pop-ups, age checks, sold-out products,
> required options (size, engraving), quantity apps, Browserbase timeouts.

## 1. Intent

Raise the share of stores where we get a filled cart and the first checkout screen, on desktop and mobile,
to at least 18 of 20 (the ticket's "Done when"). Each fix is small, lives where the capture already handles
that step, and is kept only if the audit run (item 1) shows it helps without losing another store.

### Rules for every fix

- **Order by the audit, not by this list.** The baseline audit run groups failures by reason (item 4 codes).
  Fix the most frequent reason first. A blocker on this list that the audit never hits is not built (§5).
- **Generic, never per store.** No store name or theme name in the code (same rule as `LAB.md`).
- **In the existing function for that step.** No new capture module: `cleanPage`, `clearOverlays`,
  `cartTest`, `clickAddToCart`, `checkoutStep`, `remoteCheckout`, `captureOnce` in `lib/scanV2/capture.ts`.
- **Inside the time limit.** `/api/scan` has `maxDuration = 300` (`app/api/scan/route.ts:70`) and the
  checkout already races 100 s (`capture.ts:3319`). A fix that adds time says how much, measured with the
  existing `stageMs` marks (`mark('desktopCart')` etc.).
- **Safety rules apply** (item 5 spec): never place an order, never type payment details, email or phone.
- Each fix lands as its own commit, with the before/after audit lines in the commit message.

## 2. Blockers: what exists, the gap, the fix

### 2.1 Cookie banners

- **Today:** `cleanPage` clicks an accept button (multi-language), hides OneTrust, Didomi, Usercentrics,
  Cookiebot, Shopify's own banner and any fixed box about cookies (`capture.ts:599–640`). Run before
  `cartView` via `clearOverlays` and `liftPopupHiding`.
- **Gap:** the Browserbase checkout session never runs `cleanPage`: `setMarket` loads the homepage and goes
  straight to the cart permalink (`capture.ts:2897–2898`). Browserbase's residential IPs are often EU, where
  banners show and can cover the checkout's express buttons.
- **Fix:** call `cleanPage(page, { unroll: false })` in `checkoutStep` after the form wait, before the
  screenshots (`unroll` off: the checkout's own scroll column is handled by the viewport resize at
  `capture.ts:2701`).

### 2.2 Newsletter and country pop-ups

- **Today:** `cleanPage` hides fixed overlays covering 30%+ of the viewport and Klaviyo; `clearOverlays`
  hides big empty fixed layers before the add-to-cart click (`capture.ts:1382`).
- **Gaps:** (a) pop-ups that appear after a delay (exit-intent, 5–10 s timers) open *during* the cart steps,
  after `cleanPage` ran; (b) country/market pop-ups ("You're in Germany, go to the EU store?") whose button
  *navigates*, so hiding them is fine but clicking the wrong one leaves the product page.
- **Fix:** run `clearOverlays` + the `cleanPage` hiding tag again at the start of `cartView` and `cartPage`
  (it is cheap and already idempotent). Never click a country pop-up's buttons: hide only. The market is
  already decided by `homeMarket` / `setMarket`.

### 2.3 Age checks

- **Today:** nothing specific. A full-screen age gate is hidden by `cleanPage`'s big-overlay rule, but some
  gates also block the add-to-cart click or redirect until a cookie is set.
- **Fix (owner decision: click yes):** in `clearOverlays`, when a visible dialog's text matches an age
  question (`/(are you|êtes-vous|bist du|ben je) (over |at least )?(18|19|21)|of legal (drinking )?age|age verification/i`),
  click its confirming button (`/^(yes|oui|ja|enter|i am (over )?(18|19|21)|confirm)/i`) once. Never type a
  date of birth.

### 2.4 Sold-out products

- **Today:** `cartTest` adds the first *available* variant (`capture.ts:2316`); `firstVariant` does the same
  for Browserbase. The report's product comes from `resolve-product`, which skips unavailable products
  (#87). A product given directly (test scans, the audit, a buyer's own URL in `pickReportPages`) can be
  fully sold out: `add to cart refused (422)`.
- **Fix (owner decision: another product is fine):** when no variant of the scanned product is available, fill the cart with the first available
  product from `/products.json?limit=10` *for the cart and checkout steps only*. The product page
  checkpoints are still judged on the page given. The cart note says it: `one item added (another product:
  the one scanned is sold out)`. Also: put Shopify's 422 `description` in the note so the reason code
  (item 4) can say `sold_out` instead of `add_refused`.

### 2.5 Required options (size, engraving)

- **Today:** `cartTest` uses Shopify's `/cart/add.js`, which takes a variant and ignores the theme's required
  fields, so size choices are not a blocker on standard Shopify. `clickAddToCart` (the fallback for
  headless and refused adds) picks the first non-sold-out option in a group and the first `<select>`
  (`capture.ts:2262–2281`).
- **Gaps:** (a) required line-item properties (engraving text, gift message) checked by an app's JavaScript
  on click, which `clickAddToCart` cannot satisfy; (b) custom pickers that are neither radio groups nor
  `<select>`.
- **Fix (owner decision: typing "Test" is fine):** `/cart/add.js` already bypasses (a) on standard
  Shopify, so this is for `clickAddToCart` (headless stores and refused adds). Before the click, fill every
  visible, empty, required text field inside the product's add-to-cart form (`form[action*="/cart/add"]`,
  or inputs named `properties[…]`) with `Test`. Text and textarea only: never a field whose `type` or
  `autocomplete` says email, tel or a name (the safety spec's `isSafeCheckoutField` deny rules apply here
  too). Product page only, never checkout. (b) custom pickers: only if the audit shows them.

### 2.6 Quantity apps (minimum quantity, bundles)

- **Today:** quantity is always 1 (`capture.ts:2321`). A minimum-quantity app makes Shopify answer 422 with
  a description like "minimum quantity is 2".
- **Fix:** on a 422 whose description names a minimum (`/minimum|at least|min\.? ?(qty|quantity)/i` and a
  number ≤ 10), retry once with that quantity. The permalink (`cartItems`) carries the real quantity
  already. Bundle builders that need several products are `add_refused`, reported, not solved.

### 2.7 Browserbase timeouts

- **Today:** one race of 100 s for desktop then mobile checkout in one session (`capture.ts:3316–3324`);
  mobile runs only after desktop succeeds; a 402 falls back to a session without proxies
  (`capture.ts:2889`). No retry.
- **Gaps:** (a) a slow session-create or connect eats the whole budget; (b) when desktop takes 90 s,
  mobile never finishes inside the race, and the race result drops the mobile tiles.
- **Fix:** (a) time the session create + connect separately (cap 20 s, one retry on a 5xx or no
  `connectUrl`); (b) return desktop tiles as soon as they exist: the race resolves with what is done at
  100 s, not with an empty result. Measure the time per stage in the audit before changing the 100 s cap.

## 3. Mobile

Mobile cart pictures come from the same browser as desktop (`runMobile`, `capture.ts:3171`), so every
desktop fix above applies. Mobile checkout follows desktop checkout. After the desktop fixes, the audit
shows whether mobile needs its own fix; if so, it gets a short addendum here.

## 4. How we know it works

- Baseline audit run on the 20 stores (item 1), saved as `scripts/eval/runs/cart-<ts>.json`.
- One audit run per fix with `--compare` against the previous run: the target reason's count goes down,
  no store goes from good to bad.
- Final run: ≥ 18/20 good on desktop and mobile; every non-good store has a reason code that is not
  `other` (item 4).
- `npx tsc --noEmit` passes. Each fix that has pure logic (the age-question regex, the minimum-quantity
  parse) gets a case in `tests/`.

## 5. Owner decisions (2026-12-14)

| Topic | Decision |
|---|---|
| Sold-out product (2.4) | Another available product may fill the cart, for the cart and checkout steps only. |
| Age gates (2.3) | The scanner clicks the "yes, I am of age" button. Never types a date of birth. |
| Required personalisation (2.5) | The scanner may type `Test` into required product-page text fields. |
