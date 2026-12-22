# T4-01 · Questions · 20-store cart and checkout audit never run

Ticket 4 · What to do #1–2 / Done when · Priority: High

**Context:** The audit runner and the capture-only route are merged into staging, but no store has been run. This is the only way to measure "at least 18 of 20".

## Questions

1. Can you put LAB_KEY in .env.local yourself (not in chat) so the audit can run against staging?
2. The audit uses no OpenRouter and writes nothing to Supabase, but opens 20 Browserbase sessions and adds one item to each store's cart (never orders): approved?
3. Are the Browserbase keys set for staging (Preview)?

## Needed before work can start

- LAB_KEY
- Browserbase keys on staging
- Approval for 20 Browserbase sessions

Spec: [../specs/T4-01-spec.md](../specs/T4-01-spec.md)
