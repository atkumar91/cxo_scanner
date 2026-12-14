# Label faster: calibrate with Louis — design

Status: approved for planning (owner defaults, 2026-12-14) · Date: 2026-12-14 · Branch: `feat/label-faster` ·
ClickUp: [5](https://app.clickup.com/t/123yxub0t8u), Step 2.

> Label the same 3 stores as Louis, separately. Compare: where you disagree, discuss with Louis. When you agree with
> Louis 90%+ of the time, you label alone.
> Done when: you and Louis agree 90%+ on 3 calibration stores.

## 1. Findings

- One label set per lab scan (`labels/<scan>`): a second person labelling the same scan would overwrite Louis's.
- Blind mode exists (the AI's answer hidden until a label is given).

## 2. Design

- **A second labeller's own set**: the label page with `?as=<name>` (letters and digits, ≤ 20) loads and saves
  `calib/<name>/<scan>` instead of `labels/<scan>`, always blind (the AI's answer and Louis's labels never shown),
  with a banner "Calibration labels as <name>: Louis's labels are not changed". Notes go to the same place as the
  labels (`calib/<name>/<scan>` holds `{ labels, notes }`).
- **Compare**: `GET /scan/api/lab/calibration?key=&as=<name>` → per scan both labelled: agreement (both
  `pass`/`fail`/`na`, `skip` left out), and every disagreement (checkpoint, Louis, <name>, notes); overall agreement
  and "calibrated" when ≥ 90% on ≥ 3 scans. Page `/scan/lab/calibration?as=<name>` shows it, with links to each
  disagreement (opens the scan at that checkpoint for Louis).
- Calibration labels never count in the accuracy table (they live outside `labels/`).

Pure `calibration(louis: Record<id,label>, other: Record<id,label>) → { agree; compared; disagreements: id[] }` and
`calibrated(perScan) → boolean` in `lib/lab/labelling.ts`.

## 3. How we know it works

`tests/labelling.test.mjs`: agreement skips `skip` and one-sided labels; 9/10 → 90%; calibrated needs ≥ 3 scans and
≥ 90% overall. Locally: the compare route with/without key (read-only); saving calibration labels writes the lab
bucket: not run during the build.

## 4. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| Who | Any name in `?as=`; Louis's set stays `labels/` |
| Blind | Always (no AI answer, no Louis label shown) |
| Counted in accuracy | Never |
| Calibrated | ≥ 90% agreement over ≥ 3 scans both labelled |
