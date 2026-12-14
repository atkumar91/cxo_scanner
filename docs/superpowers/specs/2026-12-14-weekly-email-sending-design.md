# Weekly accuracy email: the Monday cron — design

Status: approved for planning (owner defaults, 2026-12-14) · Date: 2026-12-14 · Branch: `feat/weekly-accuracy-email`
· ClickUp: [9](https://app.clickup.com/t/123yxub0t76), item 1 (the cron) · Depends on: content spec.

## 1. Intent

Every Monday morning a Vercel cron builds the report from the lab and Airtable and emails it to info@cxo.studio.
The same route, with `?dry=1`, returns the email as a page instead of sending it, for review.

## 2. Findings

- Crons live in `vercel.json` (`crons`); Vercel calls them with `Authorization: Bearer <CRON_SECRET>` when
  `CRON_SECRET` is set. The lab already has `cronOrLab(req)` (`lib/lab/cronAuth.ts`): that bearer, or the lab key.
  It does not trust the `x-vercel-cron` header (the pre-existing cron routes that do are a known security issue,
  out of scope here).
- `sendEmail` (`lib/email/send.ts`) needs `RESEND_API_KEY`; without it returns `{ sent: false }`. Team address:
  `ALERT_TO = 'info@cxo.studio'` (`lib/scanJobs/alertCore.ts:4`). Test alerts get a `[TEST]` prefix off production
  (`isTestAlert`).
- Vercel crons run in UTC; Vercel runs crons on production deployments only.

## 3. Design

- `GET /scan/api/lab/weekly` (crons call GET), `cronOrLab` → 403 otherwise. `maxDuration = 300`.
- Steps: `scoreboard(await loadAllLabScans())` → rows; Airtable totals (Live/Draft from the cached rules' records,
  Off via one `fetchAllRecordsForFormula` count); flags → `null` on this branch; `weeklyReport(…)`.
- `?dry=1` → returns `html` as a page (`text/html`), sends nothing. Default (cron) → `sendEmail({ to: ALERT_TO, … })`,
  returns `{ sent, counts }`; a failed send logs and returns 502 (Vercel shows it in the cron log).
- `vercel.json`: `{ "path": "/scan/api/lab/weekly", "schedule": "0 7 * * 1" }` (Monday 07:00 UTC = 08:00 Paris in
  winter, 09:00 in summer).
- `test` flag: `process.env.VERCEL_ENV !== 'production'` → `[TEST]` prefix.

## 4. How we know it works

- `npx tsc --noEmit`; locally `GET /scan/api/lab/weekly` without key → 403; with key and `?dry=1` → the email as
  HTML, reviewed in the cmux browser (reads the lab and Airtable; sends nothing; no AI).
- The real send is not run locally (no Resend key here, and it emails the team): first real Monday after merge, or
  one manual call on the preview with the user's OK.

## 5. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| When | Monday 07:00 UTC |
| To | info@cxo.studio (the team alert address) |
| Auth | `cronOrLab` (CRON_SECRET bearer or lab key), never the `x-vercel-cron` header |
| Preview | `?dry=1` returns the email as a page, sends nothing |
| Failed send | 502 + log (visible in Vercel's cron log); no retry |
