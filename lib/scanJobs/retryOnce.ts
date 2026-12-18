// "Retry once, then alert" (Ticket 2, point 6) for a free scan whose failure is reported (the scan page's
// error, a failed server takeover), not found stuck by the sweeper. The rule is failurePlan (./sweepRules).
import { claimRetry, type JobStatus, type ScanJob } from './store'
import { failurePlan } from './sweepRules'
import { startRetry } from './sweep'

/**
 * Hand the scan to its second run when the failure is on our side and it has not been retried yet.
 * True when the second run started (then the caller must not fail the job). False: fail and alert as before,
 * also when the claim or the start doesn't work (no `attempts` column, migration not run: no retry).
 */
export async function retryInstead(job: Pick<ScanJob, 'id' | 'status' | 'attempts'>, error: string): Promise<boolean> {
  if (failurePlan(job, error) !== 'retry') return false
  try {
    // claimRetry only takes a job quiet since a time: a time just ahead takes it now, still only once
    // (it also checks the status and the attempts, so two failure reports can't both start a run)
    const claimed = await claimRetry({ id: job.id, status: job.status as JobStatus, attempts: job.attempts }, 'server', new Date(Date.now() + 1000).toISOString())
    if (!claimed) return false
    if (await startRetry(job.id)) {
      console.log('[scan-job] retrying once after:', job.id, error.slice(0, 120))
      return true
    }
    console.warn('[scan-job] retry could not start, failing:', job.id)
  } catch (e) {
    console.warn('[scan-job] retry claim failed, failing instead:', job.id, e instanceof Error ? e.message : String(e))
  }
  return false
}
