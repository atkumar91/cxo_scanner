# Label faster: Measured first, and measure the speed — design

Status: approved for planning (owner defaults, 2026-12-14) · Date: 2026-12-14 · Branch: `feat/label-faster` ·
ClickUp: [5](https://app.clickup.com/t/123yxub0t8u), Step 3 point 4 and "Done when: labeling a store takes clearly
less time than before (measure it)".

## 1. Findings

- The queue (`app/api/lab/queue/route.ts:46`) sorts checkpoints by "still needs labels" then title; Measured
  checkpoints need 3 stores (`minLabels`, `lib/lab/verdict.ts`) but aren't put first.
- Nothing records how long labelling takes.

## 2. Design

- **Order**: among checkpoints that still need labels, `method === 'Measured'` first (then the rest as today). The
  queue page shows "Measured · needs 3" on those rows.
- **Timing**: the label page measures the time from showing a checkpoint to labelling it (capped at 5 minutes, so a
  coffee break doesn't count), and sends it with the label save: `PUT /lab/labels/<id>` body gets
  `timings: { [checkpoint]: ms }`; saved to `timing/<scan>` as `{ [checkpoint]: { ms, at } }` (merged, versioned).
  Calibration saves don't record timing.
- **Report**: `GET /scan/api/lab/queue` adds `speed: { week: { median, count }, before: { median, count } }` in
  seconds: labels in the last 7 days vs the 30 days before. The queue page header shows "Median 12 s per label this
  week (was 19 s)".

Pure (`lib/lab/labelling.ts`): `queueOrder(rows)`, `capTiming(ms)`, `labelSpeed(entries, now)`.

## 3. How we know it works

`tests/labelling.test.mjs`: Measured first among needs; capTiming; labelSpeed windows and medians (odd/even counts,
empty). Locally: queue route returns `speed` (read-only).

## 4. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| Measured first | Among checkpoints still needing labels |
| Time measured | Showing a checkpoint → its label, capped at 5 min |
| Speed shown | Median seconds per label, last 7 days vs the 30 days before |
