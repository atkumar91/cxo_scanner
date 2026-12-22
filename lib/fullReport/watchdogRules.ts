// Paid-order watchdog: what to do with each paid full-report order (./watchdog.ts, 5-minute cron).
// Pure: no imports, so node --test can load it directly (tests/watchdog.test.mjs).
//
// A paid order must have a finished report within 10 minutes. Two ways it doesn't:
//   - no report job at all (Stripe webhook missed and the buyer closed the tab before the thank-you page)
//   - a report job that is still not done 10 minutes after it started
// Read only towards Stripe: it never charges, refunds or changes an order.

/** How long a paid order may take to have a finished report. */
export const PAID_GRACE_MS = 10 * 60_000
/** Orders looked at: paid in this window (older ones were handled, or need a human anyway). */
export const LOOKBACK_MS = 2 * 3600_000

export type WatchSession = {
  id: string
  /** Stripe: unix seconds */
  created: number
  payment_status: string
  metadata?: Record<string, string> | null
}

export type WatchJob = { status: string; created_at: string; answers?: { watchdogAt?: string } | null } | null

export type WatchAction =
  | { kind: 'skip'; why: string }
  /** no report job: start it now (same as the webhook would), and alert */
  | { kind: 'start' }
  /** the report runs but isn't done after the grace time: alert once */
  | { kind: 'late'; minutes: number }

export const isReportOrder = (s: WatchSession) => s.payment_status === 'paid' && s.metadata?.product === 'full_report'

export function watchAction(s: WatchSession, job: WatchJob, now: number): WatchAction {
  if (!isReportOrder(s)) return { kind: 'skip', why: 'not a paid report order' }
  if (!job) return now - s.created * 1000 >= PAID_GRACE_MS ? { kind: 'start' } : { kind: 'skip', why: 'just paid' }
  // done: fine. failed: the failure already alerted (lib/scanJobs/alert)
  if (job.status === 'done' || job.status === 'failed') return { kind: 'skip', why: job.status }
  if (job.answers?.watchdogAt) return { kind: 'skip', why: 'already alerted' }
  const age = now - Date.parse(job.created_at)
  if (!Number.isFinite(age) || age < PAID_GRACE_MS) return { kind: 'skip', why: 'still in time' }
  return { kind: 'late', minutes: Math.round(age / 60_000) }
}
