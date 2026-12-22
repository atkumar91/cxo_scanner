# Checkpoints, statuses and test stores

## Where checkpoints live
Airtable base `app1HP8C17pAMjacf`, table **Conversion Checkpoints** (368 records on 26 Nov 2026).
Airtable is the single source of truth: question, pass / fail / not-relevant definitions, device, niches,
check method, page type and status. Mapping to code: `lib/conversionCheckpoints/getCheckpointRules.ts`.

## The three statuses (field "Scanner status")
| Status | Count | Who sees it |
|---|---|---|
| **Live** | 184 | Every scan: free scan and paid report |
| **Draft** | 69 | Test scans only (see below). Being trained: not shown to customers |
| **Off** | 115 | Nobody. Never leaves Airtable (not fetched at all) |

Archived records are ignored like Off.

## The filters, in order
1. **Fetched from Airtable** (`SCANNER_FORMULA` in `getCheckpointRules.ts`):
   `AND(NOT({Archived}), OR({Scanner status}='Live', {Scanner status}='Draft'))`
2. **Status** (`ruleIsScannable` in `filterByUrlPageType.ts`): Live always; Draft only when `includeDrafts`.
3. **`includeDrafts` = test scan** = the email matches `isTestEmail()` in `pageType.ts`:
   any `@cxo.studio` address, or any address with `+test` before the @ (e.g. `you+test@gmail.com`).
   Test scans also skip the "homepage → best seller" swap: they scan exactly the URL given.
   `/lab` re-judges with drafts on.
4. **Check method**: `Manual (audit only)` and `Customer upload` are never run by the scanner,
   whatever the status (`NOT_SCANNABLE_METHODS`). Scannable: `AI on screenshots`, `Measured`, `AI + measured`.
   A Draft `Measured` rule with no measurement yet comes back as "unknown".
5. **Page type** (field "Page Type", `getRequiredPageTypeIds`):
   - homepage URL → General + Home Page
   - product URL → General + Product + Cart (+ Checkout for test scans and the paid report)
   - collection URL → General + Category
   - anything else → General
6. **Niches / device / seen in**: applied by the judge from the Airtable fields
   ("Niches", "Not relevant for niches", "Device", "Seen in").

## Draft and Off by method (26 Nov 2026)
- Draft (69): AI on screenshots 30, Customer upload 16, Manual 11, Measured 9, AI + measured 3.
  By page: Product 20, Checkout 15, Thank you 13, General 8, Cart 5, Home 4, Category 2, Search 1.
- Off (115): no method set 74, AI on screenshots 19, Measured 10, Manual 8, AI + measured 4.
- Full list: `docs/checkpoints-draft-off.csv` (status, method, page, title, record id).

## Promoting a checkpoint
`/lab` (password `LAB_KEY`) → accuracy per checkpoint across test scans → Live / Draft / Audit buttons
write "Scanner status" (and "Check method" for audit) back to Airtable (`app/api/lab/promote`).
Rule of thumb used so far: promote to Live once it's right on the test stores, keep Draft otherwise.

Labelling: label blind from the Airtable rules, one checkpoint across stores in the queue (Measured first: 3 stores
and they go Live). Not sure? U, with one line why: it lands on `/lab/unsure` for Louis. A new labeller first labels 3
stores Louis labelled, with `?as=<name>`, and checks `/lab/calibration?as=<name>` (90%+ to label alone).

Store owners' "This looks wrong" flags (results page and report) land on `/lab/flags`. Deciding one
("AI was right" / "AI was wrong") saves a label on that scan, so it counts toward the 90% like any label;
the lab's accuracy list shows each checkpoint's flags in the last 30 days.

Under 90%? Teach it: on a mismatch, "Teach the AI" saves a cropped example with the correct answer and why
(max 3). "Measure" on the lab home re-judges the checkpoint with and without them and keeps them only when the
score goes up; the row then shows "examples 2/3 · on · 62% → 81%".

## Test stores
32 stores the full report was run on (Nov 2026): `docs/test-stores.csv`, with the last outcome and known issues.
Open a report: `https://cxo.studio/scan/report?id=<report id>`.
Batch runner used: `POST /scan/api/report/test` (test emails only).

## Environment
`.env.example` lists every variable with what it does. Values only in Vercel: `vercel env pull .env.local`.

## Cart and checkout audit
Does each store give us its cart (drawer or page) and the first checkout screen, on desktop and mobile?
`scripts/eval/cart.py` runs the paid report's capture on the stores in `scripts/eval/cart-stores.json` through
`POST /scan/api/lab/capture?key=LAB_KEY`: no AI judging, so no OpenRouter cost, one Browserbase session per store.

```
LAB_KEY=... python3 scripts/eval/cart.py --base https://<preview or audit.cxo.studio> [--only id1,id2]
LAB_KEY=... python3 scripts/eval/cart.py --base ... --compare scripts/eval/runs/cart-<stamp>.json
```

It prints one row per store (yes/- per picture, and the reason for each missing one: `password`, `blocked`,
`sold_out`, `timeout`…, see `lib/scanV2/captureGaps.ts`), the `good` count and the reasons by frequency.
Checkout needs the Browserbase keys, so run it against a deployment that has them, not a laptop.
Design: `docs/superpowers/specs/2026-12-14-cart-checkout-*.md`.
