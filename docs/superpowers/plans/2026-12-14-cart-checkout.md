# Cart and Checkout Screenshots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cart drawer or cart page plus the first checkout screen, desktop and mobile, on at least 18 of 20
real Shopify stores; every miss has a written reason; the scanner provably never orders or types payment data.

**Architecture:** Two new pure, import-free modules hold every rule a test can pin: `lib/scanV2/captureGaps.ts`
(why a picture is missing, and what the customer reads) and `lib/scanV2/checkoutSafety.ts` (which fields may
be typed, which requests are aborted, the age-gate and quantity patterns). `lib/scanV2/capture.ts` calls them
inside the functions that already own each step. A Python runner (`scripts/eval/cart.py`, same pattern as
`run.py`) measures the result through `POST /scan/api/scan`.

**Tech Stack:** Next.js 14.2.5 (basePath `/scan`), TypeScript 5.5, Puppeteer 24 + Browserbase, Node 24
built-in test runner with type stripping (`node --test`, tests import `../lib/<x>.ts`), Python 3 stdlib.

**Specs (read the one named in each task):**
- `docs/superpowers/specs/2026-12-14-cart-checkout-audit-design.md` (items 1+2)
- `docs/superpowers/specs/2026-12-14-cart-checkout-reasons-design.md` (item 4)
- `docs/superpowers/specs/2026-12-14-cart-checkout-safety-design.md` (item 5)
- `docs/superpowers/specs/2026-12-14-cart-checkout-blockers-design.md` (item 3)

## Global Constraints

- Branch `feat/cart-checkout-updates` (from `staging`). Commit per task. Do not push, merge or deploy.
- No new npm dependencies.
- `lib/scanV2/captureGaps.ts` and `lib/scanV2/checkoutSafety.ts`: **no imports**, never throw, only
  type-strippable TypeScript (no `enum`, no `namespace`, no parameter properties).
- Tests: `tests/<name>.test.mjs`, run by the existing `npm test` (`node --test tests/*.test.mjs`).
- `npx tsc --noEmit` passes after every task; `npm run lint` gets no new errors.
- Generic only: no store or theme name in code (`LAB.md`). Checkpoint rules stay in Airtable.
- Never place an order. Never type payment details, email, phone or a name. Never type a date of birth.
- Owner decisions (2026-12-14): another available product may fill the cart when the scanned one is sold
  out; the scanner clicks an age gate's "yes"; it may type `Test` into required product-page text fields;
  `buy now` stays in the add-to-cart regex.
- Customer-facing text is plain English (French deferred, see Still Open). Raw capture notes never reach
  customers.
- Time budget: `/api/scan` `maxDuration = 300`; the checkout race stays at 100 s unless the audit shows
  otherwise. Any fix that adds time reports it from `facts.stageMs`.
- Line numbers below are as of `2197b88`.

## Still Open (does not block tasks; each is a decision point marked in its task)

| # | Question | Default the plan uses until answered | Affects |
|---|---|---|---|
| O1 | The 20 audit stores from Louis | Draft list from `docs/test-stores.csv` (Task 5) | Tasks 5, 9 |
| O2 | `BROWSERBASE_API_KEY` / `BROWSERBASE_PROJECT_ID` are redacted in the Vercel pull | Audit runs on the branch's Vercel preview, not locally | Tasks 5, 9 |
| O3 | AI cost of judging 20 test scans per audit run | Accepted (approach 1 of the audit spec) | Task 5 |
| O4 | New `diag` fields are returned on customer scans too (`route.ts:1291`) | Left as is: booleans, counts, our notes | Task 2 |
| O5 | Customer sentences per reason code, and the French versions | English sentences from the reasons spec §3.3 | Task 2 |
| O6 | Refuse the paid report for password stores in `eligible.ts` | Not built | none |
| O7 | Order/payment guard fires: alert the team, or log only | Log only | Task 4 |
| O8 | `LAB_KEY` redacted: `/scan/lab` can't be opened locally | Check the lab header change on the preview | Task 2 |

## Review Focus

1. A checkout note that is both a missing form and a password page (`no checkout form found (/password); …`)
   → `password`, not `no_form`. Test in Task 1.
2. Prefixed notes (`remote browser: took too long`, `our browser: the checkout refused …`) → the same code as
   without the prefix. Test in Task 1.
3. A back-in-stock or newsletter **email** field inside the product form, empty and required → never filled
   with `Test`. Test in Task 3 (`isSafeProductField`).
4. Checkout's own page load, its shipping-rates GraphQL `POST`, and the card iframe `GET` → never aborted by
   the guard (the screenshots need them). Test in Task 3.
5. Sold-out fallback where the first listed products are sold out too → skip to one with an available
   variant; none at all → note names `sold out`, so the reason is `sold_out`. Test in Task 1 (code) and
   checked in Task 7's audit run.

---

### Task 1: `captureGaps.ts` — one reason per missing cart or checkout picture

Spec: reasons §3.1.

**Files:**
- Create: `lib/scanV2/captureGaps.ts`, `tests/captureGaps.test.mjs`

**Interfaces:**
- Produces (exact, copy from the reasons spec §3.1): `GapArea`, `GapDevice`, `GapCode`, `CaptureGap`,
  `captureGaps(ev): CaptureGap[]`, `gapSentence(code: GapCode, area: GapArea): string`.

- [ ] **Step 1: Write the failing tests** in `tests/captureGaps.test.mjs`
  (`import { test } from 'node:test'`, `import assert from 'node:assert/strict'`,
  `import { captureGaps, gapSentence } from '../lib/scanV2/captureGaps.ts'`). A helper
  `full = { cartView: {}, mobileCartView: {}, checkout: [{}], mobileCheckout: [{}], cartTest: 'one item added, cart now holds 1' }`.
  - `captureGaps(full)` → `[]`; `{ ...full, cartView: undefined, cartPage: [{}] }` → `[]` (cart page counts).
  - Checkout codes, each with `checkout: [], mobileCheckout: []`, assert the desktop gap's `code`:

    | `checkoutNote` | code |
    |---|---|
    | `remote browser: no checkout form found (/password); page says: Enter store using password` | `password` |
    | `remote browser: the checkout refused our automated visit (bot check or error page); page says: x` | `blocked` |
    | `our browser: the checkout refused our automated visit (bot check or error page); page says: x` | `blocked` |
    | `remote browser: remote browser unavailable (500)` | `remote_down` |
    | `remote browser: remote browser did not connect` | `remote_down` |
    | `remote browser: took too long` | `timeout` |
    | `our browser: checkout did not load` | `timeout` |
    | `remote browser: no checkout form found (/checkouts/cn/abc); page says: x` | `no_form` |
    | `remote browser: cart empty, checkout not opened` | `not_run` |
    | `undefined` | `not_run` |
    | `remote checkout failed` | `other` |
  - Cart codes, with no cart picture on either device, from `cartTest`:
    `add-to-cart button stays disabled (option needed)` → `option_needed`;
    `no add-to-cart button found` → `no_add_button`; `clicked add to cart, nothing changed` → `add_refused`;
    `add to cart refused (422)` → `add_refused`; `add to cart refused (422: The product 'X' is already sold out.)`
    → `sold_out`; `not a Shopify product endpoint (404, page: X)` → `not_shopify`;
    `one item added, cart now holds 1` (item in cart, no picture) → `cart_not_opened`.
  - Devices: desktop checkout present, mobile missing → one gap `{ area: 'checkout', device: 'mobile', code: 'other', note: 'mobile checkout not captured' }`.
    Both missing → two gaps with the same code.
  - `note` keeps the raw note; `gapSentence('blocked', 'checkout')` contains `checkout` and not `remote browser`.

- [ ] **Step 2:** Run `npm test`. Expected: FAIL (`Cannot find module …captureGaps.ts`).

- [ ] **Step 3: Implement `lib/scanV2/captureGaps.ts`** per the spec's rules; match order exactly:
  `password` (`/\/password\b/`), `blocked`, `remote_down`, `timeout` (`took too long|did not load`),
  `sold_out` (`sold ?out`), `option_needed`, `no_add_button`, `add_refused` (`refused|nothing changed|click failed`),
  `not_shopify`, `no_form`, `not_run` (empty note or `cart empty`), else `other`. `gapSentence` texts: the
  reasons spec §3.3 table, verbatim, with "checkout" → "cart" for `area === 'cart'`.

- [ ] **Step 4:** Run `npm test` and `npx tsc --noEmit`. Expected: all pass.

- [ ] **Step 5: Commit** `git add lib/scanV2/captureGaps.ts tests/captureGaps.test.mjs && git commit -m "Cart and checkout: one reason per missing picture (captureGaps)"`

### Task 2: Show the reasons (diag, customer text, report alert, lab)

Spec: reasons §3.2, audit §4.1.

**Files:**
- Modify: `lib/scanV2/index.ts:222-233` (unknown evidence), `lib/scanV2/index.ts:276-293` (`diag`)
- Modify: `lib/fullReport/run.ts:27` (`ReportPageSnapshot`), `:88-92` (read `diag`), `:118-122` (snapshot), `:244-270` (`reportProblems`)
- Modify: `lib/lab/store.ts:49,157` and `app/lab/[id]/page.tsx:21,294`

**Interfaces:**
- Consumes: `captureGaps`, `gapSentence`, `CaptureGap` (Task 1).
- Produces: `diag` fields `cartView, mobileCartView: boolean; cartPage, mobileCartPage, checkout, mobileCheckout: number; checkoutNote?, checkoutShippingNote?: string; captureGaps: CaptureGap[]` (Task 5 reads them); `ReportPageSnapshot.captureGaps?: CaptureGap[]`; lab scan field `checkoutGap?: string` (the desktop checkout code).

- [ ] **Step 1:** In `judgeEvidence`, compute `const gaps = captureGaps(ev)` once; the cart unknown evidence
  (`:225`) becomes `gapSentence(desktop cart gap code ?? 'other', 'cart')`, the checkout one (`:232`)
  `gapSentence(desktop checkout gap code ?? 'other', 'checkout')`. No `ev.checkoutNote` in customer text.
- [ ] **Step 2:** Add the `diag` fields to `runScanV2`. (O4: kept on all scans.)
- [ ] **Step 3:** `run.ts`: read `data.diag?.captureGaps` next to `reportImages`, store it on the page snapshot;
  in `reportProblems`, for the product page replace `No checkout screenshot was saved.` with one line per gap:
  `` `${area} not captured on ${device}: ${code} (${note.slice(0, 140)})` ``.
- [ ] **Step 4:** Lab: store `checkoutGap` like `cartKind`; header shows `` ` · checkout: ${scan.checkoutGap}` `` when set.
- [ ] **Step 5:** `npx tsc --noEmit`, `npm test`. Then one local test scan of a product URL with an
  `@cxo.studio` email (`curl -s -X POST localhost:3000/scan/api/scan -H 'Content-Type: application/json' -d '{"url":"<product>","email":"eval-local@cxo.studio","scanId":"eval-local-1"}' | jq .diag`).
  Expected: `diag.captureGaps` lists the checkout as `not_run` (no Browserbase locally, O2) and the cart fields are filled.
- [ ] **Step 6: Commit** `"Cart and checkout reasons: in diag, report alert and lab; customers get a plain sentence"`

### Task 3: `checkoutSafety.ts` — allowed fields, aborted requests, age gate and quantity patterns

Spec: safety §3.1; blockers 2.3, 2.5, 2.6.

**Files:**
- Create: `lib/scanV2/checkoutSafety.ts`, `tests/checkoutSafety.test.mjs`

**Interfaces:**
- Produces:
  - `CHECKOUT_FIELDS = ['countryCode', 'zone', 'address1', 'postalCode', 'city'] as const`
  - `isSafeCheckoutField(f: { name?: string | null; type?: string | null; autocomplete?: string | null }): boolean`
  - `isSafeProductField(f: { name?: string | null; type?: string | null; autocomplete?: string | null; tag?: string | null }): boolean` — text input or textarea, not email/tel/name/card by `type`, `autocomplete` or `name`
  - `isOrderOrPaymentRequest(r: { url: string; method: string; postData?: string | null }): boolean`
  - `AGE_QUESTION: RegExp`, `AGE_YES: RegExp` (blockers 2.3, verbatim)
  - `minQuantity(description: string | null | undefined): number | null` — the number from a minimum-quantity message, only when 2..10

- [ ] **Step 1: Write the failing tests:**
  - `isSafeCheckoutField`: the five names → true; `email`, `phone`, `firstName`, `lastName`, `cardnumber`,
    `{ name: 'address1', autocomplete: 'email' }`, `{ name: 'address1', type: 'tel' }`, `{ name: 'x' }` → false.
  - `isSafeProductField`: `{ name: 'properties[Engraving]', type: 'text', tag: 'input' }` and
    `{ name: 'properties[Message]', tag: 'textarea' }` → true; `{ name: 'email', type: 'email', tag: 'input' }`,
    `{ name: 'contact[email]', type: 'text', tag: 'input' }`, `{ name: 'properties[Phone]', type: 'tel', tag: 'input' }` → false.
  - `isOrderOrPaymentRequest`: `POST …/checkouts/unstable/graphql` with body containing `SubmitForCompletion`
    → true; `POST https://deposit.us.shopifycs.com/sessions` → true; `POST https://checkout.pci.shopifyinc.com/sessions` → true;
    `POST …/checkouts/abc?previous_step=payment_method` → true; `POST …/checkouts/abc/processing` → true;
    `GET https://checkout.pci.shopifyinc.com/build/…` → false; `GET …/checkouts/cn/abc` → false;
    `POST …/checkouts/unstable/graphql` with body `Proposal` (shipping rates) → false; `POST /cart/add.js` → false.
  - `AGE_QUESTION` matches `Are you over 18?`, `Êtes-vous majeur ? Avez-vous 18 ans`, `Age verification`;
    not `Sign up for 18% off`. `AGE_YES` matches `Yes`, `Yes, I am 21`, `I am over 18`, `Enter`; not `No`, `Enter your email`.
  - `minQuantity`: `'The minimum quantity is 2'` → 2; `'You must buy at least 3'` → 3; `'minimum 50'` → null;
    `'sold out'` → null; `undefined` → null.

- [ ] **Step 2:** `npm test`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement.** `AGE_YES` must be anchored and length-bound (`^(yes|oui|ja|enter|i am (over )?(18|19|21)|confirm)\b[^]{0,20}$`, case-insensitive) so `Enter your email` fails.
- [ ] **Step 4:** `npm test`, `npx tsc --noEmit`. Expected: pass.
- [ ] **Step 5: Commit** `"Checkout safety: allowed fields, aborted order and payment requests, age and quantity patterns"`

### Task 4: Wire the safety rules into the capture

Spec: safety §3.2.

**Files:**
- Modify: `lib/scanV2/capture.ts` — `prepare` request listener (`:1950`), `checkoutStep` (`:2626-2640`), `revealShipping` `type()` and selects (`:2838-2870`)

**Interfaces:**
- Consumes: `isSafeCheckoutField`, `isOrderOrPaymentRequest` (Task 3).

- [ ] **Step 1:** In `prepare`'s `request` listener, first line: if `isOrderOrPaymentRequest({ url: req.url(), method: req.method(), postData: req.postData() })`, log `[capture] BLOCKED order/payment request <host><path>` (no body) and `return void req.abort()`. (O7: log only.)
- [ ] **Step 2:** In `checkoutStep`, before `goto`: when the page has no interception yet (Browserbase pages never ran `prepare`), `setRequestInterception(true)` with a listener that aborts the same requests and continues everything else. Pass a flag from the call site rather than detecting it: `checkoutStep(..., opts?: { guard?: boolean })`, `remoteCheckout` passes `{ guard: true }`.
- [ ] **Step 3:** `revealShipping`: before typing or selecting, read the element's `name`/`type`/`autocomplete`; skip and return `address field not allowed` when `isSafeCheckoutField` is false.
- [ ] **Step 4:** Rewrite the comment above `checkoutStep` (`:2626`): it types a public address only, through the allowlist, and order/payment requests are aborted (`checkoutSafety.ts`).
- [ ] **Step 5:** `npx tsc --noEmit`, `npm test`; one local test scan (as Task 2 Step 5). Expected: same `diag` cart fields as before Task 4, no `BLOCKED` line in the dev server log.
- [ ] **Step 6: Commit** `"Checkout safety: allowlist typed fields, abort order and payment requests"`

### Task 5: Audit runner and baseline

Spec: audit §4.2, §4.3.

**Files:**
- Create: `scripts/eval/cart.py`, `scripts/eval/cart-stores.json`
- Output: `scripts/eval/runs/cart-<YYYYMMDDHHMM>.json`

**Interfaces:**
- Consumes: the `diag` fields from Task 2.
- Produces: `cart.py --base URL [--only ids] [--workers 2] [--compare runs/cart-X.json]`; run file
  `{ "base", "stamp", "stores": [{ id, url, theme, seconds, error?, diag: {cartView, mobileCartView, cartPage, mobileCartPage, checkout, mobileCheckout, cartKind, captureGaps} }] }`.
  `good` = (`cartView || cartPage`) and (`mobileCartView || mobileCartPage`) and `checkout` and `mobileCheckout`.

- [ ] **Step 1:** `cart-stores.json`: 20 product URLs from `docs/test-stores.csv` mixing small Shopify, a
  paid theme, headless (bellroy, chubbies), blocked (bombas), EU and US (O1: replace with Louis's list when
  it comes). Each `{ "id", "url", "theme" }`; `theme` from `Shopify.theme.name`, read once by hand.
- [ ] **Step 2:** `cart.py`, copying `run.py`'s `call()` and argument style: email `eval-cart-{id}-{stamp}@cxo.studio`,
  scanId `eval-cart-{stamp}-{id}`, a failed scan is a row with `error`, never a crash. Print the table
  (columns in audit spec §4.2), `good: N/20`, then gap codes with counts, most frequent first. `--compare`
  prints stores that changed good↔bad.
- [ ] **Step 3:** Dry check: `python3 scripts/eval/cart.py --base http://localhost:3000 --only <one id>`.
  Expected: one row, checkout columns empty with reason `not_run` (O2).
- [ ] **Step 4:** Baseline on the branch's Vercel preview (O2): `python3 scripts/eval/cart.py --base https://<preview>`.
  Expected: 20 rows. Save the printed reason counts in the commit message: they order Tasks 6–8.
- [ ] **Step 5: Commit** runner, store list and the baseline run file: `"Cart and checkout audit: runner, 20 stores, baseline N/20"`.

### Task 5b: Capture-only audit route (added 2026-12-14, user decision: no OpenRouter cost per audit run)

Spec: audit §3, approach 2 (now chosen over approach 1; O3 closed).

**Files:**
- Modify: `lib/scanV2/captureGaps.ts` (add `captureSummary`), `lib/scanV2/index.ts` (`diag` spreads it), `tests/captureGaps.test.mjs`
- Create: `app/api/lab/capture/route.ts`; Modify: `vercel.json` (memory 3009 for the route, like `/api/scan`), `scripts/eval/cart.py`

**Interfaces:**
- Produces: `captureSummary(ev): { cartView, mobileCartView: boolean; cartPage, mobileCartPage, checkout, mobileCheckout: number; cartKind?, cart?, checkoutNote?, checkoutShippingNote?: string; captureGaps: CaptureGap[] }`;
  `POST /scan/api/lab/capture?key=<LAB_KEY>` body `{ url }` → `{ diag: captureSummary(ev), seconds }`, 403 unless `labAllowed(key)`, 400 without a URL, 422 with the `PageCheckError` message.
- `cart.py` calls the route (`--key` or `LAB_KEY` from the environment) instead of `/api/scan`; no rules, no judging.

- [ ] Test `captureSummary` (counts, booleans, gaps) → RED → implement → GREEN; `diag` uses it.
- [ ] Route + `vercel.json`; `npx tsc --noEmit`; `curl` without a key on a server with `LAB_KEY` set → 403 (no capture runs).
- [ ] `cart.py --selftest`; commit.

### Task 6: Pop-ups, cookie banners and age gates around the cart and checkout

Spec: blockers 2.1, 2.2, 2.3. Do this task in the order the baseline's counts say; skip a sub-step whose
reason never appeared (note it in the commit).

**Files:**
- Modify: `lib/scanV2/capture.ts` — `clearOverlays` (`:1382`), `cartView` (`:2382`), `cartPage` (`:2611`), `checkoutStep` (after the form wait, before screenshots)

**Interfaces:**
- Consumes: `AGE_QUESTION`, `AGE_YES` (Task 3).

- [ ] **Step 1:** `checkoutStep`: `await cleanPage(page, { unroll: false })` after the network-idle wait, before the express-button wait.
- [ ] **Step 2:** `cartView` and `cartPage`: run `clearOverlays(page)` once more at the start (late pop-ups). Country pop-ups are only hidden, never clicked.
- [ ] **Step 3:** `clearOverlays`: when a visible `[role="dialog"], dialog[open], [aria-modal="true"]` or fixed box's text matches `AGE_QUESTION`, click its first button whose text matches `AGE_YES`, once, before the hiding pass. Pass both regexes' `source` into `page.evaluate`.
- [ ] **Step 4:** `npx tsc --noEmit`; audit run with `--compare` against the baseline on the preview. Expected: no store good→bad; the targeted reasons drop.
- [ ] **Step 5: Commit** with the before/after `good` and reason counts.

### Task 7: Add to cart — sold out, minimum quantity, required personalisation

Spec: blockers 2.4, 2.5, 2.6.

**Files:**
- Modify: `lib/scanV2/capture.ts` — `cartTest` (`:2306-2330`), `clickAddToCart` (`:2231-2300`), `firstVariant` (`:2747`)

**Interfaces:**
- Consumes: `minQuantity`, `isSafeProductField` (Task 3).
- Produces: cart notes `add to cart refused (<status>: <Shopify description>)` and
  `one item added (another product: the one scanned is sold out), cart now holds N` — Task 1's tests already pin how these classify.

- [ ] **Step 1:** `cartTest`: on a refused add, read the JSON `description` and put it in the note (`add to cart refused (422: …)`).
- [ ] **Step 2:** `cartTest`: on a 422 where `minQuantity(description)` is a number, retry once with that quantity. (Pass `minQuantity`'s source logic in as a regex string: it runs inside `page.evaluate`.)
- [ ] **Step 3:** `cartTest`: when no variant of the product is available, fetch `/products.json?limit=10`, take the first product with an available variant, add it, note `one item added (another product: the one scanned is sold out), …`. None available → note `add to cart refused (all products sold out)`. Same fallback in `firstVariant` for Browserbase.
- [ ] **Step 4:** `clickAddToCart`, before the click: inside the product's `form[action*="/cart/add"]`, fill each visible, empty, `required` field that passes `isSafeProductField` with `Test` (real typing, `page.type`). Never outside that form.
- [ ] **Step 5:** `npx tsc --noEmit`, `npm test`; audit `--compare` on the preview. Expected: `sold_out`, `add_refused`, `option_needed` counts drop; no good→bad.
- [ ] **Step 6: Commit** with before/after counts.

### Task 8: Browserbase timeouts

Spec: blockers 2.7.

**Files:**
- Modify: `lib/scanV2/capture.ts` — `remoteCheckout` (`:2880-2915`), the race in `captureOnce` (`:3316-3324`)

- [ ] **Step 1:** `remoteCheckout`: session create + connect capped at 20 s, one retry on a 5xx or a missing `connectUrl`; note on final failure stays `remote browser unavailable (…)` / `did not connect` (Task 1 codes).
- [ ] **Step 2:** Keep partial results: `remoteCheckout` writes desktop tiles into a holder object as soon as they exist; the 100 s race resolves with that holder (`note: 'took too long'` only when desktop has no tiles; mobile tiles kept when present).
- [ ] **Step 3:** `npx tsc --noEmit`; audit `--compare` on the preview. Expected: `remote_down` and `timeout` counts drop; `stageMs` shows no scan above 280 s.
- [ ] **Step 4: Commit** with before/after counts.

### Task 9: Final audit and write-up

Spec: audit §6; ticket "Done when".

**Files:**
- Modify: `docs/test-stores.csv` (append the 20 audit stores with outcome and reason), `docs/checkpoints-and-testing.md` (one paragraph: how to run `cart.py`)

- [ ] **Step 1:** Final audit run on the preview, twice. Expected: `good` ≥ 18/20 both runs (±1 between runs), no gap with code `other`.
- [ ] **Step 2:** If below 18: list the failing stores and reasons in the commit and stop for a decision with Louis (new blocker addendum to the blockers spec), do not keep fixing blind.
- [ ] **Step 3:** Update the two docs; commit `"Cart and checkout audit: N/20 good, every failure with a reason"`.
- [ ] **Step 4:** Post the result table and the Still Open list (O1–O8, minus the answered ones) on the ClickUp ticket — only after the user confirms.
