# Handoff: weekly accuracy email

Date: 2026-12-14 · Branch: `feat/weekly-accuracy-email` (cut from `staging` at `2197b88`, **pushed to origin, no PR**;
preview, always the branch's latest build: https://cxo-scanner-git-feat-weekly-accuracy-email-cxo-studio.vercel.app/scan/run)
· ClickUp: [9 | Weekly accuracy email](https://app.clickup.com/t/123yxub0t76), child of
[SCANNER | Start here](https://app.clickup.com/t/123yxub0t6y).

**Visual overview:** `docs/superpowers/diagrams/2026-12-14-weekly-accuracy-email.html` (open it in a browser: the whole flow and one diagram per task, drawn with Mermaid).

## 0. Quick start for the next session

1. `git fetch && git switch feat/weekly-accuracy-email && npm ci && npm test && npx tsc --noEmit` (12 tests, clean).
   Stale `.next/types` errors from other branches: delete `.next/types`.
2. Read §4: decisions and the hard rules: **no email sent, no Airtable write, no token spend without asking**.
3. See the email without sending it: `GET /scan/api/lab/weekly?dry=1&key=<LAB_KEY>` on a running server.
4. What's left is §6. Sibling branches and their handoffs: `feat/cart-checkout-updates`, `feat/looks-wrong-flags`,
   `feat/teach-with-examples` (each `docs/superpowers/handoffs/2026-12-14-*-handoff.md` on its branch).

## 1. Status in one paragraph

All 5 plan tasks are built and committed; a fresh reviewer checked the whole branch (Critical 0, Important 2,
Minor 8) and both Important findings plus one raised minor are fixed with tests. 12 unit tests pass, `tsc` is
clean. **No email was sent, nothing was written to Airtable, no AI was called.** The dry run builds the real email
from live lab data (14 Dec: 3 ready, 20 to demote, Live 184 · Draft 113 · Off 8, Live accuracy 95% over 144
labelled Live checkpoints). The "Done when" (Louis receives it on a Monday and promotes in 2 clicks) happens on the
first Monday after merge.

**ClickUp subtask 8 ("When unsure, say couldn't check") was skipped**: Louis commented on 30 Nov that it is done for
the paid report and asked not to start it; the user confirmed skipping it.

## 2. Where things are

| What | Path |
|---|---|
| Specs (owner decisions at the end of each) | `docs/superpowers/specs/2026-12-14-weekly-email-{content,sending,promote}-design.md` |
| Plan (5 tasks) | `docs/superpowers/plans/2026-12-14-weekly-accuracy-email.md` |
| Report builder (pure) | `lib/lab/weekly.ts`: `weeklyReport`, `liveAccuracy`, `withLiveStatus` |
| Signed promote links | `lib/lab/promoteToken.ts`: `signPromoteToken`, `verifyPromoteToken`, `PROMOTE_TOKEN_DAYS = 8` |
| Cron route | `app/api/lab/weekly/route.ts` (`GET`, `cronOrLab`, `?dry=1`) |
| Schedule | `vercel.json` crons: `/scan/api/lab/weekly`, `0 7 * * 1` |
| Promote API (token path, card GET) | `app/api/lab/promote/route.ts` |
| Drafts page card + deep link | `app/lab/drafts/PromoteCard.tsx`, `app/lab/drafts/page.tsx` |
| Tests | `tests/weekly.test.mjs` (9), `tests/promoteToken.test.mjs` (3) |
| Docs | `docs/how-it-works.md` (§4 emails, §6 scheduled jobs), `knowledge/CHANGELOG.md` (14 Dec entry) |
| Diagram page | `docs/superpowers/diagrams/2026-12-14-weekly-accuracy-email.html` |

Commits (newest first): `5203773` review fixes · `a07d2a4` docs · `e9ffcda` promote in 2 clicks · `9b09212` cron +
dry run · `a4cf4a1` token · `6efc1cf` report · `06ef139` plan · `c15f818` specs · plus this handoff's commit(s).

## 3. How it flows

1. Monday 07:00 UTC, Vercel calls `GET /scan/api/lab/weekly` with `Authorization: Bearer <CRON_SECRET>`.
2. The route loads every lab scan → `scoreboard()` rows; overlays **today's** Airtable status per checkpoint and
   recomputes `verdictOf` (`withLiveStatus`; Off/archived dropped); counts Live/Draft (rules) and Off (one
   Airtable query).
3. `weeklyReport` → subject, text, HTML: Ready for Live (highest agreement first, Promote link each), Back to Draft
   (lowest first, "unstable" marked), Most flagged (placeholder until flags merge), Totals and pooled Live
   accuracy. Empty week: still sent, saying so. `[TEST]` prefix off production.
4. `sendEmail` to `info@cxo.studio`; failure → 502 + log (visible in the Vercel cron log).
5. Promote link: `https://cxo.studio/scan/lab/drafts?checkpoint=<id>&exp=<ms>&t=<hmac>`. Click 1 opens a card
   (title, status, agreement, stores). Click 2 "Promote to Live" → `POST /scan/api/lab/promote` with the token:
   allowed only for `action: 'live'` on that checkpoint, before `exp`, and only for a checkpoint Airtable lists as
   Live or Draft. Already Live → no button. Logged with `via: 'email link'`.
6. With the lab key in the URL, the Drafts page shows the same card on top and highlights that row.

## 4. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| When / to | Monday 07:00 UTC (08:00 Paris winter, 09:00 summer) / info@cxo.studio (`ALERT_TO`) |
| Auth | `cronOrLab` (CRON_SECRET bearer or lab key), never the `x-vercel-cron` header |
| Preview | `?dry=1` returns the email as a page, sends nothing |
| Failed send | 502 + log, no retry |
| Order | Ready → Back to Draft → Most flagged → Totals |
| Live accuracy | Pooled (Σ agree / Σ labelled) over Live checkpoints with labels |
| Empty week | Still sent, saying so |
| Back to Draft | Listed, no link (demoting stays a lab action) |
| Most flagged | Top 5 of the last 7 days; placeholder line until `feat/looks-wrong-flags` merges |
| Key in the email | Never; a signed one-checkpoint link (promote to Live only, 8 days) |
| Promote button | Does the real promotion (`/api/lab/promote` live), like the lab home's "Promote to Live"; not the Drafts page's review "Promote" decision |
| Status used | Today's Airtable status (review fix), not the status saved with old scans |
| **Sending / writing / tokens** | **Ask the user first**: a real send emails the team; Promote writes Airtable; nothing here uses AI |
| Browser use by Claude | cmux browser only, never Google Chrome |

## 5. Production behaviour at merge

- A new weekly cron: Vercel runs crons on **production** deployments only. Needs `CRON_SECRET`, `RESEND_API_KEY`,
  `LAB_KEY` (for links; without it links fall back to the plain Drafts page, which needs the key), `API_KEY`.
- The promote route gains a token path (promote to Live only) and a read-only GET; its key path is unchanged.
- The Drafts page gains the card and the deep link; unchanged otherwise.

## 6. Not done / to verify

- **First real email** (the Done-when): after merge, the first Monday; or one manual
  `GET /scan/api/lab/weekly?key=…` on production with the user's OK (it emails the team).
- **First promote from the email**: writes Airtable (Louis's own click).
- **Most flagged**: after `feat/looks-wrong-flags` merges, in `app/api/lab/weekly/route.ts` replace `flags: null`
  with the last 7 days of `flagCounts(await listFlags(), now, 7)` mapped to `{ id, title, total, undecided }` (titles
  from the rows or the rules), top 5 is done by `weeklyReport`.
- **For Louis:** all 20 "Back to Draft" lines today are flagged "unstable" (90–100% agreement but an answer that
  flipped on a re-judge: `verdictOf` treats any flip on a Live checkpoint as Back to Draft). The first emails will be
  dominated by these; the rule lives in `lib/lab/verdict.ts` and was left unchanged here.
- No PR yet. Louis merges.

## 7. Relation to the other branches

- **`feat/looks-wrong-flags`**: the "Most flagged" section waits for it (§6). Both touch nothing in common.
- **`feat/cart-checkout-updates`**: both edit `vercel.json` (cart: a function memory entry; this: a cron line):
  trivial merge.
- **`feat/teach-with-examples`**: both edit nothing in common except docs/CHANGELOG (each adds its own entry).
- The lab home has the same stale-status cause the review found (`lib/lab/scoreboard.ts` keeps the status saved
  with old scans); fixed for the email only. Worth its own small change.

## 8. Open items

- Cron-route security finding (routes trusting `x-vercel-cron`): pre-existing, see the flags handoff §13. This
  branch's route does not trust the header.
- Rotate the Airtable token whose ID appeared in a chat transcript (flags handoff §13).
- Deferred minors (§10).

## 9. Rulings made during the build

The full ledger is `.superpowers/sdd/2026-12-14-weekly-accuracy-email/progress.md` (local, git-ignored).

- Native execution, no worktree (dedicated branch); subtask 8 skipped on the user's decision.
- Off count failure → "?"; after review, Live/Draft read failure → "?" too.
- The email repeats the lab's verdicts as they are; the any-flip-is-unstable rule is unchanged (noted for Louis).
- Dry-run page shows subject and recipient above the body, marked "dry run, not sent".
- The card does the real promotion (not the Drafts page review decision).
- The card also shows on top of the Drafts page when opened with the key; the linked row is highlighted.
- Review: today's Airtable status overlaid for the email (`withLiveStatus`); `maxDuration = 120` on the promote
  route (the card's GET reads every lab scan).
- Declined-to-judge items left as they are: the unstable rule, flag counts, Vercel plan limits, `NO_EMAIL_TO`
  silently blocking info@ (existing `sendEmail` behaviour).

## 10. Final review (fresh reviewer, whole branch)

Critical 0. Fixed in `5203773`: stale checkpoint status in the email; possible timeout of the card; unread totals
shown as 0. Verified offline: forged / other-checkpoint / other-action / expired tokens refused; no key and a spoofed
`x-vercel-cron` header → 403; unknown checkpoint → 404 before any write.

**Deferred minors (not fixed):**
- A promote link stays usable for 8 days even if the checkpoint was demoted since (anyone with the email can
  re-promote it once more).
- `[TEST]` emails from a preview link to production; their tokens work only if both share `LAB_KEY`.
- The token appears in Vercel request logs (GET query string), the same exposure as `?key=`.
- On a preview **without** `LAB_KEY`, anyone could trigger a `[TEST]` email (existing `labAllowed` rule); the
  preview has its own `LAB_KEY` today.
- On the token path the logged title and score come from the request body.
- The dry-run page escapes only `<` in the subject (the subject never contains a title).
- The Drafts page "ready" group ignores flips; the email's verdict requires stable answers (pre-existing).

## 11. Previews, environment and security

- Preview: https://cxo-scanner-git-feat-weekly-accuracy-email-cxo-studio.vercel.app/scan/run (public; own `LAB_KEY`).
  Crons don't run on previews.
- Local `.env.local`: production Supabase, Airtable `API_KEY`, OpenRouter, OpenAI, `LAB_KEY`, `SCAN_SELF_URL`; **no
  `RESEND_API_KEY`** (so a local non-dry call can't send), no `CRON_SECRET`.
- Security: no lab key in emails; tokens HMAC-SHA256 over `promote:<id>:<exp>` with `LAB_KEY`, constant-time
  compare, promote-to-Live only, Live/Draft checkpoints only, 8 days; titles HTML-escaped; recipient is a constant.
