# Handoff: "This looks wrong" flags

Date: 2026-12-14 · Branch: `feat/looks-wrong-flags` (cut from `staging` at `2197b88`, **pushed to origin, no PR**;
preview (always the branch's latest build): https://cxo-scanner-git-feat-looks-wrong-flags-cxo-studio.vercel.app/scan/run) · ClickUp: [6 | "This looks wrong" button](https://app.clickup.com/t/123yxub0t73), child of
[SCANNER | Start here](https://app.clickup.com/t/123yxub0t6y).

Read this, then the plan. Everything below is also in git except the local progress ledger (§9).


**Visual overview:** `docs/superpowers/diagrams/2026-12-14-looks-wrong-flags.html` (open it in a browser: the whole flow and one diagram per task, drawn with Mermaid).

## 0. Quick start for the next session

1. `git fetch && git switch feat/looks-wrong-flags && npm ci && npm test && npx tsc --noEmit` (26 tests, clean).
2. Read §4 (decisions and the two hard rules: **no token spend and no writes to shared data without asking**).
3. What's left is §6 (end-to-end check on the preview) and the open items in §8. Nothing else is half-built.
4. The sibling branch `feat/cart-checkout-updates` has its own handoff:
   `docs/superpowers/handoffs/2026-12-14-cart-checkout-handoff.md` (on that branch).

## 1. Status in one paragraph

All 7 plan tasks are built, committed and **pushed** (Vercel preview built successfully, §12), a fresh reviewer
checked the whole branch, and its Critical and Important findings are fixed with tests, and so are 3 findings of the automated security review of the push (§13). 26 unit tests pass, `npx tsc --noEmit` is clean. **No tokens were
spent and nothing was written to shared data**: every check used unit tests and the routes' refusal paths. The
ticket's "Done when" (a flag from the results page shows in the lab within a minute, and Louis's decision changes
the accuracy table) is **not yet proven end to end**, because that needs a real scan and writes to the shared lab
bucket (§6).

## 2. Where things are

| What | Path |
|---|---|
| Specs (with owner decisions at the end of each) | `docs/superpowers/specs/2026-12-14-flags-{capture,lab-page,decision,accuracy-column}-design.md` |
| Plan (7 tasks) | `docs/superpowers/plans/2026-12-14-looks-wrong-flags.md` |
| This handoff | `docs/superpowers/handoffs/2026-12-14-looks-wrong-flags-handoff.md` |
| All flag rules (pure, no imports) | `lib/lab/flagRules.ts`: `labIdFor`, `labSourceFor`, `sourceOf`, `flagFromRow`, `mergeFlag`, `pageJobFor`, `recordFlagWith`, `labelForDecision`, `applyDecision`, `flagCounts`, `groupFlags`, `collectPages` |
| Wiring to real storage | `lib/lab/flags.ts` (`recordFlag`), `lib/lab/store.ts` (`saveFlag`, `getFlag`, `listFlags`) |
| Public flag endpoint | `app/api/flags/route.ts` (`POST /scan/api/flags {jobId, checkpoint, comment?}`) |
| Report flags | `app/api/report/feedback/route.ts` (`kind: 'wrong'` also records a flag; email unchanged) |
| The link | `app/components/FlagLink.tsx`, `app/results/page.tsx`, `app/report/page.tsx` (`FlagWrong` text) |
| Lab Flags page + APIs | `app/lab/flags/page.tsx`, `app/api/lab/flags/route.ts`, `…/images/route.ts`, `…/decide/route.ts` |
| Flags 30d on the lab list | `app/api/lab/scans/route.ts` (`flags30`), `app/lab/page.tsx` |
| Lab-save change (review fix) | `app/api/scan/route.ts` (`labSourceFor` with `jobId`) |
| Tests | `tests/flagRules.test.mjs` (26 tests) |
| Docs updated | `docs/how-it-works.md` (§3, §7), `docs/checkpoints-and-testing.md`, `knowledge/CHANGELOG.md` (14 Dec entry) |

Commits (newest first): `e7dc0d9` review fixes · `811847f` docs · `5c4ab06` Flags 30d · `f6eebdc` decide ·
`4f09eb6` Flags page · `d43d7ab` the link · `a0f402d` storage + endpoints · `84bcf5c` pure rules ·
`8d7d725` plan · `27b76ec` specs · plus this handoff commit.

## 3. How a flag flows

1. Store owner taps "This looks wrong" (results page row, or the report's button) and optionally writes a line.
2. Results page → `POST /scan/api/flags {jobId, checkpoint, comment}`. `jobId` = `?id=` or
   `localStorage.scanJobId` (set by `startScanJob`, cleared when a new scan starts). Report → its existing
   feedback call; the server finds the page job (newest finished scan of each page).
3. `recordFlagWith`: the job must be `done` with results, the checkpoint must be in them; answer and reason
   come from the stored row (never from the browser). The flag's `labId` is the lab scan `/api/scan` saved for
   that scan (`labIdFor`), stored at `flags/<labId>__<checkpoint>` in the lab bucket (versioned, 5 kept).
   Flagging the same finding again updates the comment, keeps the first date and any decision.
4. `/scan/lab/flags?key=LAB_KEY`: grouped by checkpoint, undecided first; a row opens to the scan's screenshots.
5. "AI was right" / "AI was wrong" (+ pick Pass / Fail / Not relevant when needed, + optional why) →
   `applyDecision` → a lab label on that scan (mode `review`), a note, a checkpoint decision; undo puts the
   earlier label back. `scoreboard()` counts it like any label.
6. The lab list shows "n flags (m new)" per checkpoint for the last 30 days, with "See its flags →".

## 4. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| Which rows get the link | Every shown row: fail, pass, couldn't check. Locked rows and the teaser row: none |
| Which decision saves a label | Both "AI was right" and "AI was wrong" |
| Free-scan labels in the accuracy table | Counted like any label |
| Label mode | `review` |
| Team email | Report flags keep emailing the team; free-scan flags go to the lab only |
| Customer email | Not stored on a flag, not shown in the lab |
| Flags page default | Undecided, newest first |
| Airtable | No sync of flag counts; lab only |
| Flagged checkpoints without labels | Not in the accuracy list; on the Flags page only |
| **Token usage** | **None during the build. Ask the user before anything that spends OpenRouter tokens** (scans, re-judges). Past test scans cost up to ~$0.09 each |
| **Shared data** | Local `.env.local` points at the **production** Supabase: don't write flags, labels or scans while testing without the user's OK |
| Browser use by Claude | cmux browser only, never Google Chrome |

## 5. Production behaviour change to be aware of

The review found that **background scans** (cxo.studio `/start`, the main customer path) call `/api/scan`
without an email, so they were **never saved to the lab**, and their flags would have had no screenshots and
could not be decided. Fixed by `labSourceFor`: a scan with a `jobId` is now saved as a free lab scan. Effect after
merge: **every background free scan writes its screenshots and answers to the lab bucket** (foreground free scans
already did). More storage per scan; no extra AI cost. The capture spec's §2 finding 1 was wrong on this point.

## 6. Not done / to verify (needs a real scan or writes to shared data)

- **Done when, end to end:** run one free scan (OpenRouter cost, ask first), open `/scan/results?id=<job>`, flag
  a finding, see it on `/scan/lab/flags` within a minute, decide it, see the checkpoint's labelled count move on
  `/scan/lab`. Best on a Vercel preview of this branch (push first, with the user's OK).
- The same for a report flag (needs a test report: `POST /scan/api/report/test`, which runs scans: cost).
- A background scan (from `/start`) now shows up under the lab's Free scans tab.
- Visual check of `FlagLink` on the results page and of the Flags page (cmux browser).
- Pushed; **no PR yet**. Open one against `main` (or `staging`, as the team does) once §6 passes; Louis merges.
- On the preview the lab needs the **preview's own `LAB_KEY`** (the key in local `.env.local` is refused there, §12).

## 7. Relation to `feat/cart-checkout-updates`

Independent: either can merge first. Both touch `lib/lab/store.ts` (this branch adds flag functions at the end
and an import; the other adds `checkoutGap` to `LabScan`) and `app/lab/[id]/page.tsx` (only the other branch).
Expect at most a trivial conflict in `store.ts` imports. After the cart branch merges, a flag on a "couldn't
check" row carries its plain reason sentence as the AI's reason.

## 8. Open items

- The security finding from the cart branch push (cron routes trust the `x-vercel-cron` header:
  `app/api/followups/run/route.ts`, `app/api/checkpoints/refresh/route.ts`) is still unfixed; it predates both
  branches and deserves its own small branch.
- Deferred minors (§10).

## 9. Rulings made during the build (why the code differs from the plan)

The full ledger is `.superpowers/sdd/2026-12-14-looks-wrong-flags/progress.md`, **local and git-ignored**.

- No worktree; dedicated branch, the user's dev server runs from this checkout.
- `?checkpoint=` filter applied in the lab route before `groupFlags`.
- `tests/` is new on this branch (`npm test` already existed in `package.json`).
- `recordFlagWith(deps, input)` takes storage as arguments so the public path is tested without writes.
- `listFlags` reads every folder (one read each, batches of 20); after review it pages through the listing
  (up to 5000). Past a few hundred flags the Flags page and lab home get slower: add an index file then.
- `startScanJob` already saved `scanJobId` (plan step not needed); after review it also clears it first.
- No link on the teaser row; locked rows render elsewhere.
- No visual check (needs a stored scan; a flag click writes to shared data).
- Decision logic is a pure `applyDecision`; re-deciding restores the pre-flag label first.
- `addDecision`: winner `you` for "AI was wrong", `scanner` for "AI was right"; why defaults to
  `customer flag: <comment>`.
- Lab list has no sortable columns: count on the row, link in the expanded panel.
- Final review ran before the handoff so the handoff carries its results.
- Fixing the review's Critical changes production lab saving (§5).
- Reviewer's declined-to-judge items left as they are: second-judge disagreements show as "couldn't check" on
  a flag; thank-you-upload checkpoints can't be flagged (404, the team email still goes); a `_` wildcard in
  `listJobsByPrefix` (pre-existing); server retries without an email (pre-existing, rare); visual layout.

## 10. Final review (fresh reviewer, whole branch)

Critical 1, Important 5, Minor 5. All Critical and Important fixed in `e7dc0d9`, each logic fix with a test
watched failing first (UI/client fixes checked by `tsc`):

1. Background scans weren't in the lab → flags undecidable (`labSourceFor`).
2. Report flags landed on the oldest page scan after a rescan → newest finished scan per page.
3. Test-email reports got the wrong lab id → `sourceOf` checks `report_` first.
4. A stale `scanJobId` could attach a flag to the previous scan → cleared at scan start.
5. Two quick decisions could lose a label → the Flags page sends one decision at a time.
6. Flags past 500 vanished (name-sorted listing) → `collectPages` reads every page.

**Deferred minors (not fixed):**
- Deciding forces label mode `review`, also on an existing blind label; undo doesn't restore the mode, the note
  or the checkpoint decision; the note overwrites an existing one.
- A partial failure in decide (label saved, flag not) breaks a later undo's restore.
- The decide buttons have no network-error catch (stay disabled); an undo error isn't shown.
- `POST /scan/api/flags` has no rate limit (storage is capped at 5 versions per flag; ~6 storage operations
  per call).
- Re-flagging a decided flag updates its comment but it stays out of the Undecided view.

## 11. Local setup reminders

Node 24, `npm ci`, `npm run dev` → http://localhost:3000/scan/run. `.env.local` holds Supabase (production),
Airtable `API_KEY`, OpenRouter, OpenAI, `LAB_KEY`, `SCAN_SELF_URL`. Lab pages need `?key=LAB_KEY`. Checks:
`npm test`, `npx tsc --noEmit` (`npm run lint` is not configured). If `tsc` complains about
`.next/types/app/api/lab/capture`, that's a stale generated file from the cart branch: delete it.

## 12. Previews and environment (checked 2026-12-14, read-only, no tokens)

| Branch | Head | Vercel preview |
|---|---|---|
| `feat/looks-wrong-flags` | latest push | https://cxo-scanner-git-feat-looks-wrong-flags-cxo-studio.vercel.app/scan/run |
| `feat/cart-checkout-updates` | latest push (`92b1736`) | https://cxo-scanner-git-feat-cart-checkout-updates-cxo-studio.vercel.app/scan/run |

These branch addresses follow the branch's newest build. A single build's own address comes from
`gh api repos/cxostudio/cxo_scanner/deployments?sha=<commit>` → `/deployments/<id>/statuses` (`environment_url`).

What was checked on the flags preview (all GET or refused requests, nothing written):
- Pages are public: no Vercel login wall (`/scan/run` → 200).
- Airtable works: `/scan/api/conversion-checkpoints?pageType=product` → 125 rules of 297. So the broken
  `API_URL` seen in the preview env export (cart handoff §6) does not break the deployed preview.
- Supabase reads work: `POST /scan/api/flags` with an unknown job → 404 (a broken database gives 500).
- **`LAB_KEY` differs on the preview:** the key in local `.env.local` gets 403 on `/scan/api/lab/flags`. Use the
  preview's own `LAB_KEY` from Vercel (Preview environment), or ask Louis.
- Not checked: PageSpeed and Browserbase on the preview (they only run inside a scan: cost).

Local environment (`.env.local`, git-ignored) and its history:
- Values came from a Vercel **preview** env export (`~/Downloads/envs.md`, since deleted). Several were malformed
  there (pasted comments, `SUPABASE_URL` ending in `/rest/v1/`, `API_URL` = the Airtable web link) and were
  cleaned locally; `API_URL` was removed (the code default works). `PAGESPEED_API_KEY` had no value at all.
  Louis should still check these in Vercel, Preview and Production (the deployed preview works, so the export
  itself may have been the problem).
- Local points at the **production** Supabase. Resend, Stripe and Browserbase keys are not set locally.

## 13. Security notes

**Fixed on this branch after the automated security review of the push (`6247ed3`):**
- Flags now take answer, reason, title and page URL from the **lab scan the server saved** (`getLabScan` in
  `recordFlagWith`), never from the job: a job's results and URL can be posted by the browser
  (`/api/scan/job/:id/done`). No lab scan, or the checkpoint not in it → 404, nothing written.
- Stored XSS: only http(s) links are stored (`safeHttpUrl`) and rendered on the Flags page (a `javascript:` URL
  would have run in Louis's lab session, where the lab key is in the address).
- The customer's comment is no longer copied into the lab's decision notes (they feed the AI rule rewrites:
  untrusted text there was a prompt-injection path). The default note is `customer flag`.
- `POST /scan/api/scan/job` refuses `scanId`s starting with `report_` (paid-report jobs are server-made; their
  ids decide where flags land).
- Second review round (`c59c3d0`): a browser-chosen `scanId` with a test email became a lab id as is, so a flag
  could land on another scan's lab copy. Now the lab scan's `scanRef` (the job scan id `/api/scan` saved it for)
  must equal the job's `scan_id`; else 404. Residual: lab scans saved before `scanRef` existed (old test scans
  only) can't be checked; the worst case there is a comment on one of Louis's own test scans.
- Still possible by design: a visitor can flag their **own** scan with any comment (answers stay the server's).
- The `test` source is still decided by the email on the job (a self-declared `+test` address), as the rest of
  the scanner does (`isTestEmail`): it only changes which lab tab a scan goes to.


- **Cron routes trust a header anyone can send** (`x-vercel-cron: 1`): `app/api/followups/run/route.ts`
  (follow-up emails, stuck-scan sweep, paid-order watch, and it returns a detailed log) and
  `app/api/checkpoints/refresh/route.ts`. Pre-existing on `staging`, flagged by the automated security review
  on the first push. Fix on its own branch: require `Authorization: Bearer <CRON_SECRET>` (Vercel crons send it
  when `CRON_SECRET` is set), refuse when it isn't configured, stop returning the log.
- **Rotate the Airtable token:** during setup, short key prefixes and a 17-character part of an Airtable token
  ID were printed in a chat transcript (not the secret half). Rotating that token is advised.
- `POST /scan/api/flags` is public and has no rate limit (deferred minor, §10).

