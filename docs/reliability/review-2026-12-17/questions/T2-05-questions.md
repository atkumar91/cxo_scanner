# T2-05 · Questions · Retry-once and stuck-job sweeper not verified on staging

Ticket 2 · What to do #4 and #6 · Priority: Medium

**Context:** The sweeper (retry once, then fail + alert) runs only as a Vercel cron on production. Staging jobs share the database, so production's sweeper closes them with production's code. The 16 Dec staging changes (10-minute heartbeat cap) only reach the sweeper once merged to main.

## Questions

1. Is it OK to verify the retry only after the merge to main (on production), or do you want a staging cron?
2. Can we get Vercel log access to see sweeper lines ("[followups]") for staging jobs?
3. Is there a store that reliably hangs the scan, to reproduce the hung-tab case?

## Needed before work can start

- Merge to main (Louis)
- Vercel logs / CRON_SECRET

Spec: [../specs/T2-05-spec.md](../specs/T2-05-spec.md)
