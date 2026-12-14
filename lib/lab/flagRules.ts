// "This looks wrong" flags: the rules, kept pure so node --test loads them directly (tests/flagRules.test.mjs).
// A flag points at the lab scan /api/scan already saved for that scan (screenshots + answers), so nothing is
// copied. No imports, never throws.

export type FlagSource = 'test' | 'free' | 'report'
export type FlagAnswer = 'pass' | 'fail' | 'na' | 'unknown'
export type FlagLabel = 'pass' | 'fail' | 'na'
export type LabFlag = {
  labId: string
  checkpoint: string
  title: string
  url: string
  source: FlagSource
  answer: FlagAnswer
  reason: string
  comment: string
  where: 'results' | 'report'
  /** first flagged */
  at: string
  updatedAt: string
  decision?: { verdict: 'right' | 'wrong'; label?: FlagLabel; previous?: string; why?: string; at: string }
}

/** The lab scan id /api/scan gives a scan (app/api/scan/route.ts): the one place it is built. */
export function labIdFor(source: FlagSource, scanId: string | null | undefined, reportJob?: string | null, now?: number): string {
  const t = now ?? Date.now()
  if (source === 'test') return scanId || `scan-${t}`
  return `${source === 'report' ? 'paid' : 'free'}-${(scanId || reportJob || t.toString(36)).replace(/[^a-zA-Z0-9_-]/g, '')}`
}

/** Paid-report page jobs are `report_<order>__<page>`; test emails are decided by the caller (isTestEmail). */
export function sourceOf(job: { scan_id: string }, isTest: boolean): FlagSource {
  if (isTest) return 'test'
  return job.scan_id.startsWith('report_') ? 'report' : 'free'
}

const ANSWERS: readonly string[] = ['pass', 'fail', 'na', 'unknown']

/** A flag from the stored result row: the answer and reason are the AI's, never what a browser sends. */
export function flagFromRow(
  row: { ruleId: string; ruleTitle?: string; status?: string; passed?: boolean; reason?: string },
  ctx: { labId: string; url: string; source: FlagSource; where: 'results' | 'report'; comment: string; now: string },
): LabFlag {
  const answer = (ANSWERS.includes(row.status || '') ? row.status : row.passed ? 'pass' : 'fail') as FlagAnswer
  return {
    labId: ctx.labId,
    checkpoint: row.ruleId,
    title: row.ruleTitle || row.ruleId,
    url: ctx.url,
    source: ctx.source,
    answer,
    reason: row.reason || '',
    comment: (ctx.comment || '').trim().slice(0, 300),
    where: ctx.where,
    at: ctx.now,
    updatedAt: ctx.now,
  }
}

/** Flagging the same finding again: one record, the newest comment, the first date and any decision kept. */
export function mergeFlag(existing: LabFlag | null, next: LabFlag): LabFlag {
  if (!existing) return next
  return { ...next, at: existing.at, ...(existing.decision ? { decision: existing.decision } : {}) }
}

/** The report page job whose results hold the checkpoint (cart, checkout and store-wide ones sit on the product page). */
export function pageJobFor(checkpoint: string, pages: { id: string; results: { ruleId: string }[] }[]): string | null {
  return pages.find((p) => p.results.some((r) => r.ruleId === checkpoint))?.id ?? null
}

/** The lab label a decision saves (decision spec §3.1). `label: null`: decided, nothing to label. */
export function labelForDecision(answer: FlagAnswer, verdict: 'right' | 'wrong', picked?: FlagLabel): { label: FlagLabel | null } | { error: string } {
  if (verdict === 'right') return { label: answer === 'unknown' ? null : answer }
  if (picked) return picked === answer ? { error: 'the right answer cannot be the AI\'s own answer' } : { label: picked }
  if (answer === 'fail') return { label: 'pass' }
  if (answer === 'pass') return { label: 'fail' }
  return { error: 'pick the right answer: pass, fail or not relevant' }
}

/** Flags per checkpoint first flagged in the last `days` days, and how many of them are undecided. */
export function flagCounts(flags: LabFlag[], now: Date, days = 30): Record<string, { total: number; undecided: number }> {
  const since = now.getTime() - days * 86400000
  const out: Record<string, { total: number; undecided: number }> = {}
  for (const f of flags) {
    if (Date.parse(f.at) < since) continue
    const c = (out[f.checkpoint] ||= { total: 0, undecided: 0 })
    c.total++
    if (!f.decision) c.undecided++
  }
  return out
}

/** Grouped by checkpoint: groups by their newest flag, flags newest first inside. */
export function groupFlags(flags: LabFlag[], undecidedOnly: boolean): { checkpoint: string; title: string; flags: LabFlag[] }[] {
  const byId = new Map<string, { checkpoint: string; title: string; flags: LabFlag[] }>()
  for (const f of flags) {
    if (undecidedOnly && f.decision) continue
    const g = byId.get(f.checkpoint) || { checkpoint: f.checkpoint, title: f.title, flags: [] }
    g.flags.push(f)
    byId.set(f.checkpoint, g)
  }
  const groups = Array.from(byId.values())
  for (const g of groups) g.flags.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  return groups.sort((a, b) => b.flags[0].updatedAt.localeCompare(a.flags[0].updatedAt))
}
