// Row shaping for the admin jobs page (app/admin/jobs): pure, no imports, so node --test can load it.
// Groups report pages under their report, works out time taken, test jobs and the TSV export.

export type JobRow = {
  id: string
  scan_id: string
  created_at: string
  updated_at: string
  email: string
  url: string
  status: string
  error: string | null
  step?: string | null
  alerted_at?: string | null
  answers?: { kind?: string; page?: string; prospect?: boolean; quiet?: boolean } | null
}

export type JobKind = 'free' | 'report'

export type JobView = {
  id: string
  kind: JobKind
  store: string
  email: string
  status: string
  step: string | null
  error: string | null
  createdAt: string
  ms: number
  running: boolean
  alerted: boolean
  test: boolean
  link: string
  pages: JobView[]
}

/** Paid reports (and their pages) have scan ids starting with report_. */
export function kindOf(scanId: string): JobKind {
  return scanId.startsWith('report_') ? 'report' : 'free'
}

/** Our own scans: +test addresses, cxo.studio addresses, or quiet runs that send no email. */
export function isTestJob(row: JobRow): boolean {
  return /\+test@|@cxo\.studio$/i.test(row.email || '') || row.answers?.quiet === true
}

const time = (iso: string) => {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? t : 0
}

/** Finished jobs: updated_at - created_at. Anything else is still going: now - created_at. */
export function timeTaken(row: JobRow, now: number): { ms: number; running: boolean } {
  const finished = row.status === 'done' || row.status === 'failed'
  const end = finished ? time(row.updated_at) : now
  return { ms: Math.max(0, end - time(row.created_at)), running: !finished }
}

/** 90000 → "1m 30s", 5000 → "5s", 3725000 → "1h 2m". */
export function formatMs(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${s % 60}s`
  return `${Math.floor(m / 60)}h ${m % 60}m`
}

const host = (u: string) => {
  if (!u) return ''
  try {
    return new URL(/^https?:\/\//.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, '')
  } catch {
    return u
  }
}

const PAGE_SEP = '__'

function view(row: JobRow, now: number): JobView {
  const kind = kindOf(row.scan_id)
  const { ms, running } = timeTaken(row, now)
  return {
    id: row.id,
    kind,
    store: host(row.url),
    email: row.email || '',
    status: row.status,
    step: row.step ?? null,
    error: row.error ?? null,
    createdAt: row.created_at,
    ms,
    running,
    alerted: !!row.alerted_at,
    test: isTestJob(row),
    link: kind === 'report' ? `/scan/report?id=${row.id}` : `/scan/results?id=${row.id}`,
    pages: [],
  }
}

const newestFirst = (a: JobView, b: JobView) => b.createdAt.localeCompare(a.createdAt)

/**
 * One row per scan or report, newest first. Report pages (scan_id <parent>__<page>) sit under their
 * report; a page whose report is not in `rows` shows as its own row. Prospects are left out.
 */
export function groupJobs(rows: JobRow[], now: number): JobView[] {
  const kept = rows.filter((r) => !r.answers?.prospect)
  const parents = new Map<string, JobView>()
  const top: JobView[] = []
  for (const r of kept) {
    if (r.scan_id.includes(PAGE_SEP)) continue
    const v = view(r, now)
    parents.set(r.scan_id, v)
    top.push(v)
  }
  for (const r of kept) {
    const cut = r.scan_id.indexOf(PAGE_SEP)
    if (cut < 0) continue
    const parent = parents.get(r.scan_id.slice(0, cut))
    if (parent) parent.pages.push(view(r, now))
    else top.push(view(r, now))
  }
  for (const v of top) v.pages.sort(newestFirst)
  return top.sort(newestFirst)
}

// a cell starting with = + - @ would run as a formula when pasted into a spreadsheet
const cell = (x: string | number | null | undefined) => { const t = String(x ?? '').replace(/[\t\r\n]+/g, ' ').trim(); return /^[=+\-@]/.test(t) ? `'${t}` : t }

function line(v: JobView): string {
  return [v.store, v.kind, v.status, v.step, v.error, Math.round(v.ms / 1000), v.createdAt].map(cell).join('\t')
}

/** The problem list: one line per row, plus one per failed report page. Paste into a sheet. */
export function toTsv(views: JobView[]): string {
  const out = ['store\tkind\tstatus\tstep\terror\tseconds\tcreated']
  for (const v of views) {
    out.push(line(v))
    for (const p of v.pages) if (p.status === 'failed') out.push(line(p))
  }
  return out.join('\n')
}

/** One page of `items` (1-based, `size` per page). An out-of-range page is clamped to the nearest real one. */
export function paginate<T>(items: T[], page: number, size: number): { items: T[]; page: number; pages: number; from: number; to: number; total: number } {
  const total = items.length
  const pages = Math.max(1, Math.ceil(total / size))
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages)
  const start = (p - 1) * size
  const slice = items.slice(start, start + size)
  return { items: slice, page: p, pages, from: total ? start + 1 : 0, to: start + slice.length, total }
}

/** "YYYY-MM-DD" from a date input, or null when empty or not a real day. */
function day(s: string | null | undefined): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '')
  if (!m) return null
  const y = +m[1], mo = +m[2], d = +m[3]
  const t = new Date(y, mo - 1, d)
  return t.getFullYear() === y && t.getMonth() === mo - 1 && t.getDate() === d ? { y, m: mo, d } : null
}

/**
 * The picked days as instants in the browser's own time zone: `from` at 00:00 of its day, `to` at
 * 00:00 of the day after (exclusive), so "to = 14 Dec" includes all of 14 Dec. Empty or invalid → left out.
 */
export function dayRange(from: string, to: string): { from?: string; to?: string } {
  const a = day(from), b = day(to)
  return {
    ...(a ? { from: new Date(a.y, a.m - 1, a.d).toISOString() } : {}),
    ...(b ? { to: new Date(b.y, b.m - 1, b.d + 1).toISOString() } : {}),
  }
}

/** A query parameter as an ISO instant, or null when missing or not a date (never passed to the query as typed). */
export function isoOrNull(x: string | null | undefined): string | null {
  if (!x) return null
  const t = Date.parse(x)
  return Number.isFinite(t) ? new Date(t).toISOString() : null
}
