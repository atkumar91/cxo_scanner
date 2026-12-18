# ENV-01 · Spec · Staging (Preview) environment variables to re-check

Ticket 4 · Dependencies · Priority: Medium · Fixable: No (Vercel access)

## Issue

On 14 Dec the Preview env had problems: SUPABASE_URL with pasted text, PAGESPEED_API_KEY empty, API_URL pointing to an Airtable web page, Browserbase keys unconfirmed. Staging scans work on 16–17 Dec, so SUPABASE_URL is likely fixed; the rest is unknown.

## Evidence (staging, 16–17 Dec 2026)

- Handoff 14 Dec §6
- Staging scans 16 Dec ended done

## Requirements

- All keys the scans, reports, alerts and audit need are set on staging

## Implementation tasks (start only after approval)

1. Louis checks and fixes the values
2. Re-run one free scan and look for "PageSpeed" in the results

## Done when

- Each variable confirmed

## Dependencies

- Vercel access (Louis)

Rules for every task: staging only, no push or merge without approval (merges are Louis's), ask before OpenRouter use or Supabase writes, never place an order, type payment details or pay.

Questions: [../questions/ENV-01-questions.md](../questions/ENV-01-questions.md)
