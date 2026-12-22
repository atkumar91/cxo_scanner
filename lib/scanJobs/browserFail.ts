// The scan page hit an error (blocked page, bad URL, no checkpoints…) and shows "Try again".
// It tells the server right away, so the job fails with a clear reason and step and the team is
// alerted within seconds, instead of staying "running" until the sweeper finds it ~13 minutes later.
// Pure: no imports, so node --test can load it directly (tests/browserFail.test.mjs).

const STEPS = ['resolve', 'capture', 'pagespeed', 'judge', 'pin', 'checkout', 'email', 'finalize'] as const
type Step = (typeof STEPS)[number]

const MAX_REASON = 350

/**
 * What to fail the job with, or null when the browser no longer owns it: only a `running` job
 * (the server, the sweeper or a finished scan have it otherwise, and they decide its end).
 */
export function browserFail(job: { status: string }, body: { reason?: unknown; step?: unknown } | null | undefined): { error: string; step: Step } | null {
  if (job.status !== 'running') return null
  const raw = typeof body?.reason === 'string' ? body.reason.replace(/\s+/g, ' ').trim() : ''
  const reason = (raw.slice(0, MAX_REASON).trim()) || 'unknown error'
  const step: Step = (STEPS as readonly unknown[]).includes(body?.step) ? (body!.step as Step) : 'capture'
  return { error: `scan failed in the browser: ${reason}`, step }
}
