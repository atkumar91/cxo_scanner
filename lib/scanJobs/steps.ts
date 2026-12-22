// Where a scan or report job got to (scan_jobs.step, see supabase/scan_jobs_reliability.sql).
// Pure: no imports, so node --test can load it directly (tests/steps.test.mjs).

export type JobStep = 'resolve' | 'capture' | 'pagespeed' | 'judge' | 'pin' | 'checkout' | 'email' | 'finalize'

export const JOB_STEPS: readonly JobStep[] = ['resolve', 'capture', 'pagespeed', 'judge', 'pin', 'checkout', 'email', 'finalize']

export function isJobStep(x: unknown): x is JobStep {
  return typeof x === 'string' && (JOB_STEPS as readonly string[]).includes(x)
}

/** Postgres "column … does not exist" or PostgREST "Could not find the 'step' column": the migration isn't run yet. */
export function isMissingColumnError(message: string): boolean {
  return /column .* does not exist|could not find the .* column/i.test(message || '')
}

// the email goes out after the job is stored as done: only this step may be written on a done job
const AFTER_DONE: readonly JobStep[] = ['email']

type StepResult = { error: { message: string } | null }
export type StepQuery = PromiseLike<StepResult> & { eq(column: string, value: string): StepQuery; neq(column: string, value: string): StepQuery }
export type StepTable = { update(values: { step: JobStep }): StepQuery }

/**
 * Step writes, best effort: they never throw, so a step can't break the scan it describes.
 * Before the migration (staging and production share one database) the first write logs once
 * and every later one is skipped.
 */
export function stepWriter(table: () => StepTable, log: (message: string) => void) {
  let missing = false
  async function write(id: string, step: JobStep, only: (q: StepQuery) => StepQuery): Promise<void> {
    if (missing) return
    try {
      const { error } = await only(// step only, no updated_at: updated_at is the activity signal the stuck-job sweeper and "time taken" read
      table().update({ step }).eq('id', id))
      if (!error) return
      if (isMissingColumnError(error.message)) { missing = true; log(`[scan-job] step not saved: run supabase/scan_jobs_reliability.sql (${error.message})`); return }
      log(`[scan-job] step not saved ${id} ${step}: ${error.message}`)
    } catch (e) {
      log(`[scan-job] step not saved ${id} ${step}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  return {
    /** The job reached `step`. A done or failed job keeps its step (a late call can't rewrite where it ended). */
    setStep: (id: string, step: JobStep) => write(id, step, (q) => (AFTER_DONE.includes(step) ? q.neq('status', 'failed') : q.neq('status', 'done').neq('status', 'failed'))),
    /** The step a failed job failed at. Only on a failed job: a job that finished meanwhile stays as it is. */
    failedStep: (id: string, step: JobStep) => write(id, step, (q) => q.eq('status', 'failed')),
  }
}
