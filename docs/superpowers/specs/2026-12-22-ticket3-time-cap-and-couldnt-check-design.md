# Ticket 3 follow-up: time cap, "couldn't check" for zoom and tab title, cart and search fixes

Ticket: "3 | Add the missing measurements (26 checkpoints)". Points #28, #9, #11, #1, #3, #4.
Date: 2026-12-22. Follows `2026-12-15-missing-measurements-design.md` (goals 3 and 4).
Cost: $0. No OpenRouter (capture only, no AI) and no Browserbase (`?browserbase=0`).

## 1. Why

The 17 Dec results sheet and the 21 Dec status report left these points open:

| # | Checkpoint | Problem on 16-17 Dec |
| --- | --- | --- |
| 28 | All new reads | About 64 s one after another on the desktop page; goal is under 30 s |
| 9 | Product image zoom | "Nothing detected" answered **fail** (4 / 10 / 5) |
| 11 | Tab title changes when switching tab | "No change" answered **fail** (1 pass / 34 fail) |
| 1 | Add to cart feedback | Cut off by the scan time limit on Vercel (drinkolipop.com, brightland.co) |
| 3 | Mobile checkout button stays visible | Phone cart not opened (kyliejennercosmetics.eu, martinecosmetics.com, jeffreestarcosmetics.com) |
| 4 | Search suggestions | 28 "couldn't check": 23 "did not run", 10 "no search box found" |

Goal 3 of the 15 Dec spec: a measurement that fails or is unclear answers "couldn't check", never "fail".

## 2. Changes

### 2.1 One 30 s budget for the new reads (#28) — `lib/scanV2/capture.ts`

- `EXTRA_READS_MS = 30000`: the new desktop reads share one budget.
- Read-only checks run side by side: 404 and no-results pages, contrast, review dates, ingredients, menu word.
- Keyboard and mouse checks run one at a time in what is left: focus, card hover.
- A read the budget cuts off returns nothing, and its checkpoint answers "couldn't check".
- The older page probes (logo, links, redirects, exit intent, tab title) stay outside the budget and uncapped,
  as before, so no Live checkpoint loses an answer.
- `facts.extraReadsMs` records the time used.

### 2.2 Zoom (#9) and tab title (#11) — `lib/scanV2/measured.ts`

- Zoom: `none`, `unclear`, "took too long" or no result → `unknown` ("couldn't check"). Hover or lightbox → pass;
  a blurry zoomed image is still a fail (something was measured).
- Tab title: a change → pass. No change, or no result → `unknown`: the tab switch is simulated, so "no change"
  does not prove the store has no tab-title message.

### 2.3 Search suggestions (#4) — `lib/scanV2/capture.ts`

- On product and collection pages the test starts right after the focus test (private window, two tabs at
  most), not at the end of the scan where the time limit cut it off.
- Cut off anyway → `detail: 'took too long (scan time limit reached)'`, never "did not run".
- Finding the search button: all links and buttons in the top 200 px, the header's own first (singularu.com
  and velasca.com have no `<header>` around it); icon-only buttons are read by their markup (glossier.com,
  velasca.com).
- The button is pressed with a real mouse click first, then a script click if nothing opened (rothys.com).

### 2.4 Cart on Vercel (#1, #3) — `lib/scanV2/capture.ts`

- Add-to-cart feedback starts in the private-window slot right after the suggestions, while the main tab does
  the cart; zoom still follows it.
- Phone cart: if the cart does not open, reload and try once more (as on desktop), only with more than 45 s left.

### 2.5 Lab endpoint — `app/api/lab/capture/route.ts`

- `?facts=1` adds the ticket 3 measurements to the answer: `extraReadsMs`, `suggest`, `addToCartFeedback`,
  `zoom`, `tabTitle`, `mobileCartCheckout`. Still no AI, no screenshots.

## 3. Tests

- `tests/zoomTabTitle.test.mjs`: 7 tests (pass, blurry fail, every "couldn't check" path).
- All tests: 212 / 212. Type check clean.
- Local capture-only run, singularu.com (no search box found on 17 Dec): search opened through the button,
  8 product suggestions; new reads 6.2 s.

## 4. Free check on staging

`POST /scan/api/lab/capture?key=…&browserbase=0&facts=1` on the stores of section 1. Results in section 5.

## 5. Results

Free check on staging, 22 Dec (commit 7b73a59): 43 pages that were "couldn't check" for #1, #3 or #4 on
16-17 Dec. Capture only, `?browserbase=0&facts=1`: no OpenRouter, no Browserbase.

| Point | Fixed now | Still "couldn't check" |
| --- | --- | --- |
| #28 Time cap | New reads took 4.1-10.1 s on all 39 pages that ran (cap 30 s) | — |
| #9 Zoom, #11 Tab title | Unit tests (7); "nothing detected" now answers "couldn't check" | — |
| #4 Search suggestions | 20 of 42 pages | 22 (below) |
| #1 Add to cart feedback | 2 of 5: brightland.co, drinkolipop.com (cart drawer seen) | nuori.com, martinecosmetics.com (unclear); helmboots.com (product sold out) |
| #3 Mobile checkout button | 2 of 5: brightland.co, helmboots.com (phone cart opened, button measured) | kyliejennercosmetics.eu, jeffreestarcosmetics.com, martinecosmetics.com (phone cart did not open) |

#4, still "couldn't check":

- Took longer than the test's 26 s (7): rothys.com (home, collection), thesill.com, yellowleafhammocks.com,
  glossier.com, singularu.com, drinkolipop.com (homepages).
- No search box found (5): huel.com, eu.hismileteeth.com (home, product), chubbiesshorts.com, velasca.com.
- Typing did not reach the box (2): skinlovers.com (home), livemomentous.com.
- A suggestions layer we could not read (2): ohpolly.com, martinecosmetics.com.
- Vercel 300 s limit, no result (2): snocks.com, glossier.com/collections/all.
- Store side (4): bombas.com blocks automated visits; tenthousand.cc showed a bot check; na-kd.com gave no word
  to type; the allbirds.com product link redirects away (product gone).

Fixed for #4 (20): brightland.co (home, product), drinkolipop.com (product: nothing appeared, a real answer),
kyliejennercosmetics.eu (home, product), helmboots.com (home, product), gymshark.com, partakefoods.com,
jeffreestarcosmetics.com, beardbrand.com, kettleandfire.com, skinlovers.com (product), packagefreeshop.com,
thesill.com (product), tentree.com, esteden.be, cornhole.dk, tiptoe.fr, singularu.com/collections/all.

nuori.com finished in 292 s (it never finished on 16-17 Dec).

Next (free): a longer suggestions limit or an earlier start for slow homepages; typing into fields that
ignore keyboard events; a reader for search-app panels; the phone cart on the three beauty stores.
