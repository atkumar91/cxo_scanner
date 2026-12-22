# Handoff: teach the AI with past corrections

Date: 2026-12-14 · Branch: `feat/teach-with-examples` (cut from `staging` at `2197b88`, **pushed to origin, no PR**;
preview, always the branch's latest build: https://cxo-scanner-git-feat-teach-with-examples-cxo-studio.vercel.app/scan/run)
· ClickUp: [7 | Teach the AI with past corrections](https://app.clickup.com/t/123yxub0t74), child of
[SCANNER | Start here](https://app.clickup.com/t/123yxub0t6y).


**Visual overview:** `docs/superpowers/diagrams/2026-12-14-teach-with-examples.html` (open it in a browser: the whole flow and one diagram per task, drawn with Mermaid).

## 0. Quick start for the next session

1. `git fetch && git switch feat/teach-with-examples && npm ci && npm test && npx tsc --noEmit` (14 tests, clean).
   If `tsc` complains about `.next/types/…`, delete `.next/types` (stale generated files from other branches).
2. Read §4: decisions and the two hard rules, **no token spend and no writes to shared data without asking**.
3. What's left is §6 (the first real example and the first measurement, with Louis). Nothing is half-built.
4. Sibling branches, each with its own handoff on its branch: `feat/cart-checkout-updates`
   (`docs/superpowers/handoffs/2026-12-14-cart-checkout-handoff.md`), `feat/looks-wrong-flags`
   (`docs/superpowers/handoffs/2026-12-14-looks-wrong-flags-handoff.md`).

## 1. Status in one paragraph

All 7 plan tasks are built, committed and pushed; a fresh reviewer checked the whole branch (Critical 0,
Important 5, Minor 8) and the Important findings, plus two minors raised to Important, are fixed with tests.
14 unit tests pass, `npx tsc --noEmit` is clean. **No tokens were spent and nothing was written to shared data**:
checks were unit tests, read-only requests and refusal paths. **At merge nothing changes for customers**: the
judge's request is byte-identical until a set is measured and turned on. The ticket's "Done when" (examples added
from the lab, the judge uses them, the lab shows before / after) is built but not yet exercised with real data
(§6).

## 2. Where things are

| What | Path |
|---|---|
| Specs (owner decisions at the end of each) | `docs/superpowers/specs/2026-12-14-examples-{store,judge,measure,lab-view}-design.md` |
| Plan (7 tasks) | `docs/superpowers/plans/2026-12-14-teach-with-examples.md` |
| This handoff | `docs/superpowers/handoffs/2026-12-14-teach-with-examples-handoff.md` |
| All rules (pure, no imports) | `lib/scanV2/examples.ts`: `emptySet`, `addExample`, `removeExample`, `examplesFor`, `exampleText`, `exampleBlocks`, `withExamples`, `agreement`, `shouldActivate`, `estimateCalls`, `canMeasure`, `raceTimeout`, `EXAMPLES_HEADER`, `EXAMPLES_FOOTER` |
| Storage | `lib/lab/store.ts`: `getTeachSet`, `saveTeachSet`, `listTeachSets`, `saveTeachImage`, `removeTeachImage`, `teachImageUrls`, `teachImageData` (lab bucket `teach/<checkpoint>`, crops in `teach/<checkpoint>/img/`) |
| Loader for the judge | `lib/lab/teach.ts` `loadJudgeExamples` (10-min cache per server, 3 s cap, failure = none) |
| Judge | `lib/scanV2/judge.ts` (`judge(…, { examples })`, `judgeGroup` appends `exampleBlocks`), `lib/scanV2/index.ts` (`judgeEvidence` loads them; `exceptLabId` / `exceptStore` options) |
| Lab re-judge | `app/api/lab/rejudge/route.ts` (excludes the scan's own and same-store crops) |
| Lab API | `app/api/lab/teach/route.ts` (GET list, POST add, DELETE remove), `…/teach/measure/route.ts`, `…/teach/active/route.ts` |
| Lab UI | `app/lab/[id]/ExampleCrop.tsx` ("Teach the AI" next to "Good example"), `app/lab/TeachBlock.tsx`, `app/lab/page.tsx` |
| Tests | `tests/examples.test.mjs` (14) |
| Docs | `docs/how-it-works.md` §7, `docs/checkpoints-and-testing.md`, `knowledge/CHANGELOG.md` (14 Dec entry) |

Commits (newest first): `335e0f3` review fixes · `bee2df8` docs · `1fae937` lab view · `6257922` measure/active ·
`481fe07` judge · `2fa8fc7` crop tool · `a270c2b` storage + API · `8e61918` pure rules · `576cfda` plan ·
`3b97bb9` specs · plus this handoff's commit(s).

## 3. How it flows

1. On a lab scan (`/scan/lab/<id>?key=…`), at a checkpoint where the AI and Louis's label differ (the lab home's
   mismatch list links there), Louis clicks **Teach the AI** on a screenshot, drags a box over the part that
   decides, picks the correct answer (prefilled from his label) and writes one line why (prefilled from his note).
2. The crop is shrunk in the browser (≤ 768 px, JPEG 0.8, ≤ 150 KB; the server re-checks 150 KB) and saved to
   `teach/<checkpoint>` with the lab scan, store and the AI's answer at the time. Max 3 per checkpoint. Any add or
   remove turns the set **off** and clears its measurement.
3. On the lab home, the checkpoint's row shows `examples n/3 · off|on|not measured · before → after`. Expanded:
   the examples (Remove), **Measure** → estimate (scans, calls, ≈ $) → **Run**.
4. Run: for up to 40 newest labelled scans, the checkpoint is judged twice on the saved evidence, without and with
   the examples (never the scan's own crop, never a crop from the same store), with the plain judge. Agreement with
   Louis's labels before / after is saved. The set turns **on** only if before < 90% and after > before. The run
   stops starting new scans after 240 s and saves what it measured.
5. On: real scans' main judge gets the examples for that checkpoint after the checkpoint list (header, per example
   "[example for … : correct answer FAIL, because …]" + crop, then "End of examples. Judge THIS page only…").
   Not the double check, not the lab's or report's second judge.
6. Turn off any time (all servers within 10 minutes). Turning on again needs a positive measurement.

## 4. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| Where examples live | Lab bucket only; never Airtable's "Examples" field (customers see that one) |
| Max per checkpoint | 3; a 4th is refused until one is removed |
| Crop size | ≤ 768 px longest side, ≤ 150 KB |
| Sources | Any labelled lab scan; decided flags count once the flags branch merges (they become labels) |
| Changing a set | Turns it off and clears its measurement |
| Which judge gets examples | Main judge only |
| When examples are sent | Only active sets (turned on by a measurement), max 3 |
| What "goes up" means | Before under 90% and after strictly higher |
| Measure scope | One checkpoint, ≤ 40 newest labelled scans, estimate first, run only on a second click |
| Own-crop leakage | A judged scan never sees its own crop, nor (lab re-judge and measure) a crop from the same store |
| Not measurable (added after review) | Checkpoints with a double check (`DOUBLE_CHECK`) or measured in code (`MEASURED`): production doesn't answer them with the plain judge |
| Verdict memory | Not cleared when a set turns on (≤ 24 h lag) |
| Load failure or > 3 s | No examples; the scan goes on |
| **Token usage** | **None during the build. Ask the user before anything that spends OpenRouter tokens**: a measurement is ~2 calls per labelled scan (≤ 80 calls), estimated at $0.003 per call (likely low, see §10) |
| **Shared data** | Local `.env.local` points at the **production** Supabase: don't add examples, measure or turn sets on while testing without the user's OK |
| Browser use by Claude | cmux browser only, never Google Chrome |

## 5. Production behaviour at merge

- No set exists and none can be on without a measurement, so customer scans are **unchanged at merge**.
- Every scan now calls `loadJudgeExamples` (one storage list per server every 10 minutes, capped at 3 s). With no
  sets, that's a cheap empty list.
- Once a set is on, the checkpoint's requests carry up to 3 small extra images: slightly higher cost and latency
  for that checkpoint's group.

## 6. Not done / to verify (needs writes to shared data and tokens)

- **First real example**: on a lab scan, Teach the AI on one checkpoint under 90% (writes to the lab bucket).
- **First measurement** with Louis watching the estimate (costs tokens): check before matches roughly the lab's
  figure (it's the AI's raw answer, see §10), the run finishes inside 240 s, `$` is saved, the set turns on only
  when it should.
- **A real scan after a set is on**: the judge request carries the examples (check the request size in logs).
- Visual check of "Teach the AI" and the lab home block (cmux browser).
- No PR yet. Louis merges.

## 7. Relation to the other branches

- **`feat/looks-wrong-flags`**: soft link. Flags decided in the lab become labels; those labelled scans are where
  Louis teaches from. No code depends on that branch. Both branches touch `lib/lab/store.ts` (each appends its own
  functions and one import) and `app/lab/page.tsx` (flags adds a column and a link; this adds the teaching summary
  and block): expect small merge conflicts, both sides kept.
- **`feat/cart-checkout-updates`**: independent. Both touch `lib/scanV2/index.ts` (cart: `captureGaps`; this:
  `loadJudgeExamples` in `judgeEvidence`) and `lib/lab/store.ts`: small conflicts, both sides kept.
- The ticket says flags are "subtask 5"; in ClickUp they're subtask 6.

## 8. Open items

- The cron-route security finding (routes trusting the `x-vercel-cron` header) is still unfixed; pre-existing on
  `staging`, see the flags handoff §13.
- Rotate the Airtable token whose ID appeared in a chat transcript (flags handoff §13).
- Deferred minors (§10).

## 9. Rulings made during the build

The full ledger is `.superpowers/sdd/2026-12-14-teach-with-examples/progress.md` (local, git-ignored).

- Executed natively, no worktree (dedicated branch).
- Generated `.next/types` from other branches deleted when stale.
- POST validates with `addExample` before uploading the crop (no orphan image on a refused add); full set → 409.
- Shared `crop(maxSide, quality)` in `ExampleCrop`; "Good example" keeps its old output.
- Answer prefilled only when the label is pass/fail/na; why prefilled from the note.
- No visual or save check (a save writes to shared data).
- The examples block is a pure `exampleBlocks`; the judge only calls `withExamples`.
- The lab re-judge (`judgeEvidence`) uses active examples too (it measures the judge as it runs), excluding the
  scan's own and same-store crops.
- Crop images cached per storage path in memory (bounded by ≤ 3 × checkpoints × 150 KB).
- Measure estimate uses a flat $0.003 per call (saved lab costs are per whole scan).
- Labelled scans come from `loadAllLabScans` (reads every lab scan; slow on a big lab).
- A scan without saved evidence is skipped and not counted.
- UI in `app/lab/TeachBlock.tsx`; shown only on labelled checkpoints (the accuracy list).
- Review fixes: same-store exclusion (lab only; production scans may use a store's own earlier example),
  240 s budget, no measuring of double-checked / measured checkpoints, Run disabled while working, examples end
  with the reply instruction (minor raised), 3 s load cap (minor raised).
- Reviewer's declined-to-judge items left as decided (sets on unlabelled checkpoints hidden; verdict memory;
  Louis's own why text trusted; cache memory; real cost and latency unmeasured).

## 10. Final review (fresh reviewer, whole branch)

Critical 0. Fixed in `335e0f3`: own-crop leak in the re-judge; same-store leak; the 300 s limit losing paid runs;
measuring checkpoints production answers differently; double Run; examples after the reply instruction; storage
hang stalling a scan.

**Known limit (by design, documented in the UI):** the measurement compares the AI's own answers (plain judge),
not production's final answer after measured facts, Seen-in, guards and niche rules. It can differ from the lab's
scoreboard figure.

**Deferred minors (not fixed):**
- Turning a set off reaches every server within 10 minutes (per-server cache); said on the button.
- The $0.003 per call estimate is probably low; after the first run, base it on its stored real cost.
- Uploads aren't checked to really be JPEG bytes (lab key holders only).
- Two simultaneous adds can lose one and orphan its image.
- The teach form doesn't follow a label changed after the page loaded.
- Remove has no confirmation (it silently turns an active set off).

## 11. Previews, environment and security

- Preview (branch alias, always latest): https://cxo-scanner-git-feat-teach-with-examples-cxo-studio.vercel.app/scan/run.
  Previews are public; the preview has its **own `LAB_KEY`** (the local one is refused there), see the flags
  handoff §12. The preview runs on the production Supabase too.
- Local `.env.local`: production Supabase, Airtable `API_KEY` (no `API_URL`: the code default works), OpenRouter,
  OpenAI, `LAB_KEY`, `SCAN_SELF_URL`. No Resend, Stripe, Browserbase or PageSpeed key.
- Security: lab routes behind `labAllowed`; checkpoint ids regex-checked; storage paths through `safeId`; 150 KB
  enforced on the server; teaching text is written by Louis behind the lab key and marked as examples to the AI.
