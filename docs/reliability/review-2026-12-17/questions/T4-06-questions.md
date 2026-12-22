# T4-06 · Questions · Order/payment guard not checked live

Ticket 4 · What to do #5 · Priority: High

**Context:** Never placing an order is covered by unit tests, but the guard has not been watched on a real checkout. The reviewer also asked to confirm shipping rates still load and Browserbase captcha solving still works with the guard on.

## Questions

1. Can someone give read access to Vercel logs for the audit run?
2. Should a guard hit alert the team or only log (open question O7)?

## Needed before work can start

- T4-01
- Vercel logs

Spec: [../specs/T4-06-spec.md](../specs/T4-06-spec.md)
