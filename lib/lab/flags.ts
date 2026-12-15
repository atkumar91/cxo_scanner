// "This looks wrong" flags, wired to the real job and lab stores (the rules: lib/lab/flagRules.ts).
import { isTestEmail } from '@/lib/conversionCheckpoints/filterByUrlPageType'
import { getJob, listJobsByPrefix } from '@/lib/scanJobs/store'
import { recordFlagWith } from '@/lib/lab/flagRules'
import { getFlag, getTestScan, saveFlag } from '@/lib/lab/store'

export function recordFlag(input: { jobId: string; checkpoint: string; comment?: string; where: 'results' | 'report' }) {
  return recordFlagWith({ getJob, listJobsByPrefix, getFlag, saveFlag, isTestEmail, getLabScan: getTestScan, now: () => new Date().toISOString() }, input)
}
