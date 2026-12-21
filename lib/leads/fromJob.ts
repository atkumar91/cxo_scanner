// The leads dashboard row of a background free scan (cxo.studio/start), built from its job.
// The scan starts before the visitor gives an email, so /api/scan can't write it: it is written
// once results and email are both on the job (lib/scanJobs/background sendResultsOnce).
// Pure: no imports, so node --test can load it directly (tests/leadFromJob.test.mjs).

type Row = { ruleId: string; status: string; checkpoint?: unknown } & Record<string, unknown>

type JobLike = {
  scan_id: string
  email?: string | null
  status: string
  url: string
  snapshot?: { results?: unknown[]; scanUrl?: string } | null
}

export type LeadScanInput = { scanId: string; email: string; url: string; results: Row[]; checkpoints: Map<string, unknown> }

/** The saveLeadScan input for a finished job with an email; null when there is nothing to show yet. */
export function leadScanFromJob(job: JobLike): LeadScanInput | null {
  const email = (job.email || '').trim()
  if (job.status !== 'done' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return null
  const results = (job.snapshot?.results || []).filter(
    (r): r is Row => !!r && typeof r === 'object' && typeof (r as Row).ruleId === 'string',
  )
  if (!results.length) return null
  const checkpoints = new Map<string, unknown>()
  for (const r of results) if (r.checkpoint) checkpoints.set(r.ruleId, r.checkpoint)
  return { scanId: job.scan_id, email, url: job.snapshot?.scanUrl || job.url, results, checkpoints }
}
