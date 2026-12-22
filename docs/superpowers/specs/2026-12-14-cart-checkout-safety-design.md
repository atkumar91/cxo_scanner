# Cart and checkout: never place an order, never type payment details — design

Status: draft, owner decisions recorded (§5) · Date: 2026-12-14 · Branch: `feat/cart-checkout-updates` (from `staging`) ·
ClickUp: [4 | Cart and checkout screenshots on every store](https://app.clickup.com/t/123yxub0t72), item 5 ·
Line numbers as of `2197b88`.

> 5. **Never place an order. Never type payment details.**

## 1. Intent

Turn the rule the capture follows today by convention into two checks in code, so no blocker fix (item 3)
can break it by accident. Today the rule holds; nothing *enforces* it.

### Goals

- G1. On a checkout page, the scanner types only into a short allowlist of address fields. Never email,
  phone, name, card, or any field it does not recognise.
- G2. Even if code clicks the wrong button, the request that completes an order or stores a card is aborted
  before it leaves the browser.
- G3. No change to what the screenshots show (express buttons, payment methods and card fields still
  render: checkpoints judge them).

### Non-goals

- Abandoned-checkout emails: already impossible, since no email or phone is typed (`capture.ts:2626–2627`,
  `TEST_ADDRESS` comment above `:2815`). This spec keeps that true through G1.

## 2. What the capture does in checkout today (findings)

| Step | Code | Input sent to the store |
|---|---|---|
| Open checkout | `checkoutStep` (`capture.ts:2629`) | Navigation only: `/checkout` or the cart permalink `/cart/<variant>:<qty>`. One reload on "problem with our checkout". |
| Shipping methods | `revealShipping` (`capture.ts:2838`) | Desktop only, remote browser only (`entry && fill`): selects `countryCode`, types `address1`, `postalCode`, `city`, selects `zone`; presses Escape; clicks at (5, 5) to blur. Addresses are public landmarks (`TEST_ADDRESS`). |
| Screenshots | `checkoutStep` | None: scroll and viewport resize only. |
| Add to cart (before checkout) | `clickAddToCart` (`capture.ts:2231`) | Clicks the largest button matching `ATC`, which includes `buy now` (`capture.ts:2242`). On Shopify, "Buy it now" goes to checkout; it does not place an order. |

Nothing clicks a pay or complete-order button, and no card field is touched. The risk is future change:
item 3 adds clicks (age gates, pop-ups) and may type into product fields.

## 3. Design

### 3.1 New pure module `lib/scanV2/checkoutSafety.ts`

No imports, never throws (loaded by `node --test`, like `lib/scanJobs/steps.ts`).

```ts
/** The only checkout fields the scanner may fill, by Shopify's `name` attribute. */
export const CHECKOUT_FIELDS = ['countryCode', 'zone', 'address1', 'postalCode', 'city'] as const

/** May the scanner type into (or select in) this checkout field? Allowlist by name, and never when the
 *  field announces itself as email, phone, name, card or payment, whatever its name. */
export function isSafeCheckoutField(f: { name?: string | null; type?: string | null; autocomplete?: string | null }): boolean

/** Is this request one that completes an order or sends card data? Then it is aborted. */
export function isOrderOrPaymentRequest(r: { url: string; method: string; postData?: string | null }): boolean
```

`isOrderOrPaymentRequest` is true for:

- any `POST` whose body names Shopify's order submit mutation (`/submitForCompletion|SubmitForCompletion|completeCheckout/`);
- any `POST` to the card vault (`deposit.*.shopifycs.com`, `checkout.pci.shopifyinc.com` `/sessions`);
- any `POST` to a classic checkout's payment step (`/checkouts/…` with `step=payment_method` or
  `previous_step=payment_method`, or `/processing`).

`GET` loads of those hosts stay allowed: the card iframes must render for the screenshots (G3).

### 3.2 Wiring in `capture.ts`

1. `revealShipping`'s `type()` helper (`capture.ts:2852`) and the two `page.select` calls: read the element's
   `name`, `type`, `autocomplete` and skip it unless `isSafeCheckoutField` says yes. A skipped field is a
   shipping note (`address field not allowed`), never an exception.
2. `checkoutStep`, first thing, before `goto`: a request guard on that page.
   - Our browser already uses request interception (`prepare`, `capture.ts:1950`); a second `request`
     listener would race it. So the guard goes **inside** the existing listener in `prepare` (one
     `if (isOrderOrPaymentRequest(…)) return void req.abort()` at the top), and `checkoutStep` turns
     interception on for the Browserbase pages, which never ran `prepare`
     (`setRequestInterception(true)` + the same listener, nothing else blocked there).
   - An aborted request logs `[capture] BLOCKED order/payment request <host><path>` (no body: it could
     hold an address) and sets the checkout note `blocked an order or payment request`.
3. A comment above `checkoutStep` stating the rule and pointing to `checkoutSafety.ts`, for whoever adds a
   click there next.

### 3.3 `buy now` in the add-to-cart regex

Kept: on Shopify "Buy it now" opens checkout with the item, like our cart permalink, and the request guard
covers the rest. Removing it would lose stores whose only button is "Buy now". Owner decision: keep it.

## 4. How we know it works

- `tests/checkoutSafety.test.mjs`:
  - `isSafeCheckoutField`: each of the five names → true; `email`, `phone`, `firstName`, `lastName`,
    `cardnumber`, an `address1` with `autocomplete="email"`, an `address1` with `type="tel"`, an unknown
    name → false.
  - `isOrderOrPaymentRequest`: a recorded `SubmitForCompletion` body, a `POST` to the vault, a classic
    `payment_method` step → true; the checkout page `GET`, the vault iframe `GET`, the shipping-rates
    query, `/cart/add.js` → false.
- Audit run (item 1) after the change: same `good` count as before (G3: nothing the screenshots need is
  blocked), and no `BLOCKED` log line on any of the 20 stores (nothing tries to order today).
- `npx tsc --noEmit` passes.

## 5. Owner decisions and open question

Decided 2026-12-14:

- `buy now` stays as an add-to-cart fallback (§3.3).
- Product page only (blockers spec 2.5): the scanner may type `Test` into required personalisation fields
  of the add-to-cart form, and click an age gate's "yes". Neither is allowed on a checkout page; the
  `isSafeCheckoutField` deny rules (email, tel, name, card) apply to the product-page fields as well.

Still open:

1. When the guard fires, should it also alert the team (`lib/scanJobs/alert.ts`), or is the log enough?
   It should never fire; when it does, a code change is wrong.

## 6. Found, not in scope

- The comment on `checkoutStep` (`capture.ts:2626`) says "We never type anything", but `revealShipping`
  types a public address on desktop. The wiring in §3.2 item 3 rewrites that comment.

## 7. Update 2026-12-18: the guard can no longer switch off silently

Found in review: `guardOrders` (the order/payment block for pages that never ran `prepare`, such as the
Browserbase checkout) swallowed a failure of `Fetch.enable`. The page was then marked as guarded and the
checkout opened with **no** order/payment block.

Fixed on `staging` in `f1f3b85` (`lib/scanV2/capture.ts`):

- `guardOrders(page)` returns `true` only when the block is on: the page already ran `prepare`, or
  `Fetch.enable` succeeded. The page is added to `GUARDED` only then.
- `checkoutStep` calls it first and, on `false`, returns no screenshot with the note
  `order guard could not start, checkout skipped`. It never opens checkout unprotected.
- Every checkout (our browser, Browserbase desktop and mobile) goes through `checkoutStep`, so all of them
  are covered.
- The note maps to the reason code `guard_off` (reasons spec, §6). Test:
  `tests/captureGaps.test.mjs` ("checkout skipped because the order guard did not start").
