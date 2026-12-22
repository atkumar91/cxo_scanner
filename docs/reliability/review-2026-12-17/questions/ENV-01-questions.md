# ENV-01 · Questions · Staging (Preview) environment variables to re-check

Ticket 4 · Dependencies · Priority: Medium

**Context:** On 14 Dec the Preview env had problems: SUPABASE_URL with pasted text, PAGESPEED_API_KEY empty, API_URL pointing to an Airtable web page, Browserbase keys unconfirmed. Staging scans work on 16–17 Dec, so SUPABASE_URL is likely fixed; the rest is unknown.

## Questions

1. Can Louis confirm in Vercel → Settings → Environment Variables (Preview and Production): PAGESPEED_API_KEY, API_URL, BROWSERBASE_API_KEY, BROWSERBASE_PROJECT_ID, LAB_KEY, RESEND_API_KEY, CRON_SECRET?
2. Is Vercel deployment protection on for previews (the audit runner would need a bypass)?

## Needed before work can start

- Vercel access (Louis)

Spec: [../specs/ENV-01-spec.md](../specs/ENV-01-spec.md)
