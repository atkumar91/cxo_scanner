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
| 6 | Hang Eleven slow loading | 🟡 Improved, partly confirmed (section 3.3) | `57bfbe6` | Staging: country switch 10.2 → 7.0 s; cart saving not measurable in a test scan |
| 7 | Cold Culture slow results | 🟡 Improved, partly confirmed (section 3.3) | `57bfbe6`, `7d6a471` | Picture step no longer hits the bot check; cart saving not measurable in a test scan |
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

### 3.2 Loop Earplugs pictures (point 8): specification and plan (24 Dec)

**What Louis saw (test 6, production):** (a) desktop picture on the results page cannot be scrolled; (b) the mobile
picture is the desktop page inside a phone frame.

**Cause (found 24 Dec):**
- (a) `/api/locate` (full-page picture) breaks a few seconds in on Vercel only: "Attempted to use detached Frame" or
  "Connection closed" (the browser dies 45-60 s into the page; never locally). It returns 500, so the results page
  falls back to the scan's first-screen preview, which is one screen and cannot scroll.
- (b) The live preview stores the desktop picture as a placeholder for the phone; when the phone shot fails the
  placeholder stays, so the phone frame shows the desktop page.

**Requirements / expected outcome:**
| # | Requirement | Pass when |
| --- | --- | --- |
| R1 | Desktop picture on the results page is the full page and scrolls | Loop: tall picture (about 5000 px), pins on it |
| R2 | Mobile picture is a phone picture, never the desktop page | Loop: mobile picture differs from desktop, phone width |
| R3 | If the full-page picture cannot be made, show "Preview unavailable", not a wrong picture | Mobile preview equal to desktop is dropped |
| R4 | A crash on one run does not lose the picture | One more run in a new browser, inside `maxDuration` |
| R5 | No change for stores that work today; scans keep their launch flags | Oodie, Cuyana, Cold Culture, Scuffers unchanged |
| R6 | No extra paid calls | Free check uses no OpenRouter; no Browserbase |

**Fix (smallest set, already in the branch, `78845af` + `3e22af1`):**
1. `/api/locate`: one retry in a new browser when the run broke under us before 55 s (`brokeUnderUs`), and a log line
   when the browser dies (R4).
2. `/api/locate` on Vercel only: `--disable-dev-shm-usage` (shared memory in /tmp) and no video autoplay, to stop the
   crash itself (R1, R4).
3. Results page: a mobile preview equal to the desktop picture is dropped (R2, R3).

**Steps:**
1. Free checks, local ($0, no OpenRouter, no Browserbase): `tsc`, `tests/*.test.mjs`, `/api/locate?debug=1` without
   findings on Loop desktop and mobile, then Oodie and Cuyana as no-regression (R5).
2. Free check on staging: only the `/api/locate` call, no findings, so OpenRouter is never called (needs the branch on
   staging; asks first).
3. Verify R1-R6 from the outputs (height, pin count, desktop vs mobile picture).
4. Paid check, only after 1-3 pass and after Louis-side approval of the cost: one Loop scan in Chrome on staging.

### 3.3 Slow results (points 6, 7) — improved, partly confirmed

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


Staging test scans, same pages before (`355cb927…`, `db8a52d8…`) and after `57bfbe6` (`9fb06f89…`, `04cf632b…`):

| Step | Hang Eleven before → after | Cold Culture before → after |
| --- | --- | --- |
| Country switch | 10.2 → 7.0 s | 0 → 0 |
| Cart step | 29.6 → 30.0 s | 42.2 → 43.6 s |
| Page open | 21.1 → 20.0 s | 10.3 → 10.5 s |
| AI judge (unchanged code) | 32.8 → 27.7 s | 48.1 → 24.2 s |
| Whole scan | 236 → 245 s | 264 → 243 s |

- Country switch: 3.2 s saved, confirmed.
- Cart: a test scan's cart step also opens the cart drawer, cart page and checkout (30-43 s), so the 2.5 s pause is
  lost in it. In customer scans the cart step was 10.9 s and 15.8 s (production): to measure there.
- Totals move mostly with the AI judge (5-24 s between runs on its own): not a measure of this change.
- No bot-check retry on staging (`open.botRetry` empty): from Vercel these stores do not show the check to the scan.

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
