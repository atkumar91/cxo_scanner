// The free-scan sweeper (5-minute cron, app/api/followups/run): no scan stays stuck.
// A scan whose function died is run again once (POST /api/scan/retry, its own 300 s function);
// stuck again, it fails with the step it was at and info@cxo.studio gets one alert.
// The rules (what is stuck, retry or fail) are in ./sweepRules, tested on their own.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { noStoreFetch } from '@/lib/supabaseFetch'
import { claimRetry, failJob, getJob, type JobStatus } from './store'
import { failAndAlert } from './alert'
import { selfOrigin } from './runServer'
import { internalKey } from '@/lib/fullReport/run'
import { isJobStep } from './steps'
import { OPEN_STATUSES, STUCK_MS, sweepAction, type SweepJob } from './sweepRules'

const MAX_JOBS = 200
/** Stop starting new work after this, so the cron (120 s) always answers. */
const BUDGET_MS = 60_000

let client: SupabaseClient | null = null
function db(): SupabaseClient {
  if (!client) client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: noStoreFetch } })
  return client
}

/** Free scans quiet for STUCK_MS in an open status (last 2 days). Reports are left to sweepStuckReports. */
async function listQuiet(now: number): Promise<SweepJob[]> {
  const { data, error } = await db().from('scan_jobs').select('*')
    .in('status', [...OPEN_STATUSES])
    .lt('updated_at', new Date(now - STUCK_MS).toISOString())
    .gte('created_at', new Date(now - 2 * 24 * 3600_000).toISOString())
    .not('scan_id', 'like', 'report_%')
    .order('updated_at', { ascending: true })
    .limit(MAX_JOBS)
  if (error) throw new Error(error.message)
  return (data as SweepJob[]) || []
}

/** Start the second run in its own function; the caller doesn't wait for the scan. Also used by the scan
 *  page's failure report and the server takeover ("retry once, then alert"). */
export async function startRetry(id: string): Promise<boolean> {
  const r = await fetch(`${selfOrigin()}/scan/api/scan/retry`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-report-key': internalKey() }, body: JSON.stringify({ id }) }).catch(() => null)
  return Boolean(r && r.ok)
}

/** One sweep. dry: only list what it would do. Returns log lines. */
export async function sweepStuckScans(opts: { dry?: boolean } = {}): Promise<string[]> {
  const t0 = Date.now()
  const out: string[] = []
  for (const j of await listQuiet(t0)) {
    if (Date.now() - t0 > BUDGET_MS) { out.push('scan sweep: time budget used, rest next run'); break }
    const action = sweepAction(j, Date.now())
    if (action.kind === 'skip') continue
    const tag = `scan ${j.scan_id} (${j.status}, ${j.step || 'no step'})`
    if (opts.dry) { out.push(`${tag}: would ${action.kind}`); continue }
    try {
      if (action.kind === 'retry') {
        const claimed = await claimRetry({ id: j.id, status: j.status as JobStatus, attempts: j.attempts }, action.to, new Date(Date.now() - STUCK_MS).toISOString())
        if (!claimed) continue // moved meanwhile, or another sweep took it
        if (await startRetry(j.id)) { out.push(`${tag}: retried`); continue }
        // the retry could not even start: that is the final failure
        await failAndAlert(claimed, `retry could not start after a timeout at ${j.step || 'unknown step'}`, isJobStep(j.step) ? j.step : undefined)
        out.push(`${tag}: retry not started, failed`)
        continue
      }
      // fail: only if it is still the same stuck job (it may have finished since the list was read)
      const fresh = await getJob(j.id)
      if (!fresh || fresh.status !== j.status || fresh.updated_at !== j.updated_at) continue
      if (action.alert) await failAndAlert(fresh, action.error, isJobStep(j.step) ? j.step : undefined)
      else await failJob(j.id, action.error)
      out.push(`${tag}: failed${action.alert ? ' + alert' : ''}`)
    } catch (e) {
      out.push(`${tag}: sweep error ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  return out
}

