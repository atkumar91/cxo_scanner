# Footer payment logos: capture the footer only once its images have loaded

Status: draft for review, no code changed yet
Checkpoint: "Does the footer show accepted payment methods (including local ones)?" (`recPJyKjvGRT8Hc0j`)
Lab result: 46/49 right, 2 false fails, 1 unstable, verdict "demote"

## The issue (as reported)

> The logos load late. The footer screenshot is taken before they appear. Scroll to the footer, wait for its
> images to load, then take the shot. Test on: esteden.be, livemomentous.com.

## What the investigation found

### Which scans are wrong

The lab lessons (`knowledge/checkpoints/live/does-the-footer-show-accepted-payment-methods-including-local-ones-8Hc0j.md`) show:

| Page | Scanner | Reviewer | Result |
| --- | --- | --- | --- |
| esteden.be/ | fail | logos are in the footer | **false fail** |
| esteden.be/collections/interieur-assises | fail | "in the lab screenshot we don't see the logos, but on the site they are there" | **false fail** |
| livemomentous.com/collections/shop-all | fail | "no payment methods are shown in the footer, desktop and mobile" | **correct**: a control |

livemomentous.com is not a false fail. It is the control: its fail must **stay** a fail after the fix. A probe
confirmed that its footer has no payment logos, only social icons and a country picker.

### How esteden.be's logos load

- The footer has 7 `<img loading="lazy">` payment icons: Visa, Mastercard, Maestro, Amex, Bancontact, Apple Pay and Google Pay.
- On first load, **0 of 7 have loaded**. The browser loads them only when the page is scrolled near the footer.
- They sit on the very last row of the page, in the bottom-right corner.

### How the scanner takes the footer today (`lib/scanV2/capture.ts`)

1. `scrollForLazyContent` (line 809) scrolls down in 700 px steps, 90 ms apart, and stops at the bottom for
   **500 ms**. The scroll is capped at 12,000 px. It then jumps back to the top. It **never checks
   whether the footer images actually loaded**.
2. `tiles()` (line 939) shoots up to 4 desktop / 5 mobile screens. When the page is longer than that, the
   footer is a **clip shot beyond the viewport** taken from the top of the page (line 965,
   `captureBeyondViewport: true`). The page is not scrolled to the footer for that shot. The code
   already notes (line 943) that this kind of shot "comes back blank below the first screen on themes that
   only paint what's visible". The probe saw the same thing on esteden.be: in the clip shot the Google Map
   above the footer was empty, but it was there when the footer was shot on screen.
3. Cookie and consent bars are hidden by `cleanPage` (line 599) only if they match its patterns. A bar fixed
   to the bottom of the screen that it misses would cover exactly the row where esteden.be's logos are.

### What the probe could and could not reproduce

The probe ran locally from India, with the scanner's own scroll and clip-shot steps:

- With a fast network and with a throttled one (400 ms latency, 200 KB/s), all 7 logos loaded and showed.
- So, from here, the false fail **does not reproduce**. The lab scans ran on the production browser
  (Browserbase, a different region, an EU visitor's consent banner, a different network). The cause there is
  one of these three:
  - **A.** the lazy logos had not finished loading when the footer was shot (the cause the issue names);
  - **B.** the clip shot beyond the viewport painted the bottom of the page blank;
  - **C.** a consent bar fixed to the bottom covered the last row.

**Step 0 of the fix is to look at the stored lab screenshots of the two esteden.be scans** and see which of
A, B or C they show. The fix below covers all three, because each is a general weakness in footer
capture, not something specific to esteden.be.

## The fix (generic, in capture code, per LAB.md "the scanner could not see it")

### 1. New helper `settleFooter(page)` in `lib/scanV2/capture.ts`

Run it once per device (desktop and mobile), after `scrollForLazyContent` and before `tiles()`:

1. Find the footer the same way `measureFooterTargets` does: the `footer` / `[role=contentinfo]` /
   `#shopify-section-footer` / `[class*=footer]` element with the most links.
2. Scroll to the real bottom of the page. Measure the height again after scrolling: pages grow as they
   load, and the 12,000 px cap does not apply here.
3. Make the footer's images load now:
   - set `loading="eager"` on every `img` in the footer;
   - copy `data-src` / `data-srcset` into `src` / `srcset` where the theme uses a JS lazy loader
     (lazysizes and similar), but only when `src` is empty or a placeholder.
4. Wait until every visible footer image has `complete && naturalWidth > 0`, then `img.decode()`, up to **4 s**,
   whichever comes first. Images that never load (404s) do not block: the timeout ends the wait.
5. Run `cleanPage` again while at the bottom, so any consent bar that appeared on scroll is hidden.
6. Return `{ images, loaded }` and log it into the timing marks (`mark('d.footer')`), so a later miss can be
   explained.

### 2. Shoot the footer on screen, not as a clip

In `tiles()`, replace the clip shot of the page bottom (lines 964–971) with an on-screen shot, like the
other tiles: `shotAt(page, h - vh, JPEG_QUALITY)` under `freezeScroll`. Keep the clip as a fallback only when
the page will not stay scrolled (the same fallback the tiles already use). Use the height measured **after**
`settleFooter` so the shot reaches the true bottom.

### 2b. Hide consent bars right before the bottom shot (added after testing)

Test (2026-12-10): a fake cookie bar that appears when the page reaches its bottom covered esteden.be's logo row
in the footer shot. The clean-up in `settleFooter` had already run, before the bar existed. Now the shot of the page's
last screen (the separate footer shot, or the last tile when the page fits in the tiles) scrolls there, waits
400 ms, runs `cleanPage(page, { unroll: false })`, and only then shoots. Re-test: the bar was hidden in both the desktop
and mobile footer shots, and all 7 logos show.

### 3. Leave unchanged

- No store-specific code, no change to the checkpoint wording in Airtable, no judge prompt change.
- Cart and checkout tiles (`cartPage`, `checkoutStep`) call the same `tiles()`, so they get the on-screen
  bottom shot as well. That is intended. Their labels and filters (line 2366, 2424) stay as they are.

### 4. Measured fact `footerPaymentLogos` (in this change)

There are no lab screenshots to say which cause (A, B or C) hit esteden.be, so the judge also gets evidence that
does not depend on the screenshot.

- In `readFacts`, list the payment methods shown in the footer. Take names from each footer `img` / `svg` /
  element's `alt`, `src`, `aria-label`, `title` or `<title>`, and match them against: visa, mastercard, maestro,
  amex / american express, paypal, apple pay, google pay, shop pay, bancontact, ideal, klarna, sofort, giropay,
  eps, twint, cartes bancaires, sepa, afterpay, affirm, union pay, discover, diners, jcb.
- Count only elements that are visible and have a box larger than 0×0.
- Fact shape: `footerPaymentLogos: string[]` (deduped names), for example
  `["visa","mastercard","maestro","amex","bancontact","apple pay","google pay"]`.
- The judge prompt already says to use measured facts for things screenshots cannot show. No new judge rule is
  needed.
- **Positive evidence only:** the fact is added only when at least one logo is found. chubbiesshorts.com shows
  logos just above the bottom of the page, but not inside a "footer" element and named only by their wrapper
  (`variant="visa"`). The fact misses them, and an empty list must not outvote the screenshot. A store with no
  logos (livemomentous.com) is judged on the screenshots as before, so its fail stands.
- Log it with the `settleFooter` result: `{ images, loaded, logos }`. A later miss can then be explained without
  screenshots.

## Cost

- The wait is bounded at 4 s per device. When the footer images are already loaded, it ends at once.
- One extra scroll to the bottom per device. Scan time goes up by about 0.5–4 s per device.

## How we check it (acceptance)

1. Step 0 is dropped: no lab screenshots exist. The fix covers A, B and C, and the measured fact covers any cause.
2. Scan esteden.be/ and esteden.be/collections/interieur-assises on the production browser. Both the
   desktop and mobile footer shots show the 7 logos, and the checkpoint **passes**.
3. Scan livemomentous.com/collections/shop-all: no logos in the footer, and the checkpoint still **fails**.
4. Run `/api/lab/rejudge` across all labels. Agreement must not drop beyond run-to-run noise (about 1 point),
   and the other footer checkpoints must not get worse (links, social, contact, mobile tap targets).
5. Compare the scan time on those 3 pages before and after: about 4 s more per device at most.

## Decisions

- 2026-12-10: no lab screenshots are available. Skip step 0; fix all three causes and add the measured fact
  `footerPaymentLogos` in this change.
