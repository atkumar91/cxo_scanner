# T2-01 · Questions · Full report not run on 30–50 stores with the new code

Ticket 2 · What to do #1 / Done when A · Priority: High

**Context:** The ticket asks for the free scan and the full report on 30–50 stores. Free scans were run on 49 stores on 16 Dec. Full reports were last run on 24 Nov (32 stores), before the reliability and cart/checkout changes.

## Questions

1. Do you approve running full reports on staging? A full report judges 3+ pages, so it costs much more than a free scan (~$0.06–0.09): how many stores, and what budget?
2. Which stores: the same 50 as the free-scan run, or the 20 Ticket 4 stores?
3. Should reports be started with POST /api/report/test (quiet: true, no customer email) as the earlier plan says?
4. Who tops up OpenRouter credit if the run needs more than what is left?

## Needed before work can start

- OpenRouter approval and credit
- Supabase approval (writes report jobs)
- Browserbase keys on staging

Spec: [../specs/T2-01-spec.md](../specs/T2-01-spec.md)
