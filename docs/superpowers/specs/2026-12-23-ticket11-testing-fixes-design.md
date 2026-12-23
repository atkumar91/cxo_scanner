# Ticket 11: fixes from Louis's production tests of 22 Dec

Ticket: "11 | Testing" (ClickUp, subtask of "SCANNER | Start here"). Louis ran 8 stores on production after the
22 Dec push and listed what went wrong.
Date: 2026-12-23. Branch: `staging` (Louis merges to `main`).

## 1. Why

| Test | Store | What Louis saw on production |
| --- | --- | --- |
| 1 | theoodie.com | Homepage URL submitted: the scan did not run. Also asks if the announcement-bar fail is right |
| 2 | hang-eleven.com | Slow page load; on mobile a menu covered the add-to-cart button, which failed checkpoint 1 |
| 3 | cabaia.com/en-nl | OK |
| 4 | truff.com | OK |
| 5 | cuyana.com | OK |
| 6 | loopearplugs.com | Desktop picture on the results page cannot be scrolled; mobile picture is the desktop page in a phone |
| 7 | scuffers.com | Scan never finished, twice |
| 8 | coldcultureworldwide.com | Results slow to appear; desktop picture shows the first screen only, no scroll |

Goal: every store above gives a finished scan, and the results page shows the whole product page on desktop and
on mobile (or no picture, never a wrong one).

## 2. Status (23 Dec)

Numbering follows the update sent to Louis.

| # | Point | Status | Commit | Tested |
| --- | --- | --- | --- | --- |
| 1 | The Oodie homepage scan | ✅ Done | `968137d` resolver skips template placeholders | Local resolver: homepage → product page in 2.3 s |
| 2 | The Oodie announcement bar | ✅ Done, no code fix: the theme hides the bar on mobile product pages. Open: Louis to decide on the Airtable text ("Hidden on mobile product pages") | — | Checked on the production result |
| 3 | Hang Eleven mobile menu bug | ✅ Done | `d0ecc2e` closed mobile menus stay closed | Local capture (menu closed, ADD TO BAG visible) and staging scan `355cb927-f877-4cea-a1d8-e40107e955c5` |
| 4 | Scuffers scan not finishing | ✅ Done | `afbf3cb` crash recovery, `7d6a471` bot-check retry | Staging scan, live in Chrome (section 7) |
| 5 | Cold Culture desktop picture | ✅ Done | `7d6a471` bot-check retry in `/api/locate` | Staging scan, live in Chrome (section 7) |
| 6 | Hang Eleven slow loading | 🟡 Fix written, not on staging yet (section 3.3) | uncommitted | Local capture: cart step 6.1 → 3.6 s |
| 7 | Cold Culture slow results | 🟡 Fix written, not on staging yet (section 3.3) | uncommitted | Local capture: cart step 13.5 → 10.2 s |
| 8 | Loop Earplugs desktop and mobile pictures | ⏸ On hold | first fix `5ff6dfe` reverted in `0baaad3` | — |

Nothing is on production yet: `main` has none of the Ticket 11 commits.

## 3. Changes

### 3.1 Bot check on stores that catch a disguised headless browser (points 4, 5) — done, `7d6a471`

Found on 23 Dec (local runs, $0): Cold Culture, Scuffers and Hang Eleven show "Quick security check / Verify you
are human" to our browser. In `/api/locate` (the full-page picture on the results page) it gave a 900 px picture
of the check with 2 elements, so the results page fell back to the first-screen preview. In the scan's capture
the page check stopped with "blocked".

What triggers the check, tested one setting at a time on the same Cold Culture product page:

| Browser setup | Result |
| --- | --- |
| Browser's own user agent, no override | Real page, 6223 px |
| Extra launch flags, or `Accept-Language` header | Real page |
| `setUserAgent` Chrome 120 Windows (what `/api/locate` uses) | Bot check |
| `setUserAgent` Chrome 126 Mac (what the scan uses) | Bot check |
| `setUserAgent` with the browser's real version (Chrome 146), with or without matching `userAgentMetadata` | Bot check |
| Phone: iPhone user agent | Real page |

Waiting does not clear the check (still there after ~28 s).

Change, only when the check shows (stores that open today keep their user agent):
- `lib/scanV2/capture.ts`: desktop page walled → `setUserAgent(browser.userAgent())`, load once more
  (`stageMs['open.botRetry']`, counted in `desktopOpen`). Then the usual page check.
- `app/api/locate/route.ts`: same retry; still walled → `502 { reason: 'bot-wall' }`. Findings are never pinned on
  a bot check.
- `walled()` in `lib/scanV2/capture.ts` is exported so both use the same test.

Cost of the retry: 8.5-10 s on a walled store (one more page load).

### 3.2 Loop Earplugs pictures (point 8) — on hold

The reverted commit had two parts: locate retries in a fresh tab when the store reloads mid-work ("Attempted to
use detached Frame"), and the results page drops a mobile preview equal to the desktop picture. On hold.

### 3.3 Slow results (points 6, 7) — fix written, not on staging yet

Production step timings (`scan_jobs.answers`, read by the user in Supabase, 23 Dec):

| Step | Hang Eleven, 22 Dec | Cold Culture, 22 Dec |
| --- | --- | --- |
| Whole scan | 89.6 s | 64.6 s |
| Capture | 56.7 s | 43.8 s |
| AI judge | 23.1 s | 19.3 s |
| First page load (`open.first`) | 10.7 s | 8.8 s |
| Country switch (`open.switch`) | 10.5 s | — |
| Add to cart (`desktopCart`) | 10.9 s | 15.8 s |
| Phone visit (`mobileAndRest`) | 12.4 s | 4.4 s |

Both scans were inside the expected 1-2 minutes. Louis's wait also included the results page's full-page pictures,
which on Cold Culture hit the bot check (fixed in 3.1). Staging test scans take 4 min or more (236 s and 264 s):
they judge Live and Draft checkpoints and run the Browserbase checkout, which customer scans do not.

Changes in `lib/scanV2/capture.ts` (waiting time only, no step removed):
- `cartTest`: no fixed 2.5 s pause after the reload; the cart-count search after it still waits up to 6 s.
- `switchToHome`: network-quiet wait after the country switch capped at 3 s (was 7 s). The page already loaded and
  settled once; the scroll that follows waits for late content.

Local capture, before → after: cart step 6.1 → 3.6 s on Hang Eleven (cart count still found), 13.5 → 10.2 s on
Cold Culture. The country switch does not happen from a local run: to measure on staging.

## 4. Tests

| Test | Status |
| --- | --- |
| `npx tsc --noEmit` | ✅ Clean |
| Existing tests (`tests/*.test.mjs`) | ⏳ Not run yet |
| Local `/api/locate?debug=1`, dummy OpenRouter key ($0), Cold Culture | ✅ Desktop 5200 px / 140 elements (was 900 px / 2); mobile 2860 px |
| Local lab capture (`?browserbase=0`, no AI): Scuffers, Hang Eleven, Cold Culture | ✅ All finish in 36-39 s (were "blocked") |
| Local `/api/locate` on The Oodie, Cuyana (no regression) | ⏳ Not run yet |

## 5. Re-test on staging

Done 23 Dec for points 4 and 5: visible scans on the staging scan page, one at a time, test email
`info+t11@cxo.studio` (approved: OpenRouter + 1 Browserbase checkout session per scan).

## 6. Questions for Louis

1. Announcement bar (point 2): change the result text to "Hidden on mobile product pages" in Airtable?
2. Why was `5ff6dfe` reverted? (point 8, on hold)

## 7. Results

Staging, 23 Dec, commit `7d6a471`:

| Point | Store / page | Scan | Full-page pictures (results page) | Result |
| --- | --- | --- | --- | --- |
| 4 | scuffers.com (homepage, given as is to `/scan/run`) | Finished in ~1.5 min, score 59, 27/83 failed | Desktop 4554 px, 17 pins; mobile 5316 px, 15 pins | `d236a95a-b104-431d-b205-ae22604f48dc` |
| 5 | coldcultureworldwide.com/products/astro-hoodie (the resolver's pick) | Finished in ~3 min, score 62, 64/226 failed | Desktop 4402 px, 12 pins, scrolls to the footer; mobile 2878 px, 14 pins | `db8a52d8-08c2-4fa4-bf4a-0cddc55bbb30` |

Lab ids: `20f41c9b-8bcb-4282-b400-c304ba22516c` (Scuffers), `dc51b4a5-469f-4fa8-92ba-0af40103346d` (Cold Culture).
Exact OpenRouter cost: shown in the lab (needs the key); estimate ~$0.30 (83 checkpoints) and ~$0.60-0.90 (226).

Note: `/scan/run` with a homepage URL scans the homepage; the product-page pick runs in the `/start` form flow.
Louis's exact path (homepage in the form) is covered by his production retest after the merge.
