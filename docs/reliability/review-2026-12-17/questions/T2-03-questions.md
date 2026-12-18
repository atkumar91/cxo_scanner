# T2-03 · Questions · Alert email to info@cxo.studio not verified

Ticket 2 · What to do #6 / Done when C · Priority: High

**Context:** Failures now alert at once, but nobody has checked that the email arrives at info@cxo.studio and within 2 minutes.

## Questions

1. Who can open info@cxo.studio to check the 16 Dec ~18:31 IST alert for cxo-test-no-such-store-2026.com?
2. Is RESEND_API_KEY set for staging (Preview) in Vercel, and is info@ not in NO_EMAIL_TO?
3. Should staging alerts be marked "[staging]" in the subject so they are not mistaken for production?

## Needed before work can start

- Access to info@cxo.studio
- Vercel / Resend access if the email is missing

Spec: [../specs/T2-03-spec.md](../specs/T2-03-spec.md)
