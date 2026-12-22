# Handoff: label faster and better

Date: 2026-12-14 · Branch: `feat/label-faster` (cut from `staging` at `2197b88`, **pushed to origin, no PR**; preview,
always the branch's latest build: https://cxo-scanner-git-feat-label-faster-cxo-studio.vercel.app/scan/run) ·
ClickUp: [5 | Label faster and better](https://app.clickup.com/t/123yxub0t8u), child of
[SCANNER | Start here](https://app.clickup.com/t/123yxub0t6y).

**Visual overview:** `docs/superpowers/diagrams/2026-12-14-label-faster.html` (open it in a browser: the whole flow and one diagram per task, drawn with Mermaid).

## 0. Quick start for the next session

1. `git fetch && git switch feat/label-faster && npm ci && npm test && npx tsc --noEmit` (11 tests, clean). Stale
   `.next/types` errors from other branches: delete `.next/types`.
2. Read §4: decisions, and **no writes to the shared lab bucket, no tokens** without asking.
3. Try it read-only: `/scan/lab/<scan>?key=…` (keys, Unsure, zoom), `/scan/lab/unsure?key=…`,
   `/scan/lab/queue?key=…`, `/scan/lab/<scan>?key=…&as=<name>` (calibration: viewing is safe, labelling writes).
4. Sibling branches with their own handoffs: `feat/cart-checkout-updates`, `feat/looks-wrong-flags`,
   `feat/teach-with-examples`, `feat/weekly-accuracy-email`.

## 1. Status in one paragraph

All 6 plan tasks are built, committed and pushed; a fresh reviewer checked the branch (Critical 0, Important 4,
Minor 7) and all Important findings, plus one raised minor, are fixed. 11 unit tests pass, `tsc` clean. **Nothing was
written to the lab bucket, no AI was called**: checks were unit tests, read-only requests and the cmux browser
without pressing a label. What remains is human work the ticket asks for (Steps 1 and 2: labelling and
calibrating with Louis) and measuring the speed once labels come in (§6).

**Scope from Louis's comment (30 Nov):** Step 3 point 3, the referee model, is his and is not on this branch. Customer
scans (Free scans / Paid reports tabs) are labelled the same way; the lab already shows them, no code needed.

## 2. What the ticket asks vs what this branch does

| Ticket | Kind | This branch |
|---|---|---|
| Step 1: label blind, from the rules, use the queue | Human work | Supported: queue and Unsure; **18 Dec: Blind is the default** on the label page and the grid (§12) |
| Step 1: unsure with one line why → Louis | Build | Unsure (U) requires a reason; `/scan/lab/unsure` lists them |
| Step 2: calibrate on 3 stores with Louis (90%) | Human work + tool | `?as=<name>` labels apart; `/scan/lab/calibration?as=<name>` compares |
| Step 3.1: keys P F N U, then next | Build | Done (S kept; A/D in review mode; ← →); key legend |
| Step 3.2: zoom to the right part | Build | Screenshots "Seen in" points to first, rest one click away; **18 Dec: crops into Header / Buy box / Gallery / Footer** on scans made from then on (§12, zoom spec §5) |
| Step 3.3: referee model | Louis's | Not built (comment) |
| Step 3.4: Measured first | Build | Queue puts Measured checkpoints that need labels first |
| Done when: labelling takes less time (measure it) | Build | Time per first label recorded; median this week vs before on the queue page |

## 3. Where things are

| What | Path |
|---|---|
| Specs (owner decisions at the end) | `docs/superpowers/specs/2026-12-14-label-{keys-unsure,zoom,calibration,speed-order}-design.md` |
| Plan | `docs/superpowers/plans/2026-12-14-label-faster.md` |
| Rules (pure) | `lib/lab/labelling.ts`: `keyAction`, `canSaveUnsure`, `unsureItems`, `focusTiles`, `labelPath`, `validLabeller`, `calibration`, `calibrated`, `queueOrder`, `capTiming`, `shouldTime`, `labelSpeed` |
| Storage | `lib/lab/store.ts`: `getCalib`, `saveCalib`, `listCalibScans` (`calib/<name>/<scan>`), `getTimings`, `addTimings` (`timing/<scan>`) |
| Label page | `app/lab/[id]/page.tsx` (keys, Unsure, zoom, calibration mode, timing, #checkpoint deep link) |
| Routes | `app/api/lab/scans/[id]` (`seenIn`, `?as=`), `app/api/lab/labels/[id]` (`?as=`, `timings`), `app/api/lab/unsure`, `app/api/lab/calibration`, `app/api/lab/queue` (order, `speed`) |
| Pages | `app/lab/unsure/page.tsx`, `app/lab/calibration/page.tsx`, `app/lab/queue/page.tsx`, lab home links |
| Tests | `tests/labelling.test.mjs` (11) |
| Docs | `docs/how-it-works.md` §7, `docs/checkpoints-and-testing.md`, `knowledge/CHANGELOG.md` |

Commits (newest first): `ebcd5c6` review fixes · `914f49c` docs · `3d9598c` speed + order · `00865d7` calibration ·
`a733f58` zoom · `a473103` Unsure + list · `3c2889d` pure rules · `ba188d9` plan · `40111d7` specs · plus this
handoff's commit(s).

## 4. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| Unsure | The old "Can't tell" (stored `skip`, still left out of accuracy), renamed, key U (S kept), one-line reason required |
| Louis's list | `/scan/lab/unsure`, linked from the lab home; an item leaves when it's labelled |
| Zoom | Relevant screenshots first, the rest folded; "Seen in" first, "Page area" fallback. First screen / Header / Menu / Buy box / Pop-up → the top tile; Footer → footer tile(s); Anywhere / Page sections / Gallery / Page code / none → all |
| Calibration | `?as=<name>` (1–20 letters/digits), always blind, saved to `calib/<name>/<scan>`, never counted; calibrated = 90% over 3 stores both labelled |
| Calibration navigation | No Delete, "← Calibration" instead of "← Lab", queue links keep `as` |
| Queue | Measured checkpoints needing labels first; then fewest labels, most stores (as before) |
| Timing | First label of a checkpoint only, capped at 5 min, never calibration; median s/label last 7 days vs the 30 before |
| **Writes / tokens** | **Ask first**: labelling writes the shared lab bucket; nothing here calls AI |
| Browser use by Claude | cmux browser only, never Google Chrome |

## 5. Production behaviour at merge

- The label page changes for Louis: "Can't tell" reads **Unsure** and now asks for a reason (U or S); desktop/mobile
  tabs open on fewer screenshots ("Show the whole page" brings the rest).
- 251 existing "Can't tell" labels appear on the Unsure list without reasons (shown as "No reason given").
- New storage folders in the lab bucket: `calib/`, `timing/`.

## 6. Not done / to verify

- **Human work (the ticket's Steps 1–2):** label blind from the queue; calibrate on 3 stores Louis labelled with
  `?as=<name>` and reach 90% on `/scan/lab/calibration?as=<name>`.
- **Measure "faster":** the speed line fills as labels come in (no timing data yet); compare after a week.
- **First real labels** with the new UI (writes): Unsure with a reason in queue mode, a calibration label.
- No PR yet. Louis merges.

## 7. Relation to the other branches

- **`feat/looks-wrong-flags`**: both edit `app/lab/page.tsx` header links (Flags vs Unsure/Calibration) and
  `lib/lab/store.ts` (each appends its own functions): small merge conflicts, keep both.
- **`feat/teach-with-examples`**: both edit `app/lab/[id]/page.tsx` (its `ExampleCrop` props vs this branch's images
  list now rendering `shownImages`) and `app/lab/page.tsx`, `lib/lab/store.ts`: keep both; the `ExampleCrop` line must
  use `shownImages` with the teach props.
- **`feat/cart-checkout-updates`**: both edit `app/lab/[id]/page.tsx` (checkout reason in the header) and
  `lib/lab/store.ts`: small conflicts.
- **`feat/weekly-accuracy-email`**: independent.

## 8. Open items

- Cron-route security finding (header-trusting routes, pre-existing): see the flags handoff §13.
- Rotate the Airtable token whose ID appeared in a chat transcript (flags handoff §13).
- Deferred minors (§10).

## 9. Rulings made during the build

The ledger is `.superpowers/sdd/2026-12-14-label-faster/progress.md` (local, git-ignored).

- Native execution, dedicated branch; referee skipped on Louis's comment.
- `focusTiles` shows everything when any "Seen in" value is outside top/footer; real data added Menu (top) and
  Anywhere (all) to the mapping (spec updated).
- Added a `#checkpoint` deep link to label mode (only the Compare view had one), applied once per scan.
- Unsure with a reason already in the note saves at once; otherwise the note is focused and Enter saves.
- In calibration the queue's "next store" follows Louis's unlabelled list (calibration is meant for 3 chosen stores).
- Lab home link "Calibration →" (the page asks for `?as=` when missing).
- `queueOrder` keeps the queue's tie-breaks and only adds Measured first; the subtitle says Measured needs 3.
- Timings sent with the next save; a failed timing write never fails the label save.
- Found during the build: the queue-mode save path would have written calibration labels to Louis's set; fixed
  before review.
- Review: stale-save race in queue mode, hash re-apply, Delete and navigation leaks under `?as=`, first-label-only
  timing (raised minor).

## 10. Final review (fresh reviewer, whole branch)

Critical 0. Fixed in `ebcd5c6`: Unsure lost to a stale debounced save in queue mode; deep link re-applied on
reloads; Delete visible while calibrating; `?as=` dropped by navigation; timing skewed by corrections.

**Deferred minors (not fixed):**
- The server doesn't require a note for `skip` (UI-only rule).
- `addTimings` read-modify-write can drop timings when two saves land together.
- ~~The queue reads one timing file per scan, unbatched~~ Fixed 18 Dec: cached and batched (§12).
- Deleting a scan leaves its `calib/*/<scan>` and `timing/<scan>` (harmless).
- An Unsure on a Measured/niche checkpoint links to a checkpoint the label page hides (opens on the first
  unlabelled instead).
- Arrow keys no longer scroll the page (they move between checkpoints).

## 11. Previews, environment and security

- Preview: https://cxo-scanner-git-feat-label-faster-cxo-studio.vercel.app/scan/run (public; its own `LAB_KEY`).
- Local `.env.local`: production Supabase, Airtable, OpenRouter, OpenAI, `LAB_KEY`, `SCAN_SELF_URL`.
- Security: lab routes behind `labAllowed`; `?as=` restricted to `^[a-z0-9]{1,20}$` and `safeId`; calibration never
  reveals the AI's answers (server-side) and never writes Louis's labels (both client save paths and the server).

## 12. Update 18 Dec 2026 (on `staging`)

From the 18 Dec status report (ClickUp ticket 5). No AI calls, nothing written to the lab bucket while building;
checks were unit tests, `tsc`, `next build` and a free local browser.

| Change | What | Where |
|---|---|---|
| Blind by default | Label page opens Blind on every visit; Review is per visit (`?mode=review` or the switch), never remembered. Grid: Blind/Review switch, starts Blind, hides the scanner's answer until a card is labelled; "label them all" only in Review | `app/lab/[id]/page.tsx`, `app/lab/grid/page.tsx` |
| Disputes without the second judge | New group "You against the scanner (no second opinion)" for scans the second judge never ran on; decide works there too | `app/api/lab/disputes/route.ts`, `app/lab/disputes/page.tsx` |
| No lost labels | Labels, notes and modes saved as patches of the changed checkpoints on top of the newest version; saves landing together both survive. Label page sends `changed`; flag decisions, dispute decisions and the grid patch one checkpoint. Version files get a random tail (same-millisecond saves) | `lib/lab/patch.ts`, `lib/lab/store.ts`, the four routes; `tests/patch.test.mjs` |
| Faster queue | Scan summaries (queue checkpoints, answered) cached per server 10 min, labels always fresh, timings cached, at most 16 storage calls at once | `lib/lab/queueCache.ts`, `app/api/lab/queue/route.ts` |
| Zoom into the part | See the zoom spec §5 | `lib/scanV2/capture.ts` (`tileAreas`), `lib/lab/labelling.ts`, `app/lab/[id]/ExampleCrop.tsx` |

Commits: `9a18858` (first four), then the zoom commit.

**Still open:** the "labelled by" field and the weekly random 10% for Louis (needs one new database column,
waiting for approval); the 3-store calibration session; the before/after time result; zoom on the grid page.

**To check on the staging site (lab key):** a label page opens Blind; label a few checkpoints and decide one flag,
both labels stay; Disputes shows "You against the scanner"; a scan made after deploy zooms buy-box checkpoints.
