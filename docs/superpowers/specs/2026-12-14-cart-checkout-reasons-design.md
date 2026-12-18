# Cart and checkout: a written reason for every missing screenshot — design

Status: draft, for Louis's review · Date: 2026-12-14 · Branch: `feat/cart-checkout-updates` (from `staging`) ·
ClickUp: [4 | Cart and checkout screenshots on every store](https://app.clickup.com/t/123yxub0t72), item 4 ·
Line numbers as of `2197b88`.

> 4. If it's impossible (password store, bot wall, non-Shopify checkout), say so clearly in the job, don't
> fail the whole report.

## 1. Intent

When the cart or the checkout picture is missing, the job says why, with one reason from a short fixed list.
The same reason feeds the audit table (item 1), the lab, the team alert and the "couldn't check" line the
customer reads. A missing cart or checkout never fails the report.

### Goals

- G1. Every missing cart or checkout picture, per device, has exactly one reason code.
- G2. The customer sees a plain sentence per code, never our raw capture note (§2, finding 3).
- G3. The team alert says which reason, so "Checkout mostly not checked" comes with the why.
- G4. No change to what is captured or how it is judged.

### Non-goals

- Fixing the causes (item 3 spec).
- Storing reasons in a new Supabase column. They live in the job's existing `snapshot` JSON.

## 2. Findings

1. **A missing cart or checkout already does not fail the job.** `judgeEvidence` turns the cart and checkout
   checkpoints into "couldn't check" (`lib/scanV2/index.ts:222–233`), and the report finishes. Only a product
   page that cannot be opened at all fails (`PageCheckError`, `capture.ts:66`); then
   `lib/fullReport/unchecked.ts` already shows cart and checkout as "could not be checked" with
   `plainReason`. So item 4 is about *saying why*, not about failure handling.
2. **The reasons exist, as free text.** `cartTest` and `checkoutNote` carry notes written at each exit of
   `cartTest`, `clickAddToCart`, `checkoutStep`, `remoteCheckout` and the 100-second race in `captureOnce`
   (e.g. `add-to-cart button stays disabled (option needed)`, `remote browser: took too long`,
   `our browser: the checkout refused our automated visit …`). A missing cart *view* (drawer did not open)
   leaves no note at all.
3. **The raw checkout note reaches customers.** `index.ts:232` writes
   ``We could not open checkout on this store (${ev.checkoutNote})`` into the result shown on
   `/scan/report`. That can read "remote browser: no checkout form found (/password); page says: …".
4. **The team alert has no reason.** `reportProblems` (`lib/fullReport/run.ts:244`) says "Checkout mostly not
   checked" or "No checkout screenshot was saved." and nothing more.
5. **The report page snapshot has room for it.** `ReportPageSnapshot` (`run.ts:27`) already holds `images`
   for cart and checkout; a `captureGaps` list fits next to it.

## 3. Design

### 3.1 New pure module `lib/scanV2/captureGaps.ts`

No imports, never throws, structural input type, so `node --test` loads it directly (same rule as
`lib/scanJobs/steps.ts` and `lib/fullReport/unchecked.ts`).

```ts
export type GapArea = 'cart' | 'checkout'
export type GapDevice = 'desktop' | 'mobile'
export type GapCode =
  | 'password'        // store locked behind /password
  | 'blocked'         // bot wall, captcha, access denied, "problem with our checkout"
  | 'not_shopify'     // no Shopify cart, or checkout is not Shopify's
  | 'sold_out'        // nothing available to add
  | 'option_needed'   // a required choice we could not make (size, engraving…)
  | 'add_refused'     // the store refused the item (quantity rule, app, 4xx)
  | 'no_add_button'   // no add-to-cart button found
  | 'cart_not_opened' // item in the cart, but neither drawer nor /cart showed it
  | 'remote_down'     // Browserbase session not created or not connected
  | 'timeout'         // took too long / did not load
  | 'no_form'         // checkout opened but no checkout form
  | 'not_run'         // step did not run (no Browserbase keys, not a product page, extended off)
  | 'other'
export type CaptureGap = { area: GapArea; device: GapDevice; code: GapCode; note: string }

/** Missing cart and checkout pictures, per device, with one reason each. Empty when all four are there. */
export function captureGaps(ev: {
  cartTest?: string; checkoutNote?: string; cartKind?: string
  cartView?: unknown; cartPage?: unknown[]; mobileCartView?: unknown; mobileCartPage?: unknown[]
  checkout?: unknown[]; mobileCheckout?: unknown[]
}): CaptureGap[]

/** The sentence a store owner reads in place of "couldn't check". Never the raw note. */
export function gapSentence(code: GapCode, area: GapArea): string
```

Rules:

- A device has a cart picture when it has a view or a cart page tile; a checkout picture when it has checkout
  tiles. Present → no gap for that area and device.
- Code from the note, first match wins, in this order: `password` (`/password`), `blocked`, `remote_down`,
  `timeout`, `sold_out`, `option_needed`, `no_add_button`, `add_refused` (`refused`, `nothing changed`),
  `not_shopify` (`not a Shopify`, a checkout on another host), `no_form`, `not_run` (no note at all, or
  `cart empty, checkout not opened`), else `other`.
- Cart item added (`cartTest` starts `one item`) but no picture → `cart_not_opened`.
- Mobile checkout missing while desktop checkout is there → `other` with note `mobile checkout not captured`
  (it has no note of its own today). Mobile checkout missing because desktop is missing → same code as
  desktop (it was never attempted, `capture.ts:3317`).
- `note` keeps the raw capture note for us (audit, lab, alert); customers get `gapSentence`.

Matching on the notes keeps the capture code untouched. The price: a reworded note silently becomes
`other`. The tests pin every note string the capture writes today, so a rewording fails a test.

### 3.2 Where the gaps go

| Where | Change |
|---|---|
| `diag` (`index.ts:276`) | `captureGaps: captureGaps(ev)`. The audit runner (item 1) prints from it. |
| Customer "couldn't check" (`index.ts:225`, `:232`) | Evidence becomes `gapSentence(code, area)` for the desktop gap (the judged one). Fixes finding 3. |
| Report page snapshot (`ReportPageSnapshot`, `run.ts:27`) | `captureGaps?: CaptureGap[]`, saved with the product page. |
| Team alert (`reportProblems`, `run.ts:244`) | "Checkout not captured on desktop + mobile: blocked (remote browser: …)" one line per gap, replacing "No checkout screenshot was saved." |
| Lab scan header (`app/lab/[id]/page.tsx:294`, stored via `lib/lab/store.ts:157` like `cartKind`) | ` · checkout: blocked` after ` · cart: drawer`. |

### 3.3 Customer sentences (`gapSentence`)

Plain, short, our fault where it is ours, same voice as `plainReason`:

| Code | Sentence (checkout; cart reads the same with "cart") |
|---|---|
| password | Your store is password protected, so our scan could not reach checkout. |
| blocked | Your checkout blocked our automated visit (a bot check), so we could not check this. |
| not_shopify | Your checkout is not Shopify's standard checkout, which our scan cannot open yet. |
| sold_out | The product we scanned was sold out, so we could not add it to the cart. |
| option_needed / add_refused / no_add_button | We could not add the product to the cart on your store, so we could not check this. |
| everything else | Our scan could not open checkout on your store this time, so we could not check this. |

French: the report has `locale`. Ship English first; the French strings are listed for Louis to write (§5).

## 4. How we know it works

- `tests/captureGaps.test.mjs` (first file in `tests/`, run by the existing `npm test`): one case per note
  string the capture writes today (§2 finding 2, grep `note:` in `capture.ts`), the four present/absent
  combinations per area, the mobile-follows-desktop rule, and "unknown note → `other`".
- The audit run (item 1) shows no `other` on the 20 stores, or each `other` gets its own code.
- `npx tsc --noEmit` passes.

## 5. Open questions for Louis

1. The customer sentences in §3.3, and who writes the French ones.
2. Password stores: today the whole product page fails before any cart step (`plainReason` says "blocked our
   scan … password page"). Should the report offer be hidden for them earlier, in
   `lib/fullReport/eligible.ts`? (A one-line `/password` redirect check.)

## 6. Update 2026-12-18: new code `guard_off`

Added on `staging` in `f1f3b85`:

```ts
  | 'guard_off'       // the order/payment block did not start, so checkout was not opened (safety spec §7)
```

- Rule: `/order guard could not start/i`, checked right after `password` (before `blocked`), so a
  `remote browser: …` prefix still maps to it.
- Customer sentence: the default one ("Our scan could not open checkout on your store this time…").
- Test: `tests/captureGaps.test.mjs`.
