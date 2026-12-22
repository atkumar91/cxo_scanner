// The server finishes a scan whose browser went quiet (tab closed, phone locked, app switched).
import { claimForServer, getJob, setStep, type ScanJob } from './store'
import { failAndAlert } from './alert'
import { runScanOnServer } from './runServer'
import { finishJob } from './finish'
import { retryInstead } from './retryOnce'

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Take the scan over if the browser has been quiet for `quietSeconds`; returns true if it did. */
export async function takeOver(id: string, quietSeconds: number): Promise<boolean> {
  const job = await claimForServer(id, quietSeconds)
  if (!job) return false
  console.log('[scan-job] server takes over', id, job.url)
  await finishOnServer(job)
  return true
}

/** Run a classic scan on the server and finish it (store, email); a failure fails the job and alerts. */
export async function finishOnServer(job: ScanJob): Promise<void> {
  await setStep(job.id, 'capture')
  try {
    const snap = await runScanOnServer(job)
    await setStep(job.id, 'email')
    const r = await finishJob(job, snap)
    console.log('[scan-job] server finished', job.id, r)
  } catch (e) {
    console.error('[scan-job] server run failed', job.id, e)
    const error = e instanceof Error ? e.message : 'server run failed'
    // the first server run failed on our side: once more in its own function (POST /api/scan/retry, which
    // calls this again with attempts 1, so its failure alerts). Status is 'server' here (claimForServer).
    if (await retryInstead({ id: job.id, status: 'server', attempts: job.attempts }, error)) return
    await failAndAlert(job, error, 'capture')
  }
}

/**
 * Watch a new scan for its first two minutes (most scans finish in about one). If the browser's
 * heartbeat stops, take over. After that, the "leave" signal from the page covers the rest.
 */
export async function watch(id: string): Promise<void> {
  const until = Date.now() + 120_000
  while (Date.now() < until) {
    await sleep(10_000)
    const job = await getJob(id).catch(() => null)
    if (!job || job.status !== 'running') return
    if (Date.now() - new Date(job.heartbeat_at).getTime() > 30_000) { await takeOver(id, 30); return }
  }
}
