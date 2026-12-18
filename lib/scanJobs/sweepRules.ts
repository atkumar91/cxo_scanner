// Stuck free scans: what the sweeper (./sweep.ts, 5-minute cron) does with each one.
// Pure: no imports, so node --test can load it directly (tests/sweep.test.mjs).
//
// A free scan is stuck when its function died (time limit, crash) and nothing moves the job any more.
// Every function that runs a scan stops after 300 s and bumps updated_at as it starts, so a job quiet
// for longer than that has no function working on it. First time: run it again. Second time: fail
// it with the step it was at and alert (once).

/** No change for this long = nobody is working on the job (functions stop after 300 s, plus margin). */
export const STUCK_MS = 6 * 60_000
/** A background scan captured and waiting for the visitor's email: closed silently after this. */
export const WAIT_EMAIL_MS = 60 * 60_000
/** Stuck longer than this (jobs from before the sweeper existed): closed without retry or alert. */
export const TOO_OLD_MS = 2 * 3600_000
/** How many times the sweeper runs a dead scan again before failing it. */
export const MAX_RETRIES = 1
/**
 * A browser scan's heartbeat keeps its job alive for this long after it was created, no longer. A tab
 * left open on a page where the scan hung (bombas: a bot wall) used to beat forever, so the job stayed
 * "running" and the sweeper never saw it. Past this the job goes quiet and is retried, then failed + alerted.
 * Real scans take 1–4 minutes (slowest in the 50-store run: 249 s).
 */
export const MAX_BROWSER_MS = 10 * 60_000

/** Heartbeats only count for jobs created after this (ISO time). */
export const beatCutoff = (now: number) => new Date(now - MAX_BROWSER_MS).toISOString()

/** Statuses a scan passes through on its way to done or failed. */
export const OPEN_STATUSES = ['running', 'server', 'capturing', 'captured', 'judging'] as const

export type SweepJob = {
  id: string
  scan_id: string
  status: string
  updated_at: string
  attempts?: number | null
  step?: string | null
  answers?: { bg?: boolean; judge?: boolean; prospect?: boolean; kind?: string } | null
}

export type SweepAction =
  | { kind: 'skip'; why: string }
  /** run the scan again: background → runInBackground (status capturing); classic → server run (status server) */
  | { kind: 'retry'; mode: 'background' | 'classic'; to: 'capturing' | 'server' }
  | { kind: 'fail'; error: string; alert: boolean }

export const isBackground = (j: { scan_id: string; answers?: { bg?: boolean } | null }) => j.answers?.bg === true || j.scan_id.startsWith('bg_')

export function sweepAction(job: SweepJob, now: number): SweepAction {
  // reports have their own sweeper (lib/fullReport/run sweepStuckReports)
  if (job.scan_id.startsWith('report_') || job.answers?.kind === 'report') return { kind: 'skip', why: 'report' }
  if (!(OPEN_STATUSES as readonly string[]).includes(job.status)) return { kind: 'skip', why: 'finished' }
  const quiet = now - Date.parse(job.updated_at)
  if (!Number.isFinite(quiet)) return { kind: 'skip', why: 'no updated_at' }

  // captured, no email yet: the visitor is still answering (or left). Not broken, so no alert.
  if (job.status === 'captured' && !job.answers?.judge) {
    return quiet >= WAIT_EMAIL_MS ? { kind: 'fail', error: 'closed: no email given within 60 minutes', alert: false } : { kind: 'skip', why: 'waiting for email' }
  }
  if (quiet < STUCK_MS) return { kind: 'skip', why: 'still working' }
  // the sweeper runs every 5 minutes, so a job this old was stuck before it existed: a scan days late
  // (and its results email) would surprise the visitor, and an alert would flood the inbox
  if (quiet >= TOO_OLD_MS) return { kind: 'fail', error: `timed out at ${job.step || 'unknown step'} (found stuck, too old to retry)`, alert: false }

  const minutes = Math.round(STUCK_MS / 60_000)
  // our own outbound scans: close them, no retry, no alert
  if (job.answers?.prospect) return { kind: 'fail', error: `timed out at ${job.step || 'unknown step'} (no progress for ${minutes} minutes)`, alert: false }
  if ((job.attempts || 0) < MAX_RETRIES) return isBackground(job) ? { kind: 'retry', mode: 'background', to: 'capturing' } : { kind: 'retry', mode: 'classic', to: 'server' }
  return { kind: 'fail', error: `timed out at ${job.step || 'unknown step'} (no progress for ${minutes} minutes, after a retry)`, alert: true }
}

/**
 * Open with no progress for this long = dead for sure (every scan function stops after 300 s). Such a job
 * is closed wherever it is seen (Jobs page, results page), not only by the cron: Vercel runs crons on the
 * production deployment only, so on staging and previews the sweeper never runs.
 */
export const HARD_STUCK_MS = TOO_OLD_MS

/**
 * The failure message for a free scan open and quiet for HARD_STUCK_MS, or null. Closing never retries
 * and never alerts: no OpenRouter credit, no email. Reports are left to their own sweeper.
 */
export function staleFail(job: SweepJob, now: number): string | null {
  if (!(now - Date.parse(job.updated_at) >= HARD_STUCK_MS)) return null // also: no updated_at
  const action = sweepAction(job, now)
  return action.kind === 'fail' && !action.alert ? action.error : null
}
