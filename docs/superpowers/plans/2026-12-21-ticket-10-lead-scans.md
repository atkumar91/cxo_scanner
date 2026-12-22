# Ticket 10: Leads Show Their Scans, Real Best Seller — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every free scan from cxo.studio/start shows on its lead in /scan/admin/leads, and a homepage URL is scanned on a real best-selling product, not an add-on.

**Architecture:** (1) When a background job has both results and an email, write its `lead_scans` row, in the one place where both meet (`sendResultsOnce`). The row is built by a new pure helper so it can be unit-tested. (2) The best-seller lookup gets a pure picker that skips add-ons by name and by price, fed with the price the route already fetches from Shopify's `<product>.js`.

**Tech Stack:** Next.js (App Router), TypeScript, Supabase, `node --test` with `.ts` imports (pure modules only).

**Spec:** this document. ClickUp: "10 | Product page submission".

**Branch:** `fix/start-leads-scans-and-best-seller` (from `staging`). Louis merges.

---

## 1. Problems

**P1. Every /start lead shows "No scan" (since 24 Nov, production too).**
- cxo.studio/start starts the scan at the URL step (`POST /scan/api/scan/start` → `runInBackground`), before the visitor gives an email.
- `/api/scan` writes the dashboard row only when its request carries an email (`app/api/scan/route.ts:1261`, `if (email) await saveLeadScan(...)`). Background jobs never send one (`lib/scanJobs/background.ts:106`, `:156`).
- When the email arrives (`attachEmail`, `background.ts:197`), it's stored on the job, the results email goes out, but no `lead_scans` row is written.
- The leads page reads only `lead_scans` (`lib/leads/store.ts:110`), so the scan is invisible: "No scan".

**P2. The "best seller" can be an add-on.**
- `app/api/resolve-product/route.ts:77-79` takes the first buyable product on `/collections/all?sort_by=best-selling`.
- sugarshape.de: #1 is `/products/massband` (a tape measure sold with bras). The scan ran on it (staging job `e59e66ea-…`, 21 Dec, done in 63 s).

**P3 (not in this plan).** The lululemon lead entered a checkout URL. Whether its scan failed is unknown until its job record is read (needs approval). Handled in a follow-up if the record shows a failure.

## 2. Solutions

**S1.** In `sendResultsOnce`, before the low-coverage early return, call `saveLeadScan` with a row built from the job. `sendResultsOnce` runs once per job (guarded by `markEmailed`) in both orders: scan done first (from `attachEmail`) or email first (from `runInBackground`). So exactly one row per job.

**S2.** Pick the first candidate that is not an add-on:
- name rule: handle matches `ADDON` (tape measure, size guide, gift wrap, bag/pouch add-ons, etc.);
- price rule: when at least 3 candidates have a price, skip those under 25% of the median price.
- If every candidate is skipped, keep today's behaviour (first buyable).

## Global Constraints

- Test runner: `npm test` (`node --test tests/*.test.mjs`); new tests import pure `.ts` files only (no `@/` imports in them).
- `npx tsc --noEmit` passes before each commit.
- `saveLeadScan` must never fail a scan or block the results email (it already catches its own errors).
- No writes to Supabase outside a scan run without approval (backfill is a separate, approved step).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Email given before the scan finishes → row written when the scan completes (from `runInBackground`), not missing.
2. Low-coverage scan (no results email) → row still written.
3. Job with results but no email (visitor left at the URL step) → no row, no error.
4. Store where every best-seller candidate looks like an add-on, or no prices known → falls back to the first buyable, never "no product".
5. Real products whose handle contains an add-on word as part of a word (`bagel-mix`, `tapered-jeans`) → not skipped.

---

## File Structure

| File | Change | Responsibility |
|---|---|---|
| `lib/leads/fromJob.ts` | Create | Pure: job → `saveLeadScan` input, or `null` |
| `lib/scanJobs/background.ts` | Modify `sendResultsOnce` (≈ line 185) | Call `saveLeadScan` once per job |
| `tests/leadFromJob.test.mjs` | Create | Tests for `leadScanFromJob` |
| `lib/scanV2/productLinks.ts` | Add `ADDON`, `pickMain` | Pure add-on filter |
| `app/api/resolve-product/route.ts` | `buyable` → `productInfo`; use `pickMain` in all 3 paths | Price + availability per candidate |
| `tests/productLinks.test.mjs` | Add cases | Tests for `pickMain` |

---

### Task 1: Write the lead scan row when results and email meet (S1)

**Files:**
- Create: `lib/leads/fromJob.ts`
- Modify: `lib/scanJobs/background.ts:185-194`
- Test: `tests/leadFromJob.test.mjs`

**Interfaces:**
- Produces: `leadScanFromJob(job: { scan_id: string; email?: string | null; status: string; url: string; snapshot?: { results?: unknown[]; scanUrl?: string } | null }): { scanId: string; email: string; url: string; results: Row[]; checkpoints: Map<string, unknown> } | null`
  - `Row` = `{ ruleId: string; status: string; checkpoint?: unknown } & Record<string, unknown>`
  - `null` when: status ≠ `done`, no snapshot, empty results, or email not a valid address.
  - `url` = `snapshot.scanUrl || job.url`. `checkpoints` = map of `ruleId → row.checkpoint` for rows that carry one.
- Consumes: `saveLeadScan` (`lib/leads/store.ts:68`), unchanged.

- [ ] **Step 1: Write the failing tests** in `tests/leadFromJob.test.mjs`

```js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leadScanFromJob } from '../lib/leads/fromJob.ts'

const job = (over = {}) => ({ scan_id: 'bg_1', email: 'jane@shop.com', status: 'done', url: 'https://shop.com',
  snapshot: { scanUrl: 'https://shop.com/products/a', results: [{ ruleId: 'r1', status: 'pass', checkpoint: { priority: 'High' } }, { ruleId: 'r2', status: 'fail' }] }, ...over })

test('done job with email → row for the scanned product page', () => {
  const r = leadScanFromJob(job())
  assert.equal(r.scanId, 'bg_1'); assert.equal(r.email, 'jane@shop.com'); assert.equal(r.url, 'https://shop.com/products/a')
  assert.equal(r.results.length, 2); assert.deepEqual(r.checkpoints.get('r1'), { priority: 'High' }); assert.equal(r.checkpoints.has('r2'), false)
})
test('no email, not done, no results → null', () => {
  assert.equal(leadScanFromJob(job({ email: '' })), null)
  assert.equal(leadScanFromJob(job({ email: 'not-an-email' })), null)
  assert.equal(leadScanFromJob(job({ status: 'judging' })), null)
  assert.equal(leadScanFromJob(job({ snapshot: { results: [] } })), null)
  assert.equal(leadScanFromJob(job({ snapshot: null })), null)
})
test('no scanUrl on the snapshot → the job url', () => {
  assert.equal(leadScanFromJob(job({ snapshot: { results: [{ ruleId: 'r1', status: 'pass' }] } })).url, 'https://shop.com')
})
```

- [ ] **Step 2: Run and see it fail**: `node --test tests/leadFromJob.test.mjs` → FAIL (module not found).
- [ ] **Step 3: Implement `leadScanFromJob` in `lib/leads/fromJob.ts`** (no imports; same email regex as `background.ts:131`).
- [ ] **Step 4: Run and see it pass**: `node --test tests/leadFromJob.test.mjs` → 3 pass.
- [ ] **Step 5: Wire it in `sendResultsOnce`** (`background.ts:185`): right after the `markEmailed` guard and **before** the `lowCoverage` return, add
  `const lead = leadScanFromJob(job); if (lead) await saveLeadScan(lead as never)`
  (imports: `leadScanFromJob` from `@/lib/leads/fromJob`, `saveLeadScan` from `@/lib/leads/store`). Placing it after `markEmailed` keeps it once per job.
- [ ] **Step 6: Check**: `npx tsc --noEmit` clean; `npm test` all pass.
- [ ] **Step 7: Commit**: `git add lib/leads/fromJob.ts lib/scanJobs/background.ts tests/leadFromJob.test.mjs && git commit -m "Ticket 10: show /start scans on their lead"`

### Task 2: Skip add-ons when picking the best seller (S2)

**Files:**
- Modify: `lib/scanV2/productLinks.ts` (add exports)
- Modify: `app/api/resolve-product/route.ts:27-46, 76-91`
- Test: `tests/productLinks.test.mjs` (append)

**Interfaces:**
- Produces (in `productLinks.ts`, no imports):
  - `ADDON: RegExp` matched against the last path segment as whole hyphen-separated words: `massband|masband|measuring-tape|tape-measure|maßband|size-guide|gift-wrap|geschenkverpackung|wash-bag|waschbeutel|laundry-bag|pouch|stofftasche|tote-bag|sticker|swatch|stoffprobe|extra-strap|spare`
  - `pickMain(cands: { url: string; price: number | null }[]): string | null` → first candidate not matching `ADDON` and not priced under 25% of the median (median only when ≥ 3 prices known); if all skipped, `cands[0]?.url ?? null`.
- Consumes in the route: `productInfo(u: string): Promise<{ ok: boolean; price: number | null }>` replaces `buyable` (same `.js` fetch; `price` = `p.price / 100` when a number, else `null`; `ok` = today's `buyable` result). `firstBuyable(urls)` becomes: fetch `productInfo` for each url (in order, max 6), keep `ok`, return `pickMain(kept)`.

- [ ] **Step 1: Write the failing tests** (append to `tests/productLinks.test.mjs`, import `pickMain`)

```js
const c = (h, price = null) => ({ url: `https://www.sugarshape.de/products/${h}`, price })
test('sugarshape: the tape measure is skipped, the first bra wins', () => {
  assert.equal(pickMain([c('massband', 5), c('bh-pure-conscious-black', 59.95), c('bustier-freeda-black', 49.95)]), c('bh-pure-conscious-black').url)
})
test('much cheaper than the rest is skipped, even with a neutral name', () => {
  assert.equal(pickMain([c('mini', 3), c('a', 40), c('b', 45), c('c', 50)]), c('a').url)
})
test('fewer than 3 prices: name rule only', () => {
  assert.equal(pickMain([c('mini', 3), c('a', 40)]), c('mini').url)
})
test('words inside other words are not add-ons', () => {
  assert.equal(pickMain([c('tapered-jeans'), c('bagel-mix')]), c('tapered-jeans').url)
})
test('all add-ons → first candidate; none → null', () => {
  assert.equal(pickMain([c('massband'), c('size-guide')]), c('massband').url)
  assert.equal(pickMain([]), null)
})
```

- [ ] **Step 2: Run and see it fail**: `node --test tests/productLinks.test.mjs` → new tests FAIL (`pickMain` not exported).
- [ ] **Step 3: Implement `ADDON` and `pickMain`** in `lib/scanV2/productLinks.ts`.
- [ ] **Step 4: Run and see it pass**: `node --test tests/productLinks.test.mjs` → all pass, old tests unchanged.
- [ ] **Step 5: Use it in the route**: `buyable` → `productInfo`, `firstBuyable` → collect then `pickMain` (as in Interfaces), for the best-selling, page and catalog paths. Update the doc comment (step 1 now says "first product that is not an add-on").
- [ ] **Step 6: Check**: `npx tsc --noEmit` clean; `npm test` all pass.
- [ ] **Step 7: Commit**: `git commit -m "Ticket 10: best seller skips add-ons like a tape measure"`

### Task 3 (only after approval): backfill past leads

Not run unless you and Louis approve: writes to Supabase (production data).
- `scripts/backfill-lead-scans.mjs`: for `scan_jobs` with `scan_id like 'bg_%'`, `status = 'done'`, a valid email, created since 2026-11-24, and no `lead_scans` row with the same `scan_id`: insert one row, built with the same `leadScanFromJob` logic.
- Dry run first (prints the count and the store list, writes nothing), then the real run.

---

## Testing strategy

| # | What | How | OpenRouter |
|---|---|---|---|
| T1 | Unit tests (Tasks 1, 2) | `npm test`, `npx tsc --noEmit` | $0 |
| T2 | Best-seller pick on real stores | Branch preview, `/scan/api/resolve-product?url=…` in Chrome for sugarshape.de, swappie.com, and 4 stores from `docs/reliability/50_tested_stores.xlsx` | $0 |
| T3 | Lead row, email **after** scan finishes | Branch preview, /start-style job for sugarshape.de in Chrome, wait for done, then give a `+test` email → lead in /scan/admin/leads shows a score | 1 scan |
| T4 | Lead row, email **before** scan finishes | Same, giving the email right after the URL step | 1 scan |
| T5 | No email given | T2's lookup only, or a job left without email → no lead row, no error in logs | $0 |

Results page (AI pinning) is not opened in the tests, unless you ask.

## Execution

Native: I implement Tasks 1–2 in this session, then one fresh reviewer agent checks the whole branch.
