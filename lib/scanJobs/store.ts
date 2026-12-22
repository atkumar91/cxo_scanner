// Scan jobs (public.scan_jobs, see supabase/scan_jobs.sql). Server only, service role.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { BrowserTiming } from './browserTiming'
import { noStoreFetch } from '@/lib/supabaseFetch'
import { isMissingColumnError, stepWriter, type JobStep } from './steps'
import { beatCutoff } from './sweepRules'

// background scans (lib/scanJobs/background) also pass through: capturing → captured → judging
export type JobStatus = 'running' | 'server' | 'done' | 'failed' | 'capturing' | 'captured' | 'judging'

/** Everything the results page reads from local storage, so it can open on any device. */
export type ScanSnapshot = {
  results: unknown[]
  scanUrl: string
  revenue?: string
  aov?: string
  cr?: string
  locale?: string
  pageChecks?: number
  /** the store's currency, from its product price (ISO code), for the money shown on the results */
  currency?: string
  resolvedFrom?: string
  resolvedHow?: string
  labId?: string | null
  previewDesktop?: string | null
  previewMobile?: string | null
}

export type ScanJob = {
  id: string
  scan_id: string
  created_at: string
  email: string
  url: string
  locale: string
  answers: {
    revenue?: string; aov?: string; cr?: string; kind?: 'report'; page?: string; how?: string; quiet?: boolean
    // background scans
    bg?: boolean; ip?: string; role?: string; judge?: boolean; scanUrl?: string; resolvedFrom?: string; resolvedHow?: string
    timing?: Record<string, unknown>
    // outbound prospects (lib/prospects.ts): scanned by us, no email, nothing sent
    prospect?: boolean; name?: string
    // paid-order watchdog (lib/fullReport/watchdog): when it alerted on this report
    watchdogAt?: string
    // a scan run in the visitor's browser: its timing, attempts and errors (lib/scanJobs/browserTiming)
    browserTiming?: BrowserTiming
  } | null
  origin: string | null
  status: JobStatus
  heartbeat_at: string
  snapshot: ScanSnapshot | null
  emailed_at: string | null
  error: string | null
  updated_at?: string
  // supabase/scan_jobs_reliability.sql: absent until that migration is run
  step?: JobStep | null
  attempts?: number
  alerted_at?: string | null
}

let client: SupabaseClient | null = null
function db(): SupabaseClient {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Supabase is not configured (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY).')
  if (!client) client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: noStoreFetch } })
  return client
}
const T = 'scan_jobs'

export async function createJob(input: { scanId: string; email: string; url: string; locale: string; answers: ScanJob['answers']; origin: string | null }): Promise<ScanJob> {
  const row = { scan_id: input.scanId, email: input.email.trim().toLowerCase(), url: input.url, locale: input.locale, answers: input.answers, origin: input.origin }
  // one job per scan: a retry of the same scan gets the same job back
  const { data, error } = await db().from(T).upsert(row, { onConflict: 'scan_id' }).select('*').single()
  if (error) throw new Error(error.message)
  return data as ScanJob
}

export async function getJob(id: string): Promise<ScanJob | null> {
  const { data, error } = await db().from(T).select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as ScanJob) || null
}

/** The scan page is still open. Counts only for MAX_BROWSER_MS after the job was created (see sweepRules). */
export async function heartbeat(id: string): Promise<void> {
  await db().from(T).update({ heartbeat_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', id).eq('status', 'running').gt('created_at', beatCutoff(Date.now()))
}

/** The server takes the scan over only if the browser has gone quiet and nobody else has. */
export async function claimForServer(id: string, quietSeconds: number): Promise<ScanJob | null> {
  const before = new Date(Date.now() - quietSeconds * 1000).toISOString()
  const { data, error } = await db().from(T)
    .update({ status: 'server', updated_at: new Date().toISOString() })
    .eq('id', id).eq('status', 'running').lt('heartbeat_at', before)
    .select('*').maybeSingle()
  if (error) throw new Error(error.message)
  return (data as ScanJob) || null
}

/** Store the finished scan. The first one to finish wins; returns the job if this call finished it. */
export async function completeJob(id: string, snapshot: ScanSnapshot): Promise<ScanJob | null> {
  const { data, error } = await db().from(T)
    .update({ status: 'done', snapshot, updated_at: new Date().toISOString(), error: null })
    .eq('id', id).neq('status', 'done')
    .select('*').maybeSingle()
  if (error) throw new Error(error.message)
  return (data as ScanJob) || null
}

const steps = stepWriter(() => db().from(T), (m) => console.warn(m))

/** The job reached `step` (a separate, best-effort write: never throws, skipped before the migration). */
export async function setStep(id: string, step: JobStep): Promise<void> {
  await steps.setStep(id, step)
}

/** Fail the job with a reason. Returns the failed job, or null if it was already done (nothing changed). */
export async function failJob(id: string, message: string, step?: JobStep): Promise<ScanJob | null> {
  const { data, error } = await db().from(T).update({ status: 'failed', error: message.slice(0, 500), updated_at: new Date().toISOString() }).eq('id', id).neq('status', 'done').select('*').maybeSingle()
  if (error) console.warn(`[scan-job] fail not saved ${id}: ${error.message}`)
  // where it failed, in its own write so a missing step column can't stop the failure above
  if (step) await steps.failedStep(id, step)
  return (data as ScanJob) || null
}

/** Fail a job the browser still runs (status running) — null if the server took it over or it ended meanwhile. */
export async function failRunningJob(id: string, message: string, step?: JobStep): Promise<ScanJob | null> {
  const { data, error } = await db().from(T).update({ status: 'failed', error: message.slice(0, 500), updated_at: new Date().toISOString() }).eq('id', id).eq('status', 'running').select('*').maybeSingle()
  if (error) console.warn(`[scan-job] fail not saved ${id}: ${error.message}`)
  if (data && step) await steps.failedStep(id, step)
  return (data as ScanJob) || null
}

/** Mark the email as sent; false if it was already sent (so it goes out once). */
export async function markEmailed(id: string): Promise<boolean> {
  const { data, error } = await db().from(T).update({ emailed_at: new Date().toISOString() }).eq('id', id).is('emailed_at', null).select('id').maybeSingle()
  if (error) throw new Error(error.message)
  return Boolean(data)
}

let alertedColumnMissing = false
/** Jobs this server instance already alerted on without the column: no second alert from the same instance
 *  (other instances can't see it: only the column makes "once" hold everywhere). */
const alertedHere = new Set<string>()
const onceHere = (id: string) => {
  if (alertedHere.has(id)) return false
  if (alertedHere.size > 5000) alertedHere.clear()
  alertedHere.add(id)
  return true
}

/**
 * Claim the one failure alert for this job: true the first time only (scan_jobs.alerted_at).
 * Doesn't touch updated_at (the stuck-job sweeper reads it). Without the column (migration not run)
 * or on a database error it logs and returns true once per job and server instance: an alert sent twice
 * beats an alert never sent, but the same instance never repeats one.
 */
export async function markAlerted(id: string): Promise<boolean> {
  if (alertedColumnMissing) return onceHere(id)
  try {
    const { data, error } = await db().from(T).update({ alerted_at: new Date().toISOString() }).eq('id', id).is('alerted_at', null).select('id').maybeSingle()
    if (!error) return Boolean(data)
    if (isMissingColumnError(error.message)) {
      alertedColumnMissing = true
      console.warn(`[scan-job] alerted_at missing: run supabase/scan_jobs_reliability.sql (${error.message})`)
    } else console.warn(`[scan-job] alert claim failed ${id}: ${error.message}`)
  } catch (e) {
    console.warn(`[scan-job] alert claim failed ${id}: ${e instanceof Error ? e.message : String(e)}`)
  }
  return onceHere(id)
}

/**
 * The sweeper's claim on a stuck job before running it again: status → `to`, attempts + 1.
 * Only if the job is still in `from`, still quiet since `quietBefore` and still at `attempts`,
 * so two sweeps (or a job that just moved) never start it twice. Returns the claimed job or null.
 */
export async function claimRetry(job: { id: string; status: JobStatus; attempts?: number | null }, to: JobStatus, quietBefore: string): Promise<ScanJob | null> {
  const attempts = job.attempts || 0
  let q = db().from(T).update({ status: to, attempts: attempts + 1, updated_at: new Date().toISOString() })
    .eq('id', job.id).eq('status', job.status).lt('updated_at', quietBefore)
  q = attempts ? q.eq('attempts', attempts) : q.or('attempts.is.null,attempts.eq.0')
  const { data, error } = await q.select('*').maybeSingle()
  if (error) throw new Error(error.message)
  return (data as ScanJob) || null
}

/** Fail a job still open in the same status and quiet since quietBefore (null if it moved meanwhile). */
export async function failIfStillStuck(job: { id: string; status: string }, message: string, quietBefore: string): Promise<ScanJob | null> {
  const { data, error } = await db().from(T).update({ status: 'failed', error: message.slice(0, 500), updated_at: new Date().toISOString() })
    .eq('id', job.id).eq('status', job.status).lt('updated_at', quietBefore).select('*').maybeSingle()
  if (error) throw new Error(error.message)
  return (data as ScanJob) || null
}

/** Free scans open and quiet since quietBefore, any age (reports excluded), oldest first. */
export async function listOpenQuiet(statuses: readonly string[], quietBefore: string, limit: number): Promise<ScanJob[]> {
  const { data, error } = await db().from(T).select('*').in('status', [...statuses]).lt('updated_at', quietBefore)
    .not('scan_id', 'like', 'report\\_%').order('updated_at', { ascending: true }).limit(limit)
  if (error) throw new Error(error.message)
  return (data as ScanJob[]) || []
}

export async function getJobByScanId(scanId: string): Promise<ScanJob | null> {
  const { data, error } = await db().from(T).select('*').eq('scan_id', scanId).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as ScanJob) || null
}

/**
 * The paid-order watchdog's own once-only claim (answers.watchdogAt), separate from alerted_at so a
 * later failure of the same report still alerts. True the first time only. Doesn't touch updated_at.
 */
export async function claimWatchdogAlert(id: string): Promise<boolean> {
  const job = await getJob(id)
  if (!job || job.answers?.watchdogAt) return false
  const answers = { ...(job.answers || {}), watchdogAt: new Date().toISOString() }
  const { data, error } = await db().from(T).update({ answers }).eq('id', id).is('answers->>watchdogAt', null).select('id').maybeSingle()
  if (error) throw new Error(error.message)
  return Boolean(data)
}

/** Every job whose scan_id starts with `prefix` (the pages of a full report), oldest first. */
export async function listJobsByPrefix(prefix: string): Promise<ScanJob[]> {
  const { data, error } = await db().from(T).select('*').like('scan_id', `${prefix}%`).order('created_at', { ascending: true })
  if (error) throw new Error(error.message)
  return (data as ScanJob[]) || []
}

/** Store a snapshot without finishing the job (a full-report page between its scan and its pins). */
export async function saveSnapshot(id: string, snapshot: ScanSnapshot): Promise<void> {
  const { error } = await db().from(T).update({ snapshot, status: 'server', updated_at: new Date().toISOString() }).eq('id', id).neq('status', 'done')
  if (error) throw new Error(error.message)
}

/** Change the snapshot of a finished job (a full report's thank-you page upload). Keeps it done. */
export async function updateDoneSnapshot(id: string, snapshot: ScanSnapshot): Promise<void> {
  const { error } = await db().from(T).update({ snapshot, updated_at: new Date().toISOString() }).eq('id', id).eq('status', 'done')
  if (error) throw new Error(error.message)
}

/** Take a job's one-time start (a full report's kickoff): true for the first caller only. */
export async function claimStart(id: string): Promise<boolean> {
  const { data, error } = await db().from(T).update({ status: 'server', updated_at: new Date().toISOString() }).eq('id', id).eq('status', 'running').select('id').maybeSingle()
  if (error) throw new Error(error.message)
  return Boolean(data)
}

/** Point a job at another URL (a full-report page that switched to another product). */
export async function setJobUrl(id: string, url: string): Promise<void> {
  const { error } = await db().from(T).update({ url, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error(error.message)
}

// ── background scans (lib/scanJobs/background) ────────────────────────────────────────────────

/** Move a job from one status to the next: true only for the caller that moved it (no double judge). */
export async function moveStatus(id: string, from: JobStatus, to: JobStatus): Promise<boolean> {
  const { data, error } = await db().from(T).update({ status: to, updated_at: new Date().toISOString() }).eq('id', id).eq('status', from).select('id').maybeSingle()
  if (error) throw new Error(error.message)
  return Boolean(data)
}

/**
 * Keep a browser scan's timing on the job (answers.browserTiming). Leaves updated_at alone: the retry claim
 * and the stuck-job sweeper read it, and saving a timing must not make a job look active.
 */
export async function setBrowserTiming(id: string, timing: BrowserTiming): Promise<void> {
  const job = await getJob(id)
  if (!job) return
  const { error } = await db().from(T).update({ answers: { ...(job.answers || {}), browserTiming: timing } }).eq('id', id)
  if (error) throw new Error(error.message)
}

/** Merge fields into a job's answers (read, merge, write: the visitor answers one question at a time). */
export async function mergeAnswers(id: string, patch: NonNullable<ScanJob['answers']>): Promise<ScanJob | null> {
  const job = await getJob(id)
  if (!job) return null
  const answers = { ...(job.answers || {}), ...patch }
  const { data, error } = await db().from(T).update({ answers, updated_at: new Date().toISOString() }).eq('id', id).select('*').maybeSingle()
  if (error) throw new Error(error.message)
  return (data as ScanJob) || null
}

/** Give a background job its email (once: the first address wins). */
export async function setJobEmail(id: string, email: string): Promise<ScanJob | null> {
  const { data, error } = await db().from(T).update({ email: email.trim().toLowerCase(), updated_at: new Date().toISOString() }).eq('id', id).eq('email', '').select('*').maybeSingle()
  if (error) throw new Error(error.message)
  return (data as ScanJob) || null
}

/** Background scans started recently by one visitor (by IP) or on one store. */
export async function countRecentBackground(input: { ip?: string; host?: string; sinceMs: number }): Promise<number> {
  let q = db().from(T).select('id', { count: 'exact', head: true }).like('scan_id', 'bg_%').gte('created_at', new Date(Date.now() - input.sinceMs).toISOString())
  if (input.ip) q = q.eq('answers->>ip', input.ip)
  if (input.host) q = q.ilike('url', `%${input.host}%`)
  const { count, error } = await q
  if (error) throw new Error(error.message)
  return count || 0
}
