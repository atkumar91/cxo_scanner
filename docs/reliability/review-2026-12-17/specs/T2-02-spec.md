# T2-02 · Spec · Tab-close test not proven

Ticket 2 · Done when B · Priority: High · Fixable: Yes (test run)

## Issue

Closing the tab mid-scan must still finish the scan and send the email. In three earlier tries the browser finished the scan itself before the tab closed, so the server takeover never ran.

## Evidence (staging, 16–17 Dec 2026)

- lib/scanJobs/takeover.ts: takeover after 30 s without heartbeat (first 2 min) or on the leave beacon + 20 s
- No staging job yet with status server → done after a tab close

## Requirements

- Close the tab within the first ~20 s of the scan (before the browser finishes)
- Job moves running → server → done
- Results email arrives

## Implementation tasks (start only after approval)

1. Start a free scan on a slow store (e.g. nuori.com) with a test email
2. Close the tab after ~15 s
3. Watch the job: status server, then done; note the times
4. Check the results email arrives; note the time

## Done when

- Job ends done after the tab closed
- Email received
- Admin page shows the run

## Dependencies

- OpenRouter approval
- Access to the test inbox

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T2-02-questions.md](../questions/T2-02-questions.md)
