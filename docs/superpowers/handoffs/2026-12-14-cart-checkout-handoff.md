# Handoff: cart and checkout screenshots on every store

Date: 2026-12-14 · Branch: `feat/cart-checkout-updates` (cut from `staging` at `2197b88`, pushed, no PR yet) ·
ClickUp: [4 | Cart and checkout screenshots on every store](https://app.clickup.com/t/123yxub0t72), child of
[SCANNER | Start here](https://app.clickup.com/t/123yxub0t6y) (read its sections 5 and 9 first).

Read this, then the plan. Everything below is also in git except the local progress ledger (§9).


**Visual overview:** `docs/superpowers/diagrams/2026-12-14-cart-checkout.html` (open it in a browser: the whole flow and one diagram per task, drawn with Mermaid).

> **Update 2026-12-18 (staging `f1f3b85`).** Safety: the order guard no longer switches off silently (checkout
> is skipped with reason `guard_off` instead; safety spec §7). Audit: a free mode without Browserbase
> (`cart.py --no-browserbase`) and its first run, 9/20 stores with a cart on both devices, 6 stores past
> Vercel's 300 s limit with no result (audit spec §5 and §9). Same day (`8a0230c`): own-browser checkout and the
> phone visit capped, 5 of the 6 now answer; **13/20 stores with a cart on both devices**, 1/20 fully good
> (audit spec §9.1). Next: nuori (slow before checkout; needs per-step timing); one Browserbase run for the
> checkout part once the Browserbase plan is checked.

## 1. Status in one paragraph

Tasks 1–8 of the plan are built, tested offline, reviewed by a fresh reviewer, and the review's Important
findings are fixed. **Nothing has run against a real store.** The ticket's "Done when" (≥18 of 20 stores give
cart + checkout screenshots on desktop and mobile, every failure has a reason) needs Task 9, the audit, which
is blocked on Vercel preview environment variables (§6). The owner deferred all scans to control OpenRouter
cost; the audit now uses a capture-only route that costs no OpenRouter tokens.

## 2. Where things are

| What | Path |
|---|---|
| Specs (the authority) | `docs/superpowers/specs/2026-12-14-cart-checkout-{audit,reasons,safety,blockers}-design.md` |
| Plan (tasks 1–9, 5b added) | `docs/superpowers/plans/2026-12-14-cart-checkout.md` |
| This handoff | `docs/superpowers/handoffs/2026-12-14-cart-checkout-handoff.md` |
| Reason codes, customer sentences, notes | `lib/scanV2/captureGaps.ts` (pure, no imports) |
| Safety rules, age gate, min quantity, guard URLs | `lib/scanV2/checkoutSafety.ts` (pure) |
| Time limits for Browserbase | `lib/scanV2/deadline.ts` (pure) |
| Capture changes | `lib/scanV2/capture.ts` (search `guardOrders`, `blockOrder`, `hideCookieBanners`, `confirmAge`, `fillPersonalisation`, `cartTest`, `firstVariant`, `remoteCheckout`, `remoteDone`) |
| Reasons in judging + `diag` | `lib/scanV2/index.ts` (`gapSentence`, `...captureSummary(ev)`) |
| Reasons in the report alert | `lib/fullReport/run.ts` (`captureGaps` on `ReportPageSnapshot`, `reportProblems`) |
| Reasons in the lab | `lib/lab/store.ts` (`checkoutGap`), `app/lab/[id]/page.tsx` |
| Capture-only audit route | `app/api/lab/capture/route.ts` (`POST /scan/api/lab/capture?key=LAB_KEY`), memory in `vercel.json` |
| Audit runner + store list | `scripts/eval/cart.py`, `scripts/eval/cart-stores.json` (draft) |
| Tests (first in the repo) | `tests/captureGaps.test.mjs`, `tests/checkoutSafety.test.mjs`, `tests/deadline.test.mjs` |
| Docs updated | `docs/how-it-works.md` (report section), `docs/checkpoints-and-testing.md` (audit how-to), `knowledge/CHANGELOG.md` (14 Dec entry) |

Commits on the branch (oldest last):

```
docs/changelog/handoff commit (this one)
1b60b89 Review fixes: guard pauses only order/payment URLs on Browserbase pages, match the submit operation itself, common age-gate buttons
5de802f Docs: how to run the cart and checkout audit
8fe7641 Browserbase checkout: 20 s caps with one retry, keep desktop when mobile runs out of time
0cf198b Add to cart: another product when sold out, the store's minimum quantity, Test in required personalisation
92ceecb Cart and checkout: cookie banners hidden in checkout, age gates confirmed before add to cart
a7055fe Cart and checkout audit: capture-only lab route, no AI judging per audit run
e0b0fd6 Cart and checkout audit: runner and draft list of 20 stores
10f9f34 Checkout safety: allowlist typed fields, abort order and payment requests
8668420 Checkout safety: allowed fields, aborted order and payment requests, age and quantity patterns
df6f066 Cart and checkout reasons: in diag, report alert and lab; customers get a plain sentence
0ead363 Cart and checkout: one reason per missing picture (captureGaps)
d824186 Specs and plan: cart and checkout screenshots on every store (ClickUp subtask 4)
```

## 3. Local setup (as done on this machine)

- Node 24.13, npm 11. `npm ci` (Puppeteer downloads its own Chrome to `~/.cache/puppeteer`; no
  `CHROME_EXECUTABLE_PATH` needed).
- `npm run dev` → http://localhost:3000/scan/run (everything is under `basePath: /scan`).
- `.env.local` (git-ignored) holds, by name: `SCAN_SELF_URL=http://localhost:3000/scan`, `SUPABASE_URL`,
  `SUPABASE_SERVICE_ROLE_KEY`, `API_KEY` (Airtable), `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENAI_API_KEY`,
  `LAB_KEY`. Values came from a Vercel *preview* env export and had to be cleaned (see §6).
  **Not set locally:** `PAGESPEED_API_KEY` (no real value exists; `npm run env:check` flags it as required),
  Browserbase keys (redacted in the export), Resend (good: no emails leave the laptop), Stripe.
- Without Browserbase, local captures take checkout in our own browser, which Shopify usually refuses: locally
  expect checkout reason `not_run` or `blocked`.
- **Local uses the live Supabase.** Test scans write real rows. Use `@cxo.studio` or `+test` emails.
- Checks: `npm test` (node --test with type stripping, 30 tests), `npx tsc --noEmit`.
  `npm run lint` is not configured (it opens ESLint's interactive setup): don't rely on it.

## 4. What was built (by plan task)

1. **Reasons** (`captureGaps.ts`): `captureGaps(ev)` → one `{ area, device, code, note }` per missing cart or
   checkout picture. Codes: `password, blocked, not_shopify, sold_out, option_needed, add_refused,
   no_add_button, cart_not_opened, remote_down, timeout, no_form, not_run, other`. First matching rule wins
   (password before no_form, blocked before add_refused). `gapSentence(code, area)` is the customer text.
   `captureSummary(ev)` is what `diag` and the audit route return. `addNote()` writes the add-to-cart notes;
   successes always start with `one item` (capture.ts and measured.ts key on it).
2. **Wiring:** customers' "couldn't check" text uses `gapSentence` (no raw notes any more); `diag` spreads
   `captureSummary`; report product pages store `captureGaps`; the team alert lists each gap; lab header shows
   `checkout: <code>`.
3. **Safety** (`checkoutSafety.ts`): `CHECKOUT_FIELDS` (5 address fields), `isSafeCheckoutField`,
   `isSafeProductField`, `isOrderOrPaymentRequest` (POST only; the submit operation by name or definition,
   card-vault hosts, classic payment step / processing), `GUARD_URL_PATTERNS` + `matchesGuardPattern`,
   `AGE_QUESTION`, `AGE_YES`, `pickAgeYes`, `minQuantity`.
4. **Safety wiring:** `prepare()`'s existing interception aborts order/payment requests first
   (`blockOrder`); pages that never ran `prepare()` (Browserbase, `SCANV2_NOBLOCK`) get `guardOrders`: a CDP
   `Fetch.enable` limited to `GUARD_URL_PATTERNS`, so only those requests pause. `GUARDED` WeakSet = one
   guard per page. `revealShipping` types only into allowlisted fields.
5. **Audit runner** `cart.py` (+ `--selftest`, `--compare`, `--only`, `--key`/`LAB_KEY`) and a 20-store draft
   list. 5b: **capture-only route** (owner decision), behind `labAllowed` like every lab route.
6. **Pop-ups:** `hideCookieBanners` split out of `cleanPage` and used in checkout (hide only, never click);
   `confirmAge` clicks an age gate's yes via `pickAgeYes` (inside `clearOverlays`).
7. **Add to cart:** sold out → first available product from `/products.json?limit=10` (also in
   `firstVariant` for Browserbase); 422 with a minimum quantity → one retry at it; Shopify's refusal
   description kept in the note; `fillPersonalisation` types `Test` into empty required text fields of the
   product's add-to-cart form.
8. **Browserbase:** session create + connect each capped at 20 s, one retry on 5xx/no session; a late connection
   is closed when it lands; the 100 s race keeps desktop tiles via `remoteDone` (`settleBy`).
9. Docs only (how-to). The audit itself is not done.

## 5. Owner decisions (2026-12-14)

| Topic | Decision |
|---|---|
| Sold-out product | Another product may fill the cart (cart + checkout steps only) |
| Age gates | Click "yes"; never type a date of birth |
| Required personalisation | Type `Test` |
| `buy now` in the add-to-cart regex | Keep |
| Audit runs | Capture-only route, no AI judging |
| Scans in general | **Ask before anything that spends OpenRouter tokens** (batches, audits on `/api/scan`, re-judges). Past test scans cost up to ~$0.09 each |
| Browser use by Claude | Use the **cmux browser**, never Google Chrome / Claude-in-Chrome |

## 6. Blockers and missing items

**Vercel preview env (Louis, Vercel dashboard → Settings → Environment Variables → Preview):**
- `SUPABASE_URL`: the value contains pasted comment text and ends in `/rest/v1/`. Should be the bare
  `https://<project>.supabase.co`.
- `PAGESPEED_API_KEY`: only spaces + a comment, no key.
- `API_URL`: the Airtable *web page* link (`airtable.com/app…/tbl…/viw…`), so checkpoints silently fall back to
  an old snapshot. Delete it (code default works) or set the API URL.
- Browserbase keys: confirm they are set for Preview (they were redacted in the export).
- Check Production for the same problems.
- Preview deployments may be behind Vercel deployment protection; the runner then needs a bypass
  (Vercel's protection-bypass header or the share link) or run against `audit.cxo.studio` after merge.

**Missing for the ticket:**
- Task 9: baseline audit, then compare after each blocker fix (the plan wanted measure-then-fix; fixes were
  built unmeasured on the owner's call), final ≥18/20 twice, update `docs/test-stores.csv`.
- The real 20-store list from Louis (current list is a draft: `bombas` is a homepage URL because it rate-limits
  us; `bellroy`/`skims` URLs fixed by hand).
- Live verification of Tasks 2 and 4 (one test scan) was never run.
- No PR opened. Louis merges to `main` (ClickUp parent §9); `npx tsc --noEmit` must pass and real stores tested.

## 7. First live audit: what to check (reviewer's declined-to-judge list)

```
LAB_KEY=... python3 scripts/eval/cart.py --base https://<preview-url> --workers 2
```

1. Checkout seconds and `timeout` count: the guard's CDP pause must not slow Browserbase checkouts.
2. Shipping rates still appear (the guard must not abort the rates request). `cart.py` does not print
   `checkoutShippingNote` yet (deferred minor): add it to `FIELDS` before this run.
3. Browserbase captcha solving still works with Fetch interception on the page.
4. No `[capture] BLOCKED order/payment request` in the logs (nothing should try to order).
5. Reason counts → the order of any further blocker work.

## 8. Open questions (from the specs, still open)

| # | Question | Current default |
|---|---|---|
| O1 | Louis's 20 stores | Draft list |
| O2 | Browserbase keys for audits | Run on a deployment, not a laptop |
| O4 | New `diag` fields are returned to customer scans too | Left as is |
| O5 | Customer sentence copy, French versions | English only |
| O6 | Refuse the paid report for password stores (`eligible.ts`) | Not built |
| O7 | Guard fires → team alert or log | Log only |
| O8 | Lab locally | `LAB_KEY` now in `.env.local` |

## 9. Rulings made during the build (why the code differs from the plan)

The full ledger is `.superpowers/sdd/2026-12-14-cart-checkout/progress.md`, **local and git-ignored**: resume
from it on this machine; on another machine, from this list.

- Worked on the feature branch, no worktree; `.superpowers/` ignored via `.git/info/exclude`.
- Pure helpers can't run inside `page.evaluate`: the page returns data, Node applies the helper.
- Lint unconfigured → `tsc` only. Cart versions of customer sentences reworded naturally.
- Wiring in index.ts/run.ts/lab has no unit test (needs AI/Supabase); logic is tested in the pure modules.
- Old reports without `captureGaps` keep the "No checkout screenshot was saved." alert line.
- `AGE_QUESTION` also matches majeur/volljährig/meerderjarig; `AGE_YES` refuses email/newsletter/sign/subscribe
  buttons and accepts "I'm 18+"-style buttons (reviewer fix).
- Any POST to card-vault hosts is aborted (not only `/sessions`).
- `GUARDED` WeakSet instead of a `guard` flag on `checkoutStep`.
- Refused or missing `address1` share the note "address field not found or not allowed".
- `cart.py --selftest` written with the code, not test-first.
- Audit route under `/api/lab` behind `LAB_KEY`, not a test-email gate (a free Browserbase capture must not be
  open to anyone).
- Checkout gets only `hideCookieBanners`, not full `cleanPage` (that clicks buttons and hides fixed panels).
- Plan's "clear overlays at cartView/cartPage" already existed; not rebuilt.
- Min-quantity success note keeps the `one item added` prefix.
- Sold-out fallback replaces the old "add `variants[0]` anyway".
- A crash inside `remoteCheckout` now reads "took too long" (was "remote checkout failed").
- Late Browserbase connections are closed when they land (not in the plan).
- Every "audit --compare" step was deferred (no scans for now).

## 10. Final review (fresh reviewer, whole branch)

Critical 0. Fixed: Browserbase pages were fully intercepted (now only `GUARD_URL_PATTERNS` pause); the order
check matched any mention of `submitForCompletion` in a body (now the operation itself); `AGE_YES` missed common
buttons (re-graded from Minor). Each fix has a test watched failing first.

**Deferred minors (not fixed):**
- `fillPersonalisation` ignores placeholder / id / aria-label saying "email".
- `/products.json` blocked or 404 is reported as "all products sold out"; the fallback may pick a gift card or a
  subscription-only product.
- The "another product" wording is lost when that product then needs the minimum-quantity retry.
- `confirmAge` also runs on homepage/category scans and may click a navigating `<a>` "yes".
- A mobile checkout that timed out is coded `other`, not `timeout`.
- `cleanPage`'s doc comment now sits above `hideCookieBanners` (capture.ts).
- `cart.py` `FIELDS` lacks `checkoutShippingNote`.

## 11. Repo facts worth knowing

- Checkpoint rules live in Airtable (base `app1HP8C17pAMjacf`), never in code (`LAB.md`). 297 checkpoints load,
  125 for product pages.
- `lib/scanV2/capture.ts` is ~3,500 lines; cart/checkout lives in `cartTest`, `clickAddToCart`, `cartView`,
  `cartPage`, `checkoutStep`, `revealShipping`, `remoteCheckout` and the tail of `captureOnce`.
- `diag` is returned on every `/api/scan` response, customers included (`app/api/scan/route.ts` ~1291).
- Test emails (`@cxo.studio`, `+test`) run Live + Draft checkpoints and turn on the extended capture.
- The `staging` branch is the team's integration branch merged into `main` by PR; `main` deploys to production.
- A local-staging spec/plan (`docs/superpowers/{specs,plans}/2026-12-09-local-staging*`) exists, unbuilt.
- Security note: during setup, short key prefixes and part of an Airtable token ID were printed in a chat
  transcript; rotating that Airtable token is advised.
