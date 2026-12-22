# T2-09 · Spec · Step label can show "resolve" after the scan reached "capture"

Ticket 2 · What to do #2 · Priority: Low · Fixable: Yes (code, 2 lines)

## Issue

The scan page sends its step with the heartbeat call. When the job takes a moment to register, both step updates leave together and can arrive out of order, so the earlier step overwrites the later one.

## Evidence (staging, 16–17 Dec 2026)

- Admin page 16 Dec: icon-amsterdam.com shows step "resolve" with status done
- lib/scanJobs/client.ts step(): both calls wait on the same ready promise

## Requirements

- The stored step is always the latest one reached

## Implementation tasks (start only after approval)

1. Send only the latest step when the job is ready (drop a step that was superseded)
2. Re-scan one store and check the step on the admin page

## Done when

- icon-amsterdam-style run shows "capture"

## Dependencies

- OpenRouter approval for the check scan

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/T2-09-questions.md](../questions/T2-09-questions.md)
