// Failure alerts to the team inbox: the email and the "once per job" rule.
// Pure: no imports, so node --test can load it directly (tests/alert.test.mjs). Wired up in ./alert.ts.

export const ALERT_TO = 'info@cxo.studio'
/** Where alerts from staging, branch previews and laptops go, so test failures never reach info@cxo.studio. */
export const TEST_ALERT_TO = 'forte.test.only@gmail.com'

type Env = Record<string, string | undefined>

/** The live site (Vercel production) alerts info@cxo.studio; everything else alerts the test inbox.
 *  ALERT_TO, when set for an environment in Vercel (or .env.local), wins. */
export function alertTo(env: Env = process.env): string {
  if (env.ALERT_TO) return env.ALERT_TO
  return env.VERCEL_ENV === 'production' ? ALERT_TO : TEST_ALERT_TO
}

/** Where a non-production alert came from, for its subject ("staging", "preview <branch>", "local"); null when live. */
export function envLabel(env: Env = process.env): string | null {
  if (env.VERCEL_ENV === 'production') return null
  if (!env.VERCEL_ENV) return 'local'
  const branch = env.VERCEL_GIT_COMMIT_REF || ''
  return branch === 'staging' ? 'staging' : `preview${branch ? ` ${branch}` : ''}`
}

/** A subject marked with where it came from: "[TEST: staging] Scan failed · …"; unchanged when live. */
export function tagSubject(subject: string, env: Env = process.env): string {
  const where = envLabel(env)
  return where ? `[TEST: ${where}] ${subject.replace(/^\[TEST\] /, '')}` : subject
}
const SITE = 'https://cxo.studio'

export type AlertJob = {
  id: string
  scan_id: string
  url: string
  email: string
  created_at: string
  updated_at?: string
  step?: string | null
  answers?: { page?: string; quiet?: boolean; reliabilityTest?: boolean } | null
}

export type AlertInput = {
  /** where it failed (a JobStep); falls back to the step stored on the job */
  step?: string | null
  error: string
  /** extra lines, e.g. every failed page of a report */
  details?: string[]
  /** what happened, for the subject; default "Scan failed" / "Report failed" */
  what?: string
}

export type AlertMail = { subject: string; text: string; html: string }

export function jobKind(scanId: string): 'report' | 'free' {
  return scanId.startsWith('report_') ? 'report' : 'free'
}

/** Paid (live Stripe), sandbox (test Stripe) or a test report (no Stripe session). */
export function orderLabel(scanId: string): 'PAID' | 'sandbox' | 'test report' {
  return /^report_cs_live_/.test(scanId) ? 'PAID' : /^report_cs_test_/.test(scanId) ? 'sandbox' : 'test report'
}

export function storeOf(url: string): string {
  if (!url) return 'unknown store'
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** Our own runs: cxo.studio and +test addresses, quiet test reports, the reliability test run. */
export function isTestAlert(job: AlertJob): boolean {
  return /\+test[^@]*@|@cxo\.studio$/i.test(job.email || '') || job.answers?.quiet === true || job.answers?.reliabilityTest === true
}

function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  return m < 60 ? `${m}m ${s % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`
}

const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

export function alertEmail(job: AlertJob, input: AlertInput, now: number): AlertMail {
  const kind = jobKind(job.scan_id)
  const store = storeOf(job.url)
  const step = input.step || job.step || 'unknown step'
  const error = (input.error || 'no reason given').slice(0, 500)
  const test = isTestAlert(job)
  const label = kind === 'report' ? orderLabel(job.scan_id) : null
  const what = input.what || `${kind === 'report' ? 'Report' : 'Scan'} failed`
  const subject = `${test ? '[TEST] ' : ''}${what} · ${store} · ${step}${label ? ` · ${label}` : ''}`

  const started = Date.parse(job.created_at)
  const ended = job.updated_at ? Date.parse(job.updated_at) : now
  const took = Number.isFinite(started) ? duration((Number.isFinite(ended) ? ended : now) - started) : 'unknown'
  const link = `${SITE}${kind === 'report' ? `/scan/report?id=${job.id}` : `/scan/results?id=${job.id}`}`
  const admin = `${SITE}/scan/admin/jobs`

  const rows: [string, string][] = [
    ['Store', job.url || store],
    ['Customer', job.email || '(none)'],
    ['Kind', kind === 'report' ? `full report (${label})` : 'free scan'],
    ['Step', step],
    ['Error', error],
    ['Time taken', took],
    ['Job', `${job.scan_id} (${job.id})`],
  ]
  const details = input.details || []
  const text = [
    ...rows.map(([k, v]) => `${k}: ${v}`),
    ...(details.length ? ['', 'Details:', ...details.map((d) => `- ${d}`)] : []),
    '',
    `${kind === 'report' ? 'Report' : 'Results'}: ${link}`,
    `Admin: ${admin} (add ?key=LAB_KEY)`,
    'Reply to this email to write to the customer.',
  ].join('\n')
  const html = `<table cellpadding="4">${rows.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`).join('')}</table>`
    + (details.length ? `<p><b>Details</b></p><ul>${details.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : '')
    + `<p><a href="${esc(link)}">Open the ${kind === 'report' ? 'report' : 'results'}</a> · <a href="${esc(admin)}">Admin jobs page</a> (add ?key=LAB_KEY)<br>Reply to this email to write to the customer.</p>`
  return { subject, text, html }
}

export type AlertDeps = {
  /** claims the one alert for this job: true the first time only (scan_jobs.alerted_at) */
  markAlerted(id: string): Promise<boolean>
  send(msg: { to: string; replyTo?: string } & AlertMail): Promise<{ sent: boolean; error?: string }>
  log(message: string): void
  now(): number
}

/** Returns alertFailure(job, input): sends one email to info@cxo.studio per job, ever. Never throws. */
export function makeAlerter(deps: AlertDeps) {
  return async function alertFailure(job: AlertJob, input: AlertInput): Promise<boolean> {
    try {
      if (!(await deps.markAlerted(job.id))) return false // already alerted
      const mail = alertEmail(job, input, deps.now())
      const res = await deps.send({ to: alertTo(), replyTo: job.email || undefined, ...mail, subject: tagSubject(mail.subject) })
      if (!res.sent) deps.log(`[alert] not sent for ${job.scan_id}: ${res.error || 'unknown'}`)
      return res.sent
    } catch (e) {
      deps.log(`[alert] failed for ${job.scan_id}: ${e instanceof Error ? e.message : String(e)}`)
      return false
    }
  }
}
