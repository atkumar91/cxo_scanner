# Mobile header search and delivery date widgets

Status: draft for review, no code changed yet
Date: 2026-12-10

Two issues from the lab review, fixed separately (each its own commit), so one can be shipped or rolled back
without the other.

---

## Issue 1: "On mobile, is search one tap away in the header?" (`recHkGvsYH1vmYzwt`)

Lab: 37/41 right, **4 false fails**, 4 unstable, 3 couldn't check. Verdict "demote".

> The code check in the mobile header misses the search icon on some themes (no "search" label or class). Also look
> for a magnifier icon (svg), `predictive-search` elements and header buttons that open a search drawer.
> Test on: doreandrose.com and the stores in the lab Disputes for this checkpoint.

### What the investigation found

**The 4 false fails** in the lab (label pass, scanner fail):

| Scan | Page | Scanner said |
| --- | --- | --- |
| test-esteden-home | esteden.be/ | "search only inside the opened menu" |
| test-esteden-collection | esteden.be/collections/interieur-assises | same |
| test-esteden-fixcheck | esteden.be/collections/interieur-assises | same |
| test-graza-bundle | graza.co/products/sizzle-drizzle-combo-pack | "no search icon in the mobile header" |

- All 4 were scanned on **2026-11-09, before the header search check existed**. It was added the same day in commit
  `7872098`. Their evidence has no `headerSearch` result, so the code check stayed silent and the AI judged from the
  screenshot, wrongly.
- Today's code check gives **true (pass)** on both esteden.be and graza.co. Both headers have a magnifier link to `/search`.
  So these 4 false fails are already fixed by the current code. A re-scan is needed to show it in the lab.
  Re-judging is not enough, because the old evidence has no `headerSearch`.
- The 3 "couldn't check" (graza, kylie, momentous home) are "mobile version could not be captured": a different
  problem, not this issue.

**doreandrose.com is a correct fail, not a false fail.** Its mobile header has menu, logo, wishlist and cart, and no
search. Both lab notes say the same ("I don't see it in the mobile navbar"). It is the **control**: it must still
fail after the change.

### What can still go wrong in today's check

`measureHeaderSearch` (`lib/scanV2/capture.ts`) only recognises search by **words** (aria-label, href, class, id,
placeholder, svg class, `<use href>`, inner text). The code check then turns `false` into a hard **fail**
(`lib/scanV2/measured.ts`, `recHkGvsYH1vmYzwt`). A theme whose search button is a bare icon, with no word anywhere,
therefore gets a **false fail from code**, and the AI never sees it. That is the risk the note describes.

### The fix

Two changes, no clicking in the page (nothing it does can change the page for later steps):

1. **Find more search buttons** in `measureHeaderSearch`, still static:
   - the svg's `<title>`, and the text its `aria-labelledby` points to;
   - `aria-controls`, `data-target`, `data-drawer`, `data-open`, `data-modal` or `href="#..."`, when they point to an element
     that holds a search field (`input[type=search]`, `input[name=q]`, `form[action*="/search"]`) or whose id or class
     says search;
   - a magnifier drawn with `<circle>` plus a `<line>`/`<path>` (Feather, Lucide and similar icon sets);
   - `predictive-search` and `search-form` / `details-modal` elements (already partly covered: keep, extend to
     `search-drawer`, `search-modal` custom elements).
2. **Never a code fail when unsure.** The check returns three answers instead of two:
   - `true`: a search control found → **pass** (as today);
   - `false`: **only** when every tappable icon in the header bar is identified (menu, cart/bag, account, wishlist,
     logo, country/language) and none is search → **fail** (as today);
   - `null`: an icon button in the header that none of the rules can name → no code answer. **The AI decides from
     the mobile screenshot** (where the icon is visible).

   `measured.ts` already handles `null` (returns no code answer), so it needs no change.

### Acceptance

- esteden.be/ and graza.co/products/sizzle-drizzle-combo-pack: `headerSearch = true`, **pass**.
- doreandrose.com (a product page and the aeris collection): `headerSearch = false`, still **fail**.
- 6 other test stores (beardbrand, bellroy, bombas, brightland, cafedesguerriers, chubbies): the answer is the
  same as before, or `null` where it was a guess.
- Lab: re-scan the 4 false-fail pages. They must pass.

---

## Issue 4: Delivery date widgets: "Does the page say when the order will arrive?" (`recdjjHNmb8MYKOm3`)

Lab: 18/19 right, 1 false fail, 1 unstable. Verdict "demote".

> Delivery apps show "– –" for 1 to 2 seconds. Wait until the date is filled in before the screenshot (max 3 s). If
> still empty, answer "couldn't check", never "fail". Test on: drsquatch.com.

### What the investigation found

- Lab scan `eval-202612081136-drsquatch` (drsquatch.com/products/pine-tar): the buy box shows
  **"Order in: -, Get it by: ---"** and "Deliver to: Choose your location". The scanner answered **fail**: "the
  delivery estimate shows unpopulated placeholder dashes". This is exactly the case in the note.
- Loaded from here (India), drsquatch.com shows **no** delivery widget at all. It only appears for US visitors, so
  it cannot be reproduced locally on the real store. It needs a test page (see the plan) or a US scan.
- The other lab false fail (nomadgoods.com) is **a different problem**: its buy box has no delivery widget, and
  the reviewer's pass probably comes from shipping text in a closed tab. Out of scope here. Noted for later.
- Today nothing waits for these widgets. The screenshots are taken after the general scroll and settle steps,
  whatever the widget shows.

### The fix

1. **Wait for the date** (capture, product pages only, desktop and mobile, before the screenshots):
   new helper `settleDeliveryDates(page)`.
   - Look for short visible lines with a delivery label followed only by a placeholder:
     label = `get it by | arrives? (by|on)? | delivery (by|date)? | estimated delivery | order (in|within) | ships? (by|on) |
     receive it by | livraison (estimée)? | bezorgd (op)? | lieferung`; placeholder = only dashes, dots, underscores
     or nothing, or "loading". A line with several parts ("Order in: -, Get it by: ---") is checked part by part.
   - **No placeholder found → return at once** (0 s on most pages).
   - Placeholder found → check again every 200 ms, **at most 3 s**, until no placeholder is left.
   - Save the result as a measured fact: `deliveryDate: { state: 'filled' | 'empty', text }`, in `facts` (desktop) and
     `mobileFacts` (mobile). Only saved when a widget was seen.
2. **Never fail on an empty widget** (after the AI answers, in `lib/scanV2/index.ts`, next to the guards):
   - For the two "when will it arrive" page checkpoints (`recdjjHNmb8MYKOm3`, and `rec1P19dSzhUvS4hp` "with which
     carrier and how much"), when the AI answered **fail** and `deliveryDate.state === 'empty'` on either
     device → the answer becomes **unknown** ("couldn't check"), with the reason: *"The delivery date widget was
     still empty ("Get it by: ---") when the page was captured, so the delivery date could not be checked."*
   - A **pass** is left alone: the AI may have found the timing elsewhere (for example "Orders ship in 1–2 business
     days").
   - Marked `by: 'Code check'`, so the lab shows it was the code. To be listed in Airtable's "Code check" field of
     both checkpoints (LAB.md rule). **That Airtable edit is yours to make.**

   Why after the AI and not as a measured rule: a measured rule replaces the AI's answer. Then a page with an
   empty widget **and** a written delivery time elsewhere could never pass.

### Acceptance

- Test page with a widget that fills after 1.5 s: the screenshot shows the date, `state = 'filled'`, about 1.5 s of extra
  wait.
- Test page with a widget that never fills: about 3 s of wait, `state = 'empty'`, and the checkpoint answer is **unknown**,
  not fail.
- A product page with no widget (esteden.be, graza.co): no wait, no fact added, answers unchanged.
- Optional, paid: drsquatch.com/products/pine-tar through Browserbase with a US proxy. The widget fills, or the answer is
  unknown.

---

## Not affected

- No other checkpoint, no judge prompt change, no Airtable text change.
- The waits are bounded: delivery at most 3 s per device and only when a placeholder is on the page; search adds no
  wait.
- Each issue is its own commit on staging.

## Decisions (2026-12-10)

- Approved, implemented as recommended. The cart delivery checkpoint is **not** included: these widgets sit on the product page.
- The Airtable "Code check" field is updated by the user. The text is given in the hand-over.

## Results

Issue 1 (`measureHeaderSearch`):
- 10 real store pages: the same answer before and after the change (esteden.be, graza.co and 6 others pass;
  doreandrose.com product page and collection fail).
- First try: a false pass on doreandrose.com. Its country toggle opens a list with a search field. Fixed: a control
  named as something else, or a country/language/currency picker, never counts as "opens search".
- 9 test headers: bare Feather and Lucide magnifiers, a button opening a search drawer, an svg `<title>` "Search" → true;
  an unknown icon → null; a bare user icon and a user icon with a line → null (not a false pass); named icons
  only → false; a country picker with a search field → false.

Issue 4 (`settleDeliveryDates`, `applyUnfilledDelivery`):
- Test pages: the date fills after 1.5 s → waited 1.7 s, "filled", and the screenshot shows the date. It never fills →
  3.1 s, "empty". No widget, or a date already shown → no wait, no fact.
- After the AI: fail + empty → unknown (both arrival checkpoints, nothing else); pass + empty → pass;
  fail + filled → fail; no fact → unchanged.
- Not run: a full local capture of a product page. From this machine today the stores block the scanner's own
  browser, with or without these changes, while a plain browser loads the same pages.
