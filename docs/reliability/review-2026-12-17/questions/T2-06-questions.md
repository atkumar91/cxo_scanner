# T2-06 · Questions · Paid order with no report after 10 minutes: watchdog not verified

Ticket 2 · What to do #6 · Priority: High

**Context:** The watchdog alerts info@ when a paid order has no finished report 10 minutes after payment. It has never been seen working. A real payment must not be made to test it.

## Questions

1. How do you want it tested without a payment: Stripe test mode on staging, or a unit/dry-run check only?
2. Are Stripe test keys set on staging (Preview)?
3. Who should receive the paid-order alert besides info@?

## Needed before work can start

- Stripe test mode on staging (owner)
- Owner places any test order

Spec: [../specs/T2-06-spec.md](../specs/T2-06-spec.md)
