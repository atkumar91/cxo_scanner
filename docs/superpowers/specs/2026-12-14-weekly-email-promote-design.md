# Weekly accuracy email: promote in 2 clicks — design

Status: approved for planning (owner defaults, 2026-12-14) · Date: 2026-12-14 · Branch: `feat/weekly-accuracy-email`
· ClickUp: [9](https://app.clickup.com/t/123yxub0t76), item 2 · Depends on: content spec (`promoteLink`).

> 2. The promote link opens the lab Drafts page on that checkpoint. Louis clicks Promote; nothing goes Live
>    automatically.
>
> Done when: Louis receives the first email on a Monday and can promote from it in 2 clicks.

## 1. Intent

Click 1: the email link opens `/scan/lab/drafts` focused on that checkpoint. Click 2: "Promote to Live". The
lab key is never written into an email.

## 2. Findings

- Lab pages and APIs need `?key=LAB_KEY` (`labAllowed`); without it the Drafts page shows nothing.
- The team alert emails deliberately don't include the key ("Admin jobs page (add ?key=LAB_KEY)",
  `lib/scanJobs/alertCore.ts:93`): the inbox is shared, the key opens customer data.
- Promoting = `POST /scan/api/lab/promote?key=` `{ id, action: 'live' }` (`app/api/lab/promote/route.ts`), which
  writes "Scanner status" in Airtable and logs it (`logPromotion`).
- The Drafts page groups checkpoints (Ready to promote, …) and has no deep link today.

## 3. Design

- **Signed promote token** (`lib/lab/promoteToken.ts`, Node `crypto` only): `token = base64url(HMAC-SHA256(LAB_KEY,
  "promote:<checkpoint>:<exp>"))`, `exp` = send time + 8 days (until the next email, plus a day). It allows exactly one
  thing: promoting that checkpoint to Live before `exp`. `verifyPromoteToken(checkpoint, exp, token, key, now)` uses
  a constant-time compare. No `LAB_KEY` set → no token (links fall back to the plain Drafts page).
- **Link**: `https://cxo.studio/scan/lab/drafts?checkpoint=<id>&exp=<exp>&t=<token>`.
- **Drafts page**:
  - With `?key=` (Louis already in the lab): as today, plus scroll to and highlight `?checkpoint=`.
  - Without a key but with `checkpoint`, `exp`, `t`: a single card: the checkpoint title and its numbers (from
    `GET /scan/api/lab/promote?checkpoint=&exp=&t=`, token-checked, read-only: title, status, agreement, stores),
    and one **Promote to Live** button. Expired or wrong token: "This link has expired: open the lab with your key."
- **Promote API**: `POST /scan/api/lab/promote` also accepts `{ id, action: 'live', exp, t }` without a key when the
  token verifies for that `id`; any other action or id still needs the key. Logged with `via: 'email link'`.
- A checkpoint already Live: the card says so and the button is hidden (no-op).

## 4. How we know it works

- `tests/promoteToken.test.mjs`: valid token verifies; another checkpoint, a changed `exp`, an expired `exp`, a
  wrong key, an empty key → refused.
- Locally (no writes): the token GET with a forged token → 403; POST promote with a forged token → 403; with a
  valid token for a made-up checkpoint id → 404 before any Airtable write. A real promote writes Airtable: not run
  during the build (handoff).

## 5. Owner decisions (2026-12-14, defaults accepted)

| Topic | Decision |
|---|---|
| Key in the email | Never; a signed one-checkpoint token instead |
| Token power | Promote that checkpoint to Live, nothing else |
| Token lifetime | 8 days |
| Link target | `cxo.studio/scan/lab/drafts?checkpoint=…` (the Drafts page, as the ticket says) |
| Already Live | Card says so, no button |
