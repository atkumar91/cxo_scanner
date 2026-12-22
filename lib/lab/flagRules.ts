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
  // report pages first: the report's own /api/scan call sends no email, so even a test buyer's pages are 'paid-…'
  if (job.scan_id.startsWith('report_')) return 'report'
  return isTest ? 'test' : 'free'
}

/**
 * Which lab tab /api/scan saves a scan under, or null (not saved). Background scans (cxo.studio /start)
 * judge before the email is known: their job id makes them free scans, so their flags have screenshots.
 */
export function labSourceFor(s: { email?: string | null; isTest: boolean; paidScan: boolean; reportJob?: string | null; jobId?: string | null }): FlagSource | null {
  if (s.email && s.isTest) return 'test'
  if (s.paidScan && s.reportJob) return 'report'
  return s.email || s.jobId ? 'free' : null
}

/** Every item of a paged listing: pages of `size` until a short one, at most `max` items. */
export async function collectPages<T>(fetchPage: (offset: number, size: number) => Promise<T[]>, size: number, max: number): Promise<T[]> {
  const out: T[] = []
  while (out.length < max) {
    const page = await fetchPage(out.length, size)
    out.push(...page)
    if (page.length < size) break
  }
  return out.slice(0, max)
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
    comment: (ctx.comment || '').trim().slice(0, 2000),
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

type FlagJob = { id: string; scan_id: string; email?: string | null; url: string; status: string; answers?: { page?: string } | null; snapshot?: { results?: unknown[] } | null }
export type FlagDeps = {
  getJob: (id: string) => Promise<FlagJob | null>
  listJobsByPrefix: (prefix: string) => Promise<FlagJob[]>
  getFlag: (labId: string, checkpoint: string) => Promise<LabFlag | null>
  saveFlag: (f: LabFlag) => Promise<void>
  isTestEmail: (email: string | null | undefined) => boolean
  /** the lab scan /api/scan saved: the server's own copy of the answers and the page URL */
  getLabScan: (labId: string) => Promise<{ id: string; scanRef?: string; url: string; checkpoints: { id: string; title?: string }[]; answers: { id: string; answer: string; reason?: string }[] } | null>
  now: () => string
}

/** A link safe to render: http(s) only, else ''. Job URLs come from the browser, so never trust their scheme. */
export function safeHttpUrl(u: string | null | undefined): string {
  try {
    const x = new URL(String(u || ''))
    return x.protocol === 'http:' || x.protocol === 'https:' ? x.toString() : ''
  } catch {
    return ''
  }
}
type Row = { ruleId: string; ruleTitle?: string; status?: string; passed?: boolean; reason?: string }
const rowsOf = (j: FlagJob | null | undefined): Row[] => (j?.status === 'done' && Array.isArray(j.snapshot?.results) ? (j.snapshot!.results as Row[]) : [])

/**
 * Save (or update) a flag from a finished scan job: a free scan's job, or a paid report's own job (the flag
 * lands on the page that holds the checkpoint). Storage is passed in (lib/lab/flags.ts) so this is testable.
 * Anything else in the request (an answer, a reason) is ignored: they come from the stored results.
 */
export async function recordFlagWith(deps: FlagDeps, input: { jobId: string; checkpoint: string; comment?: string; where: 'results' | 'report'; [k: string]: unknown }): Promise<{ ok: true } | { status: 400 | 404; error: string }> {
  let job = await deps.getJob(input.jobId)
  if (!rowsOf(job).length) return { status: 404, error: 'Unknown or unfinished scan' }
  if (job!.scan_id.startsWith('report_') && !job!.scan_id.includes('__')) {
    // a page can be rescanned (…__<page>~<n>): the flag goes on the newest finished scan of each page, the one
    // the report shows (app/api/report/[id]); jobs come oldest first
    const all = await deps.listJobsByPrefix(`${job!.scan_id}__`)
    const latest = new Map<string, FlagJob>()
    for (const p of all) if (rowsOf(p).length) latest.set(p.answers?.page || 'product', p)
    const pages = Array.from(latest.values())
    const id = pageJobFor(input.checkpoint, pages.map((p) => ({ id: p.id, results: rowsOf(p) })))
    job = pages.find((p) => p.id === id) || null
  }
  const row = rowsOf(job).find((r) => r.ruleId === input.checkpoint)
  if (!job || !row) return { status: 404, error: 'Checkpoint not in this scan' }
  const source = sourceOf(job, deps.isTestEmail(job.email))
  const labId = labIdFor(source, job.scan_id)
  // a job's results and URL can come from the browser (/api/scan/job/:id/done): the flag takes the answer,
  // reason, title and URL from the lab scan the server saved instead, and needs it to exist
  const scan = await deps.getLabScan(labId)
  const saved = scan?.answers.find((a) => a.id === input.checkpoint)
  if (!scan || !saved) return { status: 404, error: 'This scan is not in the lab' }
  // the lab copy must be the one /api/scan made for this job: a browser-chosen scanId (with a test email it
  // becomes the lab id as is) must not reach another scan's copy. Lab scans saved before scanRef existed
  // (old test scans) can't be checked.
  if (scan.scanRef && scan.scanRef !== job.scan_id) return { status: 404, error: 'This scan is not in the lab' }
  const title = scan.checkpoints.find((c) => c.id === input.checkpoint)?.title || row.ruleTitle
  const next = flagFromRow({ ruleId: input.checkpoint, ruleTitle: title, status: saved.answer, reason: saved.reason }, { labId, url: safeHttpUrl(scan.url), source, where: input.where, comment: input.comment || '', now: deps.now() })
  await deps.saveFlag(mergeFlag(await deps.getFlag(labId, input.checkpoint), next))
  return { ok: true }
}

/**
 * Louis's decision on a flag, applied to the lab scan's labels: the new labels and the flag to save.
 * The label from before the first decision is kept on the flag, so "undo" (and deciding again) can put it back.
 */
export function applyDecision(
  flag: LabFlag,
  labels: Record<string, string>,
  input: { verdict: 'right' | 'wrong' | 'undo'; label?: FlagLabel; why?: string },
  now: string,
): { labels: Record<string, string>; flag: LabFlag; label: FlagLabel | null; replaced?: string } | { error: string } {
  const cp = flag.checkpoint
  // start from the labels as they were before any earlier decision on this flag
  const base = { ...labels }
  if (flag.decision?.label) {
    if (flag.decision.previous) base[cp] = flag.decision.previous
    else delete base[cp]
  }
  if (input.verdict === 'undo') {
    if (!flag.decision) return { error: 'this flag is not decided' }
    const { decision: _gone, ...open } = flag
    return { labels: base, flag: open, label: null }
  }
  const r = labelForDecision(flag.answer, input.verdict, input.label)
  if ('error' in r) return r
  const previous = flag.decision ? flag.decision.previous : labels[cp]
  const next = { ...base }
  if (r.label) next[cp] = r.label
  const decision = { verdict: input.verdict, ...(r.label ? { label: r.label } : {}), ...(previous ? { previous } : {}), ...(input.why?.trim() ? { why: input.why.trim().slice(0, 500) } : {}), at: now }
  return { labels: next, flag: { ...flag, decision }, label: r.label, ...(previous && r.label && previous !== r.label ? { replaced: previous } : {}) }
}
