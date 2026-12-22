# T2-09 · Questions · Step label can show "resolve" after the scan reached "capture"

Ticket 2 · What to do #2 · Priority: Low

**Context:** The scan page sends its step with the heartbeat call. When the job takes a moment to register, both step updates leave together and can arrive out of order, so the earlier step overwrites the later one.

## Questions

1. Fix now or with the next batch of changes?

## Needed before work can start

- OpenRouter approval for the check scan

Spec: [../specs/T2-09-spec.md](../specs/T2-09-spec.md)
