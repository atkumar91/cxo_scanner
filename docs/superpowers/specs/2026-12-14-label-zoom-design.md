# Label faster: zoom to the right part — design

Status: approved for planning (owner defaults, 2026-12-14) · Date: 2026-12-14 · Branch: `feat/label-faster` ·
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
