# Weekly Accuracy Email Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every Monday at 07:00 UTC, info@cxo.studio gets one email listing what to promote, what to demote, the
most flagged checkpoints and the totals; each "Promote" link opens the Drafts page on that checkpoint and one more
click promotes it, without the lab key ever being in the email.

**Architecture:** A pure report builder (`lib/lab/weekly.ts`) turns the scoreboard rows, Airtable totals and
(later) flag counts into subject, text and HTML. A pure token module (`lib/lab/promoteToken.ts`, Node `crypto`)
signs one-checkpoint promote links. `GET /scan/api/lab/weekly` (cron or lab key) builds and sends it, or returns it
as a page with `?dry=1`. The promote route and the Drafts page accept the token for that one checkpoint.

**Tech Stack:** Next.js 14.2.5 (basePath `/scan`), TypeScript 5.5, Vercel crons, Resend (`sendEmail`), Airtable
REST, Node 24 test runner.

**Specs:**
- `docs/superpowers/specs/2026-12-14-weekly-email-content-design.md`
- `docs/superpowers/specs/2026-12-14-weekly-email-sending-design.md`
- `docs/superpowers/specs/2026-12-14-weekly-email-promote-design.md`

## Global Constraints

- Branch `feat/weekly-accuracy-email` (from `staging` at `2197b88`). Commit per task locally; push at the end with
  the handoff (same flow as the earlier branches).
- **No token usage** (nothing here calls AI). **No email is sent during the build** (no Resend key locally; the
  cron would email the team). **No writes to Airtable or the lab bucket during verification**: dry-run and refusal
  paths only.
- No new dependencies. `lib/lab/weekly.ts`: no imports. `lib/lab/promoteToken.ts`: only `crypto`.
- Owner decisions (2026-12-14): Monday 07:00 UTC; to `info@cxo.studio` (`ALERT_TO`); auth `cronOrLab` only;
  `?dry=1` preview; failed send → 502 + log; pooled Live accuracy; empty week still sent; Back to Draft listed
  without link; top 5 flagged, last 7 days, placeholder until flags merge; order Ready → Back to Draft → Flagged
  → Totals; never the key in an email; token = promote that checkpoint to Live only, 8 days; already Live → no
  button; `[TEST]` subject prefix off production.
- `npx tsc --noEmit` and `npm test` pass after every task. Browser checks: cmux browser only.

## Review Focus

1. A promote token used for another checkpoint, with a changed expiry, after expiry, or when `LAB_KEY` is
   unset → refused. Test in Task 2.
2. A token request asking for any action other than `live` → refused even with a valid token. Test in Task 4
   (route check, no write).
3. A checkpoint title containing `<` or `&` → escaped in the HTML email. Test in Task 1.
4. A week with nothing to promote or demote → the email still goes out and says so. Test in Task 1.
5. The cron called without the bearer and without the key (anyone on the internet) → 403, no email. Check in Task 3.

---

### Task 1: Report builder (`lib/lab/weekly.ts`)

**Files:** Create `lib/lab/weekly.ts`, `tests/weekly.test.mjs`

**Interfaces (Produces):** `WeeklyRow`, `WeeklyInput`, `weeklyReport(input) → { subject, text, html, counts: { ready, demote, flagged } }`
as in the content spec §3; also `liveAccuracy(rows) → { rate: number | null; checkpoints: number }`.

- [ ] **Step 1: Failing tests:**
  - Ready list sorted by agreement desc, only `verdict === 'ready'`; line text `"<title> — 94% on 7 stores"`; each
    has the `promoteLink(row)` href in the HTML and the URL in the text.
  - Back to Draft sorted by agreement asc, only `verdict === 'demote'`; `" · unstable"` when `flips > 0`; no link.
  - `liveAccuracy`: pooled over `status === 'Live'` rows with `labelled > 0`: rows 9/10 and 1/2 → rate 10/12;
    none → `{ rate: null, checkpoints: 0 }`.
  - Flags: `null` → text contains "Flag counts start once the flags feature is merged."; 7 entries → 5 shown,
    highest `total` first.
  - Subject: `Scanner accuracy · week of 14 Dec · 2 ready, 1 to demote`; `test: true` → `[TEST] ` prefix; empty
    week → `… · nothing to promote or demote` and the body says "Nothing to promote or demote this week."
  - Title `A <b>&</b>` appears escaped in `html` (`A &lt;b&gt;&amp;&lt;/b&gt;`).
- [ ] **Step 2:** `npm test` → FAIL (module missing).
- [ ] **Step 3:** Implement (HTML: simple sections with `<h2>`, `<ul>`, inline styles only, like the team alerts).
- [ ] **Step 4:** `npm test`, `npx tsc --noEmit` → pass.
- [ ] **Step 5: Commit** `"Weekly accuracy email: the report (ready, back to draft, flagged, totals)"`.

### Task 2: Promote token (`lib/lab/promoteToken.ts`)

**Files:** Create `lib/lab/promoteToken.ts`, `tests/promoteToken.test.mjs`

**Interfaces (Produces):** `signPromoteToken(checkpoint: string, exp: number, key: string | undefined): string | null`;
`verifyPromoteToken(checkpoint: string, exp: number, token: string, key: string | undefined, now: number): boolean`;
`PROMOTE_TOKEN_DAYS = 8`.

- [ ] **Step 1: Failing tests:** sign + verify → true; other checkpoint, `exp + 1`, `now > exp`, other key, `key`
  undefined (sign → null, verify → false), malformed token (`'x'`) → false.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** HMAC-SHA256 over `promote:<checkpoint>:<exp>`, base64url; `timingSafeEqual` on equal-length
  buffers (unequal length → false).
- [ ] **Step 4:** tests + tsc pass. **Step 5: Commit** `"Weekly email: signed one-checkpoint promote links"`.

### Task 3: The Monday cron (`GET /scan/api/lab/weekly`)

**Files:** Create `app/api/lab/weekly/route.ts`; Modify `vercel.json` (crons)

**Interfaces:** Consumes `weeklyReport`, `signPromoteToken`, `scoreboard`, `loadAllLabScans`,
`getConversionCheckpointRules`, `fetchAllRecordsForFormula`, `getListRecordsBaseUrl`, `sendEmail`, `ALERT_TO`, `cronOrLab`.

- [ ] **Step 1:** Route: `cronOrLab` → 403. Rows: `scoreboard(await loadAllLabScans()).rows`. Totals: Live/Draft
  counted from the rules' records (`fields['Scanner status']`), Off from one
  `fetchAllRecordsForFormula(base, API_KEY, "AND(NOT({Archived}), {Scanner status}='Off')")` (failure → `off: null`
  shown as "?"). Flags: `null`. `promoteLink` = `https://cxo.studio/scan/lab/drafts?checkpoint=<id>&exp=<exp>&t=<token>`
  (exp = now + 8 days; no `LAB_KEY` → plain `…/drafts?checkpoint=<id>`). `test = VERCEL_ENV !== 'production'`.
  `?dry=1` → `new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })`. Else `sendEmail`
  to `ALERT_TO`; not sent → 502 `{ sent: false, error }`; sent → `{ sent: true, counts }`. `maxDuration = 300`.
- [ ] **Step 2:** `vercel.json` crons: add `{ "path": "/scan/api/lab/weekly", "schedule": "0 7 * * 1" }`.
- [ ] **Step 3: Verify (no send, no writes):** `npx tsc --noEmit`; locally GET without key → 403 (Review Focus 5);
  `?dry=1&key=…` → 200 HTML; open it in the cmux browser and screenshot.
- [ ] **Step 4: Commit** `"Weekly email: Monday cron, dry-run preview"`.

### Task 4: Promote from the email (Drafts page + promote API)

**Files:** Modify `app/api/lab/promote/route.ts` (add GET, token path in POST), `app/lab/drafts/page.tsx`

**Interfaces:** Consumes `verifyPromoteToken`, `getConversionCheckpointRules`, `scoreboard`/`loadAllLabScans`.
Produces `GET /scan/api/lab/promote?checkpoint=&exp=&t=` → `{ id, title, status, labelled, agree }` (403 bad token,
404 unknown checkpoint); POST accepts `{ id, action: 'live', exp, t }` without a key.

- [ ] **Step 1:** POST: when `labAllowed` fails, allow only if `action === 'live'` and
  `verifyPromoteToken(id, exp, t, LAB_KEY, Date.now())`, else 403 (Review Focus 2). Token path: the id must be one
  of the Airtable rules' records (404 otherwise, before any write); log `via: 'email link'`.
- [ ] **Step 2:** GET (token only): title and status from the rules' records; agreement and stores from the
  scoreboard row (absent → 0/0).
- [ ] **Step 3:** Drafts page: with a key and `?checkpoint=`, scroll to that row and highlight it (row gets
  `id={it.id}`); without a key but with `checkpoint`, `exp`, `t`: render only a card (title, status, "94% on 7
  stores", **Promote to Live** button; already Live → "Already Live", no button; error/expired → "This link has
  expired or is not valid: open the lab with your key.").
- [ ] **Step 4: Verify (no writes):** tsc; locally GET with a forged token → 403; POST with a forged token → 403;
  POST with a valid token (signed locally with the local `LAB_KEY`) but `action: 'draft'` → 403; valid token for
  `recAAAAAAAAAAAAAA` → 404 (no Airtable write). The card for that 404 case in the cmux browser.
- [ ] **Step 5: Commit** `"Weekly email: Promote from the email in two clicks (signed link, Drafts page card)"`.

### Task 5: Review, docs, handoff, diagram page, push

- [ ] **Step 1:** Fresh whole-branch review (no sends, no writes); fix Critical/Important test-first.
- [ ] **Step 2:** `docs/how-it-works.md` (§4 emails table, §6 scheduled jobs, §7 lab), `knowledge/CHANGELOG.md`.
- [ ] **Step 3:** Handoff `docs/superpowers/handoffs/2026-12-14-weekly-accuracy-email-handoff.md` in the shape of
  the earlier handoffs (quick start, status, files, flow, decisions incl. no-send/no-token rules, production
  effect, not done, relation to other branches incl. wiring flags after merge, rulings, review, deferred minors,
  preview/env/security, subtask 8 skipped on Louis's comment).
- [ ] **Step 4:** Diagram page `docs/superpowers/diagrams/2026-12-14-weekly-accuracy-email.html` (same builder style
  as the other branches), link from the handoff.
- [ ] **Step 5:** Commit; push the branch; record the preview address; open the diagram page and the dry-run email
  in the cmux browser for review.
