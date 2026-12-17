// Alert the team (info@cxo.studio) when a scan or report job fails: store, step, error. Once per job.
// The email and the once-only rule live in ./alertCore (pure, tested); this file wires in Supabase and Resend.
import { sendEmail } from '@/lib/email/send'
import { claimWatchdogAlert, failJob, markAlerted, type ScanJob } from './store'
import type { JobStep } from './steps'
import { makeAlerter } from './alertCore'

export { ALERT_TO, alertTo, tagSubject } from './alertCore'

const alerter = makeAlerter({
  markAlerted,
  send: (msg) => sendEmail(msg),
  log: (m) => console.error(m),
  now: () => Date.now(),
})

/**
 * Email info@cxo.studio that `job` failed at `step` with `error` (plus optional detail lines).
 * Call it on the final failure only (after the retry). Sends once per job, never throws.
 * Outbound prospect scans (our own, no customer) never alert.
 */
export async function alertFailure(job: ScanJob, input: { step?: JobStep | null; error: string; details?: string[]; what?: string }): Promise<boolean> {
  if (job.answers?.prospect) return false
  return alerter(job, input)
}

/**
 * The final failure of a job (after its retry): fail it with the reason and the step, then alert once.
 * No alert if the job had already finished meanwhile (failJob changed nothing).
 */
export async function failAndAlert(job: ScanJob, error: string, step?: JobStep, details?: string[]): Promise<void> {
  const failed = await failJob(job.id, error, step)
  if (failed) await alertFailure({ ...failed, step: step ?? failed.step }, { step: step ?? failed.step, error, details })
}

const watchdog = makeAlerter({
  markAlerted: claimWatchdogAlert,
  send: (msg) => sendEmail(msg),
  log: (m) => console.error(m),
  now: () => Date.now(),
})

/** The paid-order watchdog's alert (lib/fullReport/watchdog): once per report, on its own guard. */
export async function alertPaidOrder(job: ScanJob, input: { what: string; step?: JobStep | null; error: string; details?: string[] }): Promise<boolean> {
  return watchdog(job, input)
}
