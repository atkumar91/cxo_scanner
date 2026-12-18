// Closes free scans stuck open (no progress for HARD_STUCK_MS) wherever they are seen, so no job stays
// "running" for ever. The 5-minute sweeper (./sweep.ts) only runs where Vercel runs crons: the
// production deployment. Staging and previews rely on this. Closing never retries and never alerts,
// so it costs no OpenRouter credit and sends no email. Rules: ./sweepRules staleFail (tested).
import { failIfStillStuck, listOpenQuiet, type ScanJob } from './store'
import { HARD_STUCK_MS, OPEN_STATUSES, staleFail, type SweepJob } from './sweepRules'

const MAX_JOBS = 200
/** One pass per instance at most this often: the Jobs page can be refreshed freely. */
const EVERY_MS = 60_000
let lastRun = 0

const quietBefore = (now: number) => new Date(now - HARD_STUCK_MS).toISOString()

/** Fail every free scan stuck past HARD_STUCK_MS, any age. Returns log lines. */
export async function closeStaleScans(opts: { force?: boolean } = {}): Promise<string[]> {
  const now = Date.now()
  if (!opts.force && now - lastRun < EVERY_MS) return []
  lastRun = now
  const out: string[] = []
  for (const j of await listOpenQuiet(OPEN_STATUSES, quietBefore(now), MAX_JOBS)) {
    const error = staleFail(j as SweepJob, now)
    if (!error) continue
    const closed = await failIfStillStuck(j, error, quietBefore(now)).catch(() => null)
    if (closed) out.push(`scan ${j.scan_id} (${j.status}, ${j.step || 'no step'}): ${error}`)
  }
  return out
}

/** One job (results page): fail it if it is stuck past HARD_STUCK_MS. Returns the job as it is now. */
export async function closeIfStale(job: ScanJob): Promise<ScanJob> {
  const now = Date.now()
  const error = staleFail(job as unknown as SweepJob, now)
  if (!error) return job
  return (await failIfStillStuck(job, error, quietBefore(now)).catch(() => null)) || job
}
