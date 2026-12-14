-- ============================================================================
-- Scan jobs reliability: where each scan or report job got to, and whether it was alerted on.
-- - step:       the last step the job reached (resolve, capture, pagespeed, judge, pin, checkout,
--               email, finalize); on a failed job, the step it failed at.
-- - attempts:   how many times the job was run (for "retry once").
-- - alerted_at: when the alert for this job was sent (one alert per job, ever).
-- The code works before this is run: step writes are skipped while the column is missing.
-- Run this ONCE in Supabase → SQL Editor → New query → Run. Safe to run again. No data changes.
-- ============================================================================

alter table public.scan_jobs add column if not exists step       text;
alter table public.scan_jobs add column if not exists attempts   int not null default 0;
alter table public.scan_jobs add column if not exists alerted_at timestamptz;

-- stuck and failed jobs by status and age
create index if not exists scan_jobs_status_updated_idx on public.scan_jobs (status, updated_at);
