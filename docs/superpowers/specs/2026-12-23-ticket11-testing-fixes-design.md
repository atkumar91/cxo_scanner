# Ticket 11: fixes from Louis's production tests of 22 Dec

Ticket: "11 | Testing" (ClickUp, subtask of "SCANNER | Start here"). Louis ran 8 stores on production after the
22 Dec push and listed what went wrong.
Date: 2026-12-23. Branch: `staging` (Louis merges to `main`).
Cost of the work below: $0 until the re-test step (section 5), which needs approval (OpenRouter, maybe Browserbase).

## 1. Why

| Test | Store | What Louis saw on production |
| --- | --- | --- |
| 1 | theoodie.com | Homepage URL submitted: the scan did not run. Also asks if the announcement-bar fail is right |
| 2 | hang-eleven.com | Slow page load; on mobile a menu covered the add-to-cart button, which failed checkpoint 1 |
| 3 | cabaia.com/en-nl | OK |
| 4 | truff.com | OK |
| 5 | cuyana.com | OK |
| 6 | loopearplugs.com | Desktop picture on the results page cannot be scrolled; mobile picture is the desktop page in a phone |
| 7 | scuffers.com | Scan never finished, twice |
| 8 | coldcultureworldwide.com | Results slow to appear; desktop picture shows the first screen only, no scroll |

Goal: every store above gives a finished scan, and the results page shows the whole product page on desktop and
on mobile (or no picture, never a wrong one).

## 2. Status on 23 Dec

| # | Problem | Status | Commit |
| --- | --- | --- | --- |
| 1a | Homepage URL → no scan (Oodie) | Fix on staging, not re-tested | `968137d` resolver skips template placeholders |
| 1b | Announcement-bar fail (Oodie) | Open: question for Louis, see section 6 | — |
| 2a | Mobile menu over the add-to-cart button (Hang Eleven) | Fix on staging, not re-tested | `d0ecc2e` closed mobile menus stay closed |
| 2b | Slow page load (Hang Eleven) | Open | — |
| 7 | Scan never finishes (Scuffers) | Likely fix on staging, not re-tested | `afbf3cb` browser crash recovery |
| 6a | Desktop picture not scrollable (Loop) | Open: first fix `5ff6dfe` was reverted in `0baaad3` | — |
| 6b | Mobile picture = desktop page (Loop) | Open: same reverted commit | — |
| 8a | Desktop picture = first screen only (Cold Culture) | Cause found, fix in progress (section 3.1) | — |
| 8b | Results slow to appear (Cold Culture) | Open | — |

Nothing is on production yet: `main` has none of the Ticket 11 commits.

## 3. Changes

### 3.1 Full-page picture blocked by a bot check (8a) — `app/api/locate/route.ts`

How the results page gets its pictures: `/api/locate` opens the product page again, takes a full-page picture
and pins the findings on it. When that call fails or is still loading, `app/results/page.tsx` (line ~355) shows
the scan's first-screen preview instead, which cannot be scrolled.

Found on 23 Dec (local run, dummy OpenRouter key, $0): on Cold Culture `/api/locate` gets
"Quick security check / Verify you are human". It measures a 900 px page with 2 elements.

What triggers the check, tested one setting at a time on the same product page:

| Browser setup | Result |
| --- | --- |
| Browser's own user agent, no override | Real page, 6223 px |
| Extra launch flags, or `Accept-Language` header | Real page |
| `setUserAgent` Chrome 120 Windows (what `/api/locate` uses) | Bot check |
| `setUserAgent` Chrome 126 Mac (what the scan uses) | Bot check |
| `setUserAgent` with the browser's real version (Chrome 146) | Bot check |

So any user-agent override is caught, likely because the browser's client hints (`sec-ch-ua`) no longer match.

Planned change:
- Desktop: no `setUserAgent` (or set it with matching `userAgentMetadata`). Mobile keeps its phone user agent;
  check whether it is caught too.
- Bot check still there after loading: wait up to 12 s for it to clear, load once more, then answer
  `502 { reason: 'bot-wall' }`. Never pin findings on a bot check. (Already written, uncommitted.)
- `walled()` in `lib/scanV2/capture.ts` is exported so the route reuses the scan's own bot-check test.

To check: the scan itself uses a Mac Chrome 126 user agent and got through on Cold Culture in production. Find out
why (other headers, Vercel IP, Browserbase) before changing the scan's user agent. This spec does not change the scan.

### 3.2 Loop Earplugs pictures (6a, 6b) — `app/api/locate/route.ts`, `app/results/page.tsx`

The reverted commit had two parts:
- Locate: retry in a fresh tab when the store reloads mid-work ("Attempted to use detached Frame").
- Results page: a mobile preview equal to the desktop picture is dropped (no picture beats a wrong one).

Next step: find out why it was reverted (ask the author / Louis), then bring back the parts that are safe, one
commit each. Check first whether 3.1 already fixes Loop (same symptom: locate failing → preview fallback).

### 3.3 Slow results (2b, 8b)

Not investigated yet. First measure where the time goes on Hang Eleven and Cold Culture: scan capture time vs
`/api/locate` time (Cold Culture's page never reaches network idle; `/api/locate` took ~28 s with the bot check).
No change until the numbers are in this spec.

### 3.4 Scuffers (7)

`afbf3cb` adds browser crash recovery. Verify with a capture-only lab run before the paid re-test.

## 4. Tests

- `npx tsc --noEmit` clean.
- All existing tests pass (`tests/*.test.mjs`).
- Local `/api/locate?debug=1` with a dummy OpenRouter key ($0): Cold Culture desktop height > 900 px and more than
  2 elements; same for The Oodie, Cuyana, Loop Earplugs (no regression).
- Capture-only lab run on staging (`?browserbase=0`, no AI) for Scuffers and Hang Eleven.

## 5. Re-test on staging (needs approval)

Visible scans on the staging scan page, two at a time: The Oodie, Hang Eleven, Scuffers, Loop Earplugs,
Cold Culture. Each scan and each results page spends OpenRouter credit; checkout may use Browserbase.
Results go in section 7 and in the ClickUp ticket.

## 6. Questions for Louis

1. Announcement bar (1b): should a store with no announcement bar fail that checkpoint, or answer "not relevant"?
2. Why was `5ff6dfe` reverted?
3. Ok to ship 3.1 for the results page only, before the scan's user agent is looked at?

## 7. Results

To fill in after section 5.
