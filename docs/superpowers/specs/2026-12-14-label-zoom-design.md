# Label faster: zoom to the right part — design

Status: built; pixel zoom added 18 Dec (§5) · Date: 2026-12-14, updated 2026-12-18 · Branch: `feat/label-faster` ·
ClickUp: [5](https://app.clickup.com/t/123yxub0t8u), Step 3 point 2.

> Zoom to the right part: show the area of the screenshot the checkpoint is about (use the "Page area" / "Seen in"
> fields), not the whole page.

## 1. Findings

- The label page already opens the right tab for cart, checkout, gallery and menu checkpoints (`page.tsx:158`), then
  shows **every** screenshot of that tab: a desktop page is 4 tiles, mobile up to 9.
- Each tile's label names its place: `desktop screenshot 1/4`, `… page bottom / footer`, `mobile MENU opened`, etc.
  (`lib/scanV2/capture.ts` `tiles()`).
- Every lab scan keeps its rules (`LabScan.rules`), and rules carry **Seen in** (`ScanRule.seenIn`: First screen,
  Header, Menu, Buy box, Gallery, Page sections, Cart, Footer, Pop-up or banner, Page code) and **area**.

## 2. Design

Pure `focusTiles(labels: string[], seenIn: string[], area?: string): { focus: number[]; rest: number[] }` in
`lib/lab/labelling.ts`:

| Seen in / area | Shown first |
|---|---|
| First screen, Header, Menu, Buy box, Pop-up or banner | the first tile (top of the page; Menu's button sits in the header, the opened menu has its own tab) |
| Footer | tiles whose label says footer / page bottom (else the last tile) |
| Gallery, Page sections, Page code, Anywhere, none | all tiles (no focus) |

(Menu, Cart and checkout already switch tab.) Several values → the union. The page shows the focus tiles, then a
"Show the whole page (n more screenshots)" toggle for the rest (remembered per page view). The "Teach / Good
example" crop tools keep working on any tile.

## 3. How we know it works

`tests/labelling.test.mjs`: first-screen → `[0]`; footer → the footer tile(s); footer with no footer label → last
tile; union of two values; unknown / empty → no focus. Visual check in the cmux browser on a lab scan (read-only).

## 4. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| Zoom | Relevant screenshots first, the rest folded behind one click (no pixel cropping) |
| Source | "Seen in" first, "Page area" as the fallback |

## 5. Update 18 Dec: zoom into the part (pixel crop)

The 14 Dec design chose whole screenshots only ("no pixel cropping"). The 18 Dec status report listed Step 3.2 as
partial for that reason, so the label page now also crops into the part the checkpoint is about.

**Capture** (`lib/scanV2/capture.ts`, `tileAreas()` called from `tiles()`): right after each desktop and mobile
screenshot (and the footer shot), one page read finds four parts and records the share of that picture each
covers: `Tile.areas = { Header?, 'Buy box'?, Gallery?, Footer?: { x, y, w, h } }` (fractions of the image, 0 = top /
left). Measured after the shot, at the scroll position of the shot, so lazy content is where the picture shows it.
No AI, a few milliseconds per screenshot; the judge never sees `areas`.

| Part | How it is found |
|---|---|
| Header | Full-width blocks at the very top (`header`, `[role=banner]`, `*header*`, `*announcement*`, `nav`), 24–320 px tall: some themes leave `<header>` empty and draw a fixed div (tentree.com), or a floating `nav` |
| Buy box | The add-to-cart button (`/cart/add` submit, `name=add`, or its text in 10 languages, including "Select a size", "Sold out", "Notify me" for sold-out products: allbirds.com), widened to its column: stops before the gallery, 2600 px tall or 72% of the width |
| Gallery | The biggest product picture near the top (not in a menu, drawer, pop-up or header), widened while it stays beside the buy box; on a phone, at most 1.6× the picture + 200 px (columns stack there) |
| Footer | The page's footer blocks (`footer`, `[role=contentinfo]`, footer section group) |

A part with less than 60 px (or a third of it) in a screenshot is left out of that screenshot.

**Storage**: `LabScan.images[].areas` (`lib/lab/store.ts` `saveTestScan`), sent to the label page by
`/api/lab/scans/[id]`. Only scans made after this ships have areas; older ones keep §2 as is.

**Label page** (`lib/lab/labelling.ts`, pure):
- `zoomPlaces(seenIn, area)`: the places to zoom, only when every place is Header, Buy box, Gallery or Footer
  (any other place, e.g. Page sections or First screen: no zoom, nothing hidden).
- `focusByAreas(shots, places)`: the screenshots holding those parts; `null` (no areas recorded) falls back to
  `focusTiles` (§2).
- `zoomBox(areas, places)`: the box around the parts, 2% wider each side; `null` when it is over 90% of the
  picture both ways.

`app/lab/[id]/ExampleCrop.tsx` shows the box scaled to the full width (CSS only, the image file is unchanged), with
"Zoomed to the buy box · …" in the caption and a **Show the whole screenshot / Zoom in** switch. Good example and
Teach the AI always switch to the whole picture (their crop box is measured on it).

**Checked** (18 Dec, free, local browser, nothing saved): allbirds, brightland, tentree, velasca, glossier, na-kd,
desktop and mobile, areas drawn on the screenshots and looked at; the zoomed view rendered in a browser.
`tests/labelling.test.mjs`: zoomPlaces, zoomBox (both directions, padding, old areas without x/w, no zoom when
the part fills the picture), focusByAreas (fallback when nothing recorded).

**Not covered**: the grid page (`/lab/grid`) still shows whole screenshots; scans from before this ships have no
areas. On brightland.co the site's phone menu can stay open over the gallery (a capture clean-up issue, older than
the zoom).

| Topic | Decision (18 Dec) |
|---|---|
| Zoom | Crop into Header / Buy box / Gallery / Footer when the checkpoint is only about those; whole screenshot one click away |
| Old scans | No backfill: they keep whole screenshots |
