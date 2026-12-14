// Paid-order watchdog (5-minute cron, app/api/followups/run): every paid full-report order has a
// finished report within 10 minutes, or info@cxo.studio hears about it once.
//   - paid, no report job (webhook missed, thank-you page never loaded): start it now, alert
//   - report job still not done 10 minutes after it started: alert with each page's status
// Read only towards Stripe: lists paid Checkout sessions, never charges or refunds.
// The rules are in ./watchdogRules, tested on their own.
import type Stripe from 'stripe'
import { stripe } from '@/lib/stripe'
import { getJobByScanId, listJobsByPrefix } from '@/lib/scanJobs/store'
import { alertPaidOrder } from '@/lib/scanJobs/alert'
import { startPaidReport } from './order'
import { LOOKBACK_MS, isReportOrder, watchAction } from './watchdogRules'

const MAX_SESSIONS = 300

/** One check. dry: only list what it would do. Returns log lines. */
export async function watchPaidOrders(opts: { dry?: boolean } = {}): Promise<string[]> {
  const now = Date.now()
  const out: string[] = []
  const sessions: Stripe.Checkout.Session[] = []
  for await (const s of stripe().checkout.sessions.list({ created: { gte: Math.floor((now - LOOKBACK_MS) / 1000) }, status: 'complete', limit: 100 })) {
    if (isReportOrder(s)) sessions.push(s)
    if (sessions.length >= MAX_SESSIONS) break
  }
  for (const s of sessions) {
    const scanId = `report_${s.id}`
    try {
      const job = await getJobByScanId(scanId)
      const action = watchAction(s, job, Date.now())
      if (action.kind === 'skip') continue
      if (opts.dry) { out.push(`order ${s.id}: would ${action.kind}`); continue }

      if (action.kind === 'start') {
        const r = await startPaidReport(s)
        if ('error' in r) { console.error('[watchdog] paid order could not start', s.id, r.error); out.push(`order ${s.id}: no report, start failed (${r.error})`); continue }
        const started = await getJobByScanId(scanId)
        if (started) await alertPaidOrder(started, {
          what: 'Paid order without a report', step: 'resolve',
          error: 'No report had started 10 minutes after payment (Stripe webhook missed and no thank-you page). The watchdog started it now.',
        })
        out.push(`order ${s.id}: no report, started + alert`)
        continue
      }

      // late: still running 10 minutes after it started
      const pages = await listJobsByPrefix(`${scanId}__`)
      await alertPaidOrder(job!, {
        what: 'Paid report not ready after 10 minutes', step: job!.step,
        error: `The report is still "${job!.status}" ${action.minutes} minutes after it started. The report sweeper keeps working on it.`,
        details: pages.length ? pages.map((p) => `${p.answers?.page || p.scan_id}: ${p.status}${p.step ? ` at ${p.step}` : ''}${p.error ? ` (${p.error})` : ''}`) : ['No page job was created yet.'],
      })
      out.push(`order ${s.id}: report late (${action.minutes} min), alert`)
    } catch (e) {
      out.push(`order ${s.id}: watchdog error ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  return out
}
