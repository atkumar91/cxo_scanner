# Cart and checkout audit run — design

Status: draft, for Louis's review · Date: 2026-12-14 · Branch: `feat/cart-checkout-updates` (from `staging`) ·
ClickUp: [4 | Cart and checkout screenshots on every store](https://app.clickup.com/t/123yxub0t72), items 1 and 2 ·
Line numbers as of `2197b88`.

Items 1 ("run the capture on 20 stores") and 2 ("for each: did we get the cart drawer, the cart page, the
first checkout screen? If not, why?") are one piece of work: item 2 is the output of item 1's run. This spec
covers both. The fixes (item 3), the reasons (item 4) and the safety rules (item 5) have their own specs:

- `2026-12-14-cart-checkout-blockers-design.md` (item 3)
- `2026-12-14-cart-checkout-reasons-design.md` (item 4)
- `2026-12-14-cart-checkout-safety-design.md` (item 5)

## 1. Intent

One command runs the real capture on a fixed list of 20 Shopify stores, desktop and mobile, and writes
down, per store and device, which cart and checkout screenshots we got and, for each one we did not, why.
Run it before any fix (baseline), after each fix, and at the end ("Done when": 18 of 20 good on both
devices, every failure with a reason).

### Goals

- G1. Same capture as the paid report: `captureEvidence` with `extended: true` and Browserbase on. No
  second copy of the capture logic.
- G2. Per store: drawer, cart page and checkout first step, each for desktop and mobile, as yes/no, plus the
  reason when no.
- G3. Results kept in the repo next to the other eval runs, so a fix can be compared with the baseline.
- G4. A store counts as **good** when it has a filled-cart picture (drawer or cart page) and a checkout
  picture, on both desktop and mobile.

### Non-goals

- Judging checkpoints. The audit measures capture only; accuracy stays in the lab.
- A UI. The output is a JSON file and a printed table, like `scripts/eval/score.py`.

## 2. What exists today (findings)

| Piece | Where | Relevant here |
|---|---|---|
| Capture of cart and checkout | `lib/scanV2/capture.ts` `captureOnce` (~3260–3340) | Runs only with `extended`. Desktop: `cartTest` → `clickAddToCart` fallback → `cartView` → `cartPage`. Checkout: `remoteCheckout` (Browserbase) when `BROWSERBASE_API_KEY` is set and the URL is a product, else `checkoutStep` in our browser. Mobile cart: same browser, inside `runMobile` (~3171). Mobile checkout: only if desktop checkout got tiles (~3317, ~3175). |
| What the capture says about cart and checkout | `Evidence.cartTest`, `cartKind`, `checkoutNote`, `checkoutShippingNote` (`capture.ts:16`) | Free-text notes; prefixed `our browser:` / `remote browser:` for checkout. |
| What a scan returns about it | `runScanV2` `diag` (`lib/scanV2/index.ts:276`) | `cart`, `cartKind`, `cartImages` (a single count). **No checkout fields at all**, and no split per device. |
| Eval runner | `scripts/eval/run.py` | Python, stdlib only, calls `POST {base}/scan/api/scan` with an `eval-…@cxo.studio` email, writes `scripts/eval/runs/<timestamp>.json`. |
| Test emails turn `extended` on | `app/api/scan/route.ts:1190` (`includeDrafts: isTestEmail(email)`), `index.ts:271` (`extended` when any rule is Draft) | An `@cxo.studio` scan already captures cart and checkout. |
| Earlier store list | `docs/test-stores.csv` (32 stores, Nov 2026) | Notes like "Headless: cart works, checkout does not", "Blocked even via Browserbase". |

## 3. Approaches considered

**Update 2026-12-14 (owner decision):** approach 2 replaces approach 1, so audit runs cost no OpenRouter
tokens. Built as `POST /scan/api/lab/capture?key=<LAB_KEY>` (`app/api/lab/capture/route.ts`), behind the
lab's own `labAllowed`, returning `captureSummary(ev)` (`lib/scanV2/captureGaps.ts`). `cart.py` calls it;
§4.2's `/api/scan` call and open question 2 are superseded.

1. **A Python runner over `POST /scan/api/scan`, with checkout added to `diag`** (chosen). Reuses
   `run.py`'s pattern and the real route. Cost: each store is also judged (AI calls, about the price of one
   test scan). Works against `http://localhost:3000` and a Vercel preview alike.
2. A capture-only API route. Cheaper per run, but a new route with its own auth for a tool used a few times.
3. A Node script importing `capture.ts` directly. Breaks on the `@/` path aliases and on Next's server-only
   imports; would need a bundler step.

## 4. Design

### 4.1 Code change: checkout and per-device cart in `diag` (`lib/scanV2/index.ts`)

Add to the `diag` object in `runScanV2`, next to the existing `cart` fields. Booleans and counts only, no
images or page text:

```ts
cartView: !!ev.cartView, mobileCartView: !!ev.mobileCartView,
cartPage: ev.cartPage?.length || 0, mobileCartPage: ev.mobileCartPage?.length || 0,
checkout: ev.checkout?.length || 0, mobileCheckout: ev.mobileCheckout?.length || 0,
checkoutNote: ev.checkoutNote, checkoutShippingNote: ev.checkoutShippingNote,
captureGaps: captureGaps(ev),            // from the reasons spec (item 4); the runner prints the raw notes until it lands
```

`diag` is already in every `/api/scan` response (`route.ts:1291`), see §7.3.

### 4.2 The runner: `scripts/eval/cart.py`

Same shape and style as `run.py` (stdlib, `argparse`, `concurrent.futures`, same `call()` helper):

```
python3 scripts/eval/cart.py --base http://localhost:3000 [--only id1,id2] [--workers 2]
```

- Reads `scripts/eval/cart-stores.json`: `[{ "id", "url", "theme" }]`, `url` a product page.
- One `POST {base}/scan/api/scan` per store, email `eval-cart-{id}-{stamp}@cxo.studio`, `scanId`
  `eval-cart-{stamp}-{id}`. Workers default 2: Browserbase sessions are the bottleneck.
- Writes `scripts/eval/runs/cart-<timestamp>.json`: per store, the `diag` cart and checkout fields, the
  error if the scan failed, and seconds taken.
- Prints one table, one row per store:

  ```
  store            theme     D drawer  D page  D checkout  M drawer  M page  M checkout  good  reason
  ```

  then `good: N/20` and the reasons grouped with their counts (most frequent first). That list is the
  backlog for item 3.
- `--compare runs/cart-<a>.json` prints which stores changed from good to bad or back.

### 4.3 The store list: `scripts/eval/cart-stores.json`

20 product URLs. **Louis gives the list** (ticket: Dawn, Impulse, Prestige, custom themes). Until then a
draft from `docs/test-stores.csv` covering: small Shopify on Dawn, a paid theme, a headless storefront
(bellroy, chubbies), a store that blocks us (bombas), a store with required options, an EU and a US store.
The `theme` field comes from `Shopify.theme.name` on the page, read once by hand.

## 5. Where it runs

- **Locally**: needs `BROWSERBASE_API_KEY`, `BROWSERBASE_PROJECT_ID`, `OPENROUTER_API_KEY`, the Airtable and
  Supabase keys in `.env.local` (`npm run env:pull`). Our browser runs on the laptop's IP, not Vercel's
  Frankfurt IP: bot walls can differ.
- **On the branch's Vercel preview** for the numbers that count, since that is what production runs.
  Baseline and final runs are both taken there.
- **Free run, no Browserbase** (added 2026-12-18, `f1f3b85`): `POST /scan/api/lab/capture?browserbase=0`, or
  `python3 scripts/eval/cart.py --base <deployment> --no-browserbase`. Our own browser only: no Browserbase
  session, no retry there, checkout tried in our browser. Measures the cart steps for free; Shopify refuses most
  checkouts in our browser, so the "18 of 20" target cannot be judged from it.
- **Not on a laptop**: on 2026-12-18 Shopify's bot check ("Verify your browser", 403) refused the scanner's
  browser from a laptop for 4 of 5 stores tried, while a plain visit got the page. Run audits on a deployment.
- On macOS, Python may lack its certificate list (`CERTIFICATE_VERIFY_FAILED`): run with
  `SSL_CERT_FILE=/etc/ssl/cert.pem`.

## 6. How we know it works

- The baseline run produces a row for all 20 stores, including the ones that fail (the error is a row,
  never a crash of the runner).
- Running it twice on the same commit gives the same `good` count within ±1 store.
- `npx tsc --noEmit` passes.

## 7. Open questions for Louis

1. The 20 stores (and whether the 32 in `docs/test-stores.csv` should be the pool).
2. Is the AI cost of judging 20 test scans per run acceptable, or do we want the capture-only route
   (approach 2)?
3. `route.ts:1291` returns `diag` on every scan, customers included. The new fields are booleans, counts and
   our own notes (nothing secret), so this spec leaves that as it is. Say if they should be test-scan only.

## 8. Found, not in scope

- `package.json` has `"test": "node --test tests/*.test.mjs"` and `lib/fullReport/unchecked.ts` /
  `lib/scanJobs/steps.ts` name `tests/unchecked.test.mjs` / `tests/steps.test.mjs`, but there is no
  `tests/` folder on `main` or `staging`. The reasons and safety specs add the first test files.

## 9. First free run, 2026-12-18 (staging `f1f3b85`, `--no-browserbase`)

Run file: `scripts/eval/runs/cart-202612181108.json`. No OpenRouter, no Browserbase.

| Result | Stores |
|---|---|
| Cart on desktop **and** mobile | 9/20: gigi-store, brightland, cafedesguerriers, packagefreeshop, cornhole, kettleandfire, partakefoods, ohpolly, yellowleafhammocks |
| Cart on desktop only | 2: brooklinen (mobile timeout), thesill (mobile cart not opened) |
| No result: the request hit Vercel's 300 s limit (504 `FUNCTION_INVOCATION_TIMEOUT`) | 6: ecoalf, snocks, beardbrand, nuori, helmboots, esteden |
| Blocked at the product page (no Browserbase retry in this mode) | 2: tiege, tiptoe |
| Cart is not Shopify's | 1: gymshark |
| Checkout in our browser | desktop on 3 (brooklinen, cornhole, partakefoods), mobile on 0; the rest `blocked` or `no_form` |

`good` (cart + checkout on both devices): 0/20, as expected without Browserbase.

**Found, to fix next:** the capture should answer by `CAPTURE_BUDGET_MS` (270 s), but 6 stores ran past the
route's 300 s and returned nothing, not even the cart part. A slow store must still return what it got.

**Fixed the same day (`8a0230c`):** without Browserbase, checkout ran in our own browser, desktop then mobile,
one step after another with no time limit. Each own-browser checkout is now capped at 60 s (or what is left of
the budget), and the phone visit gets what is left of the budget; what finished is kept, the rest is noted
`took too long (scan time limit reached)` (code `timeout`). Runs with Browserbase are unchanged.

### 9.1 Re-run of the 6 time-outs, 2026-12-18 (staging `8a0230c`, `--no-browserbase`)

Run file: `scripts/eval/runs/cart-202612181203.json`. 5 of 6 now answer.

| Store | Before | After | Cart (desktop / mobile) | Checkout (desktop / mobile) |
|---|---|---|---|---|
| ecoalf | 504, nothing | 159 s | yes / yes | no form / no form |
| snocks | 504, nothing | 273 s | yes / took too long | no form / no form |
| beardbrand | 504, nothing | 202 s | yes / yes | **yes / yes (good)** |
| nuori | 504, nothing | **504 again (301 s)** | — | — |
| helmboots | 504, nothing | 221 s | yes / yes | took too long / took too long |
| esteden | 504, nothing | 172 s | yes / yes | no form / no form |

**Totals after both runs (20 stores, no Browserbase):**

- Cart on desktop **and** mobile: **13/20** (was 9): the 9 of §9 plus ecoalf, beardbrand, helmboots, esteden
- Cart on desktop only: 3 (brooklinen, thesill, snocks)
- No result: nuori (time-out), tiege and tiptoe (blocked at the product page), gymshark (cart not Shopify's)
- `good` (cart + checkout on both devices): 1/20 (beardbrand)
- Every failure has a reason.

**Still open:** nuori is slow **before** checkout (it was also the slowest store in the 50-store test, 249 s), a
part the 60 s checkout cap does not reach. The capture keeps no per-step times on staging, so the slow step is not
known; record per-step timing first, then fix.

**Still needed for "Done when":** one run with Browserbase (about 20–40 sessions, 1–2 browser hours,
0.6–1.3 GB of proxy traffic). Check the Browserbase plan first: proxy use was already 4.78 GB this period.
