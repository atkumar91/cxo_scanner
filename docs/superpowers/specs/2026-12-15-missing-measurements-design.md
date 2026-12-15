# Add the missing measurements (26 checkpoints): design

Ticket: "3 | Add the missing measurements (26 checkpoints)".
Date: 2026-12-15. Branch: all work on `missing_measurment` (local), merged to `staging` only after review.

## 1. Why

26 checkpoints can only be answered by **doing something on the page** (click, hover, type, scroll) or
by **reading the page code**. Screenshots and the AI cannot answer them, so in Airtable they are
`Check method = Measured` or `AI + measured`, `Scanner status = Draft`. Today a Draft `Measured`
checkpoint with no measurement comes back as "couldn't check" (`lib/scanV2/index.ts`), so these
26 never give a real answer.

## 2. Goals

1. Each of the 26 checkpoints gets a measurement: a fact collected in `lib/scanV2/capture.ts` and a
   rule in `lib/scanV2/measured.ts` (or, for `AI + measured`, a fact handed to the AI judge).
2. Every rule follows the Airtable fields **Pass when / Fail when / Not relevant when** exactly.
   Cases Airtable does not cover are listed in section 11 for Louis.
3. **A measurement that fails or is unclear answers "couldn't check", never "fail".**
4. All new measurements together add **under 30 seconds** to a scan (run in parallel).
5. Each checkpoint works on 20 test stores without breaking the scan, then goes through the lab
   (subtask 1). Louis sets it Live at 90%+.

## 3. Non-goals

- No change to the wording of checkpoints or their pass/fail definitions (Airtable is the source).
- No change to Airtable statuses: they stay Draft until Louis promotes them.
- No new infrastructure (no new service, no queue). Same Puppeteer session, same scan routes.
- No change to how Live checkpoints are judged.

## 4. Anti-goals (would be a failure even if it "works")

- **A false fail**: a store told it fails when it does the right thing (e.g. a cart drawer the
  scanner did not see). Worse than "couldn't check".
- A measurement that crashes or stalls the whole scan.
- The scan getting more than 30 s slower, or breaking the Vercel time limit (`/api/scan` 300 s).
- A measurement that changes what the existing captures see (e.g. adding to the main tab's cart
  before the empty-cart screenshot).
- Placing real orders, creating accounts or sending emails on a store.

## 5. How it works today (what this builds on)

- **Capture** (`lib/scanV2/capture.ts`, `captureOnce`): desktop tab, then (free scan: in parallel)
  a phone tab; facts from `readFacts`, `readGridAndNav`, `desktopProbes`, `measureHover`,
  `measureVariants`; cart via Shopify `/cart/add.js` (`cartTest`) or a real click
  (`clickAddToCart`); `heroMotion` on homepages; cookie banner read before `cleanPage` hides it.
- **Extended scans** (`opts.extended`: full reports and lab scans) do the cart, checkout and the
  slower probes. Free scans skip them.
- **Rules** (`lib/scanV2/measured.ts`): `MEASURED[recordId](evidence, facts)` returns
  `{ answer, evidence }` or `null` (= leave it to the model / "couldn't check" for Draft Measured).
- **Already measured** before this ticket: #14 cookie banner (`recqdZbBbXoGLLZYV`), #15 hero slider
  (`recdhqkebQtRAqP4l`), #20 pure black (`recSs12TogM60Mf6w`). These need a check, not a build.
- **Test emails** (`@cxo.studio`, `+test`) load Draft checkpoints; `/lab` re-judges with drafts on.

## 6. Approaches considered

- **A. Easy "read the page code" checks first, then "actions on the page", one at a time.
  (Chosen.)** Fast, reliable wins; the hard interactive checks get the time they need. Each check is
  built, tested on 20+ stores and reviewed before the next.
- **B. All 26 at once, then one big test run.** Faster on paper, but one bad measurement (like the
  first add-to-cart version, which gave 3 false fails) hides among 26, and review is harder.
- **C. Hand the 26 to the AI with screenshots only.** No build work, but the AI cannot hover, type,
  read hidden code or see time-based behaviour. Rejected: it is why these are "Measured".

## 7. Design

### 7.1 Shared rules for every measurement

| Rule | How |
|---|---|
| Never crash the scan | Every measurement wrapped in `.catch(() => null)` and a time limit (`Promise.race`). |
| Unclear means "couldn't check" | The rule returns `null` unless the fact is conclusive. A fail needs positive proof (e.g. the store's cart confirms the item went in). |
| Don't disturb other captures | Interactive checks run in a **private browser window** (`browser.createBrowserContext()`, own cookies and cart). |
| Look like a real browser | In a private window, no user-agent override (a UA naming another Chrome version trips Shopify's "Verify your browser" check). |
| Stay inside 30 s | Page-code checks run on the already-open page (< 2 s together). Interactive checks run alongside the phone visit, two tabs at most (same as free scans). |
| See app-made widgets | Search inside shadow roots too (Recharge, Rebuy draw cart drawers there). |
| Undo our own hiding | `cleanPage` hides pop-ups; lift it (`liftPopupHiding`) before watching for drawers or dialogs. |
| Debuggable | `SCANV2_DEBUG=1` logs each new fact. |

### 7.2 The 26 checkpoints

Row = row in the Airtable view "Off – to triage" (changes when the view is re-sorted; the record
ID is the stable key). Difficulty: 🟢 easy · 🟡 medium · 🔴 hard.

**Actions on the page**

| # | Checkpoint | Airtable | Method | Difficulty | Status |
|---|---|---|---|---|---|
| 1 | Add to cart: drawer or "Added" message | row 23 · `rec7y312t00iNPOu7` | Measured | 🟡 | **Built, tested** (7.3) |
| 2 | Cart: checkout button changes on hover (desktop) | row 33 · `recGtf0uyLiIAUc8S` | Measured | 🟢 | Built: `measureCheckoutHover` in the opened cart (drawer or page). Real: Brightland drawer, Bluebella page; full scan on Brightland |
| 3 | Cart on mobile: checkout button stays visible | row 32 · `recpH3iBChfoPDvl4` | AI + measured | 🟢 | Built: `measureMobileCheckout` (scrolls the drawer list or page). Real: Brightland drawer, Bluebella page; full scan on Brightland |
| 4 | Search: suggestions after 2–3 letters | row 4 · `recPKeMkL99ewxiFu` | Measured | 🔴 | Skipped: already Ready for Live by the AI (Lab 9/9 correct); a measured layer adds risk, not accuracy |
| 5 | Search a category word from the menu | row 45 · `recgzCeCt88qIsOG2` | AI + measured | 🟢 | Built: `pickMenuCategory` + `measureSearch` (homepage, test scans add the Search page type). Real: Brightland, Bluebella; full scan on Brightland |
| 6 | Search results: grid, prices, filters | row 5 · `recWctdeyEyTRSFcU` (+ rows 43 `recabn64gTwNLfVr6`, 44 `recUUD0aehm1xJOs6`) | Measured / AI + measured | 🟢 | Built: same search test (cards, prices, pages first, filters, sort, phone). Real: Brightland, Bluebella; full scan on Brightland |
| 7 | Filter updates without a page reload | row 12 · `recXEoY42x4W6qMHr` | Measured | 🔴 | Built (`measureCollectionNav`, private window: clicks one Shopify filter option; reload, grid change, chips, panel) · fake-page tested · store test pending |
| 8 | Open a product, press back: same place | row 54 · `recyPpqNFeKRCelUJ` | Measured | 🔴 | Built (`measureCollectionNav`: scroll 1.6 screens, open the middle card, back; place and product count) · fake-page tested · store test pending |
| 9 | Product image: can you zoom | row 17 · `reckvvOz1p1ZbqVVZ` | Measured | 🟡 | Built · fake-page tested · store test pending |
| 10 | Product card: second image on hover (desktop) | row 53 · `recZUvxgGB6npoWxc` | Measured | 🟡 | Built · fake-page tested · store test pending |
| 11 | Switch tab: tab title changes (desktop) | row 41 · `rec4FB41t10SPslqM` | Measured | 🟢 | Rule already existed (`probes.tabTitle`): check only |
| 12 | 404 and "no results": a next step | row 6 · `rec2NXZ5QTVyDYSua` (+ rows 42 `recEwhpkC7Fpe6drp`, 49 `rec9lknItJPbEZ4Hf`) | Measured / AI + measured | 🟢 | Built (`readDeadEnds`: a made-up product link + a nonsense search, fetched in the background; rules for all 3 rows) · fake-page tested · store test pending |
| 13 | Press Tab: focus visible (desktop) | row 64 · `recvYVNn9bWckSevA` | Measured | 🟢 | Built (`measureFocus`: 15 Tab presses, look before vs focused) · fake-page tested · store test pending |
| 14 | Cookie banner: size, accept/reject in one click | row 7 · `recqdZbBbXoGLLZYV` | AI + measured | 🟡 | Rule exists: check + add screen share |
| 15 | Homepage slider (heroMotion) | row 11 · `recdhqkebQtRAqP4l` | AI + measured | 🟢 | Rule exists: check only |

**Read the page code**

| # | Checkpoint | Airtable | Method | Difficulty | Status |
|---|---|---|---|---|---|
| 16 | Product page: own title + meta description | row 72 · `rec9A2ytNFmDVzM40` | Measured | 🟢 | **Built, tested** (7.5) |
| 17 | Structured data: shipping and returns | row 70 · `recJz9Awcl2ziJYy2` | Measured | 🟢 | **Built, tested** (7.4) |
| 18 | Share image + title (Open Graph) | row 71 · `reccq6hbLRpKmxRqN` | Measured | 🟢 | Built · fake-page tested · store test pending |
| 19 | Text contrast 4.5:1 | row 62 · `recLak6GbIWdNz9I6` | Measured | 🔴 | Built (`readContrast`: body text, prices, add-to-cart button vs the colour behind; text over pictures skipped) · fake-page tested · store test pending |
| 20 | Pure black #000000 | row 40 · `recSs12TogM60Mf6w` | Measured | 🟢 | Rule exists: check only |
| 21 | No video with sound on load | row 65 · `recU8E5qJOz0455dt` | Measured | 🟢 | Built · fake-page tested · store test pending |
| 22 | Icon buttons have screen-reader labels | row 63 · `reco4YnNSMmq5oBep` | Measured | 🟢 | Built · fixed 15 Dec (only icons on screen and not covered; kind from the label first; a logo no longer blocks a pass) · fake-page tested |
| 23 | Login with an email code | row 47 · `recnN4ORFMdnLu75U` | Measured | 🟡 | Built · fixed 15 Dec (a missing /account/login is "couldn't check", not "no accounts") · fake-page tested |
| 24 | "Track order" link in header, footer or help | row 46 · `recwUrPT3ImIW25Bj` | AI + measured | 🟢 | Built (clear link → pass, else AI) · fixed 15 Dec (whole words: "Sports" no longer matches) · fake-page tested |
| 25 | Newest review under 3 months old | row 67 · `rec8XAYwontruAjn9` | AI + measured | 🟡 | Built (`readReviewDates`: widget dates, relative "x ago", ambiguous dd/mm read both ways) · fake-page tested · store test pending |
| 26 | Ingredient / nutrition list readable | row 57 · `recOEOW9SVt4lVp8t` | AI + measured | 🟢 | Built: `readIngredients` (headings, tabs, inline "Ingredients:" lines, label images). Real: Brightland; full scan on Brightland |

### 7.3 #1 Add to cart: drawer or "Added" message (built)

- **Fact** `facts.addToCartFeedback = { kind, added, detail, ms }` from `addToCartFeedback()`.
- **How:** product pages, extended scans only, after the desktop tab closes and alongside the phone
  visit. Private window → open page → wait for the buy button → `cleanPage` + `liftPopupHiding` →
  read `/cart.js` count → in-page watcher (every 200 ms, 12 s) for: a new cart panel (cart links,
  quantity boxes or cart words, also inside shadow roots), a new "added" line (EN, FR, NL, DE, ES,
  IT, PT, PL, SV, DA, NO), a large new fixed layer → `clickAddToCart()` (picks a size first) →
  URL, `/cart.js` count and header after. Hard limit 30 s.
- **Rule:** drawer / popup / message / cart page → pass. Item confirmed added (`/cart.js` up) and
  only the header changed → fail ("only the count"). Item confirmed added and nothing changed →
  fail. A large unknown layer, a click that did not add, or no `/cart.js` → couldn't check.
- **Tested** on 27 stores: 12 pass (all confirmed by screenshot), 0 real fails, rest couldn't check.
  Three false fails found and fixed during testing (Dutch drawer words, `cleanPage` hiding the
  drawer, Recharge drawer in a shadow root).
- **Left to do:** lower "couldn't check" (about half the stores: size or bundle pickers the click
  cannot handle, unusual buttons). Prove the fail path on a real store or a local test page.

### 7.4 #17 Structured data: shipping and returns (built)

- **Fact** `facts.shippingReturns = { product, shipping, returns, invalid }` in `readFacts`.
- **How:** walks every JSON-LD block (any depth) and microdata. `shipping` = `shippingDetails`,
  `hasShippingService` or an `OfferShippingDetails` type; `returns` = `hasMerchantReturnPolicy` or a
  `MerchantReturnPolicy` type; counts unparsable blocks.
- **Rule:** both → pass; product data and neither (no broken block) → fail; no product data → not
  relevant (unless a block is broken: couldn't check); only one of the two → couldn't check (11.1).
- **Tested** on 29 stores from `docs/test-stores.csv`: 3 pass, 22 fail, 2 only-returns; all
  cross-checked against the raw HTML.

### 7.5 #16 Product page: own title + meta description (built)

- **Fact** `facts.seoTags = { title, description, productName, home, other }` from `readSeoTags()`,
  product pages, all scans, 10 s limit.
- **How:** reads `<title>`, `meta[name=description]` and the product name (structured data → `h1` →
  `og:title`); fetches the homepage and one other product (from `/products.json`) in the background
  (`fetch` + `DOMParser`, no new tab) and reads their tags.
- **Rule:** no meta description → fail; title same as homepage → fail; description same as homepage
  or another product → fail; title holds ≥ 60% of the product name's words and description ≥ 50
  characters → pass; otherwise couldn't check.
- **Tested** on 29 stores: 24 pass, 1 fail (tenthousand.cc, no description, confirmed in raw HTML),
  1 couldn't check (ruggable.com, 27-character description), 2 not product pages (404, redirect).
- **Limit:** headless stores do not share `/products.json`; only the homepage comparison runs.

### 7.6 Plan for the remaining checkpoints

| # | Measurement (fact) | Rule summary (from Airtable) |
|---|---|---|
| 18 | `og:image`, `og:title`, `og:type`; compare `og:image` with the homepage's and the logo | Product image + title naming it → pass; none, or the logo / same image as homepage → fail |
| 22 | Header and open dialogs: links/buttons with no visible text; accessible name from `aria-label`, `aria-labelledby`, `title`, `alt` of an inner image, visually hidden text | All named → pass; search, cart, menu or close without a name → fail |
| 21 | Every `<video>` after load + 3 s: playing, `muted`, volume; embedded players (YouTube/Vimeo `autoplay=1` without `mute=1`) | No video → not relevant; playing with sound → fail; muted or not playing → pass |
| 24 | Header, footer and help-menu links: text/href matching track / order status / suivi / Sendung… (multi-language); follow the link and see if it asks for a login | Fact to the AI judge (AI + measured) |
| 11 | Fire `visibilitychange` + `blur` (hidden), wait 3 s, compare `document.title` | Title changed → pass; unchanged → fail |
| 23 | Follow the account link: Shopify new customer accounts (`shopify.com/<id>/account`, code login) vs classic password form | Code login → pass; password only → fail; no accounts → not relevant |
| 9 | Click / hover the main product image: a larger image or lightbox opens; the zoomed image's natural size vs displayed size (sharpness) | Large sharp view → pass; nothing, or upscaled small image → fail |
| 10 | Collection page, desktop: hover the first product cards, compare image `src` before/after | Different image → pass; same image → fail; single-image products → not relevant |
| 13 | Press Tab 10–15 times; for each focused element compare outline / box-shadow / colours with its unfocused style | Visible change on main links and buttons → pass; none → fail |
| 14 | Existing banner read + share of the first screen it covers + one-click reject | Existing rule extended |
| 25 | Review widget dates in the page and app data (Judge.me, Yotpo, Okendo, Loox, Stamped) | Newest ≤ 3 months → pass; > 6 months → fail; between → couldn't check |
| 2, 3 | Cart opened (reuses the extended cart): checkout button styles on hover; mobile cart scroll with the button's position | Per Airtable; desktop-only / mobile-only |
| 4–8, 12 | Search box typing, search results page, filter click, back-button position, a random 404 URL and a nonsense search | Per Airtable; several are AI + measured (facts + screenshot) |
| 19 | Computed text/background colours of body text, prices, main buttons; skip text over images | Per Airtable 4.5:1 / 3:1 |
| 26 | Ingredient/nutrition text in tabs or images; image natural size | AI + measured |

Each row gets its own subsection (like 7.3–7.5) when it is built.

### 7.6a Batch 2 as built (Dec 15)

Where each fact is collected (`lib/scanV2/capture.ts`) and when:

| # | Fact | Function | Runs on | Extra time |
|---|---|---|---|---|
| 18 | `seoTags.og` (+ `home.ogImage`, `other.ogImage`) | `readSeoTags` (extended) | product pages, all scans | 0 (same background fetches as #16) |
| 22 | `pageChecks.icons` desktop + phone | `readPageChecks` | every page, all scans | < 1 s |
| 21 | `pageChecks.videos` desktop + phone | `readPageChecks` | every page, all scans | 0 |
| 24 | `pageChecks.trackOrder` | `readPageChecks` | every page, all scans | 0 |
| 23 | `login` | `measureLogin` (server fetch of `/account/login`, no tab) | full reports + lab | 0 (parallel) |
| 9 | `zoom` | `measureZoom` (private window, after the add-to-cart window) | product pages, full reports + lab | ≤ 25 s, parallel with the phone visit |
| 10 | `cardHover` | `measureCardHover` | collection pages, full reports + lab | ≤ 15 s |

Notes:
- #11 already had a rule (`probes.tabTitle`): a duplicate was not added.
- A cart icon whose only text is a number ("0") counts as unlabelled: a name needs letters.
- Bot or rate-limit pages fetched in the background (homepage, other product) are ignored, never compared.
- Fake-page test (`/good`, `/bad`, `/novideo`, `/collection`, `/collection-static`): every pass, fail and not-relevant path gives the expected answer.
- Store test blocked on Dec 15: Shopify rate-limited the test Mac (HTTP 429) after a day of test runs. The test script now waits 20 s between stores and skips bot pages.

### 7.7 Testing each checkpoint

1. **Standalone script** (no full scan): opens the page in a private window, runs the one
   measurement and its rule, prints one line per store, saves a screenshot when useful.
2. **20+ stores**: `docs/test-stores.csv` (product URL found per store) plus stores that show the
   case (a real fail, a non-English store, a headless store).
3. **Every fail is checked by hand** (screenshot or page source). A false fail is fixed before moving on.
4. **One full extended scan** per batch to confirm the fact arrives in `facts` and the timing.
5. **Lab** (subtask 1), then Louis sets Live at 90%+.

## 8. Order of work

1. ✅ #1 Add to cart (built; lower "couldn't check" later, step 7).
2. ✅ #17 Shipping and returns. ✅ #16 Title + meta description.
3. Easy batch: #18 → #22 → #21 → #24 → #11; check #20 and #15.
4. Medium batch: #23 → #14 → #9 → #13 → #10 → #25.
5. Fix the local full-scan bot wall (11.4) so batches can be checked inside a full scan.
6. Hard batch: #2, #3 (cart), #4–#6 (search), #7, #8 (collection), #12 (dead ends), #19, #26.
7. #1: better size/variant picking; a local test page for the fail case.
8. Commit per batch (after the user's OK), lab run, Louis promotes.

## 9. Constraints

- Vercel: `/api/scan` `maxDuration` 300 s (Pro); free plan 60 s with batching
  (`NEXT_PUBLIC_SCAN_BATCH_RULES`). Interactive checks run in extended scans only.
- Memory: at most two tabs open at once (serverless Chromium).
- `serverComponentsExternalPackages` in `next.config.js` must keep puppeteer, `@sparticuz/chromium`.
- No secrets or customer data in logs.

## 10. Left to the builder

- Exact evidence wording per rule (plain shopper language, as in existing rules).
- Multi-language word lists (track order, added to cart, search) and their growth over time.
- Which stores make up each test set beyond `docs/test-stores.csv`.

## 11. Open points

1. **#17, only one of the two** (returns without shipping, e.g. gigi-store.be, tiptoe.fr): pass or
   fail? Today "couldn't check". *Suggestion: fail, naming the missing one.*
2. **#17, broken structured data** (a JSON-LD block Google cannot parse, e.g. pangaia.com): fail?
   Today "couldn't check". *Suggestion: fail ("Google cannot read it").*
3. **#16, very short meta description** (ruggable.com: "Spot cleaner from Ruggable.", 27 chars):
   fail? Today "couldn't check". *Suggestion: fail under ~50 characters.*
4. **Local full scans are blocked** by Shopify's bot check: `DESKTOP_UA` in `capture.ts` names
   Chrome 126 while the local Chrome is 146. Fix: report the real browser version. Separate from
   this ticket; needs the user's OK. Vercel (`@sparticuz/chromium`) not yet checked.
5. **#1 fail path** not yet seen on a real store: a store list from past audits would help, or a
   local test page.
6. **Bot-walled stores** (manscaped.com, sezane.com) can only be tested through Browserbase.
7. **#6 and #12 cover several Airtable rows** (43, 44 and 42, 49): build them together, one
   measurement feeding several rules.
