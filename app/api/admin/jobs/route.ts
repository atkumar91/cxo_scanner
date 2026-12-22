// Admin jobs API: the newest (?limit=, default 50, max 200) free scans and paid reports (pages folded under their report), with
// status, step, time taken and error. Behind LAB_KEY, like the leads dashboard. Reads only, except that
// free scans stuck open for hours are marked failed first (lib/scanJobs/closeStale).
import { NextRequest, NextResponse } from 'next/server'
import { groupJobs, isoOrNull, type JobRow, type JobView } from '@/lib/scanJobs/jobsView'
import { closeStaleScans } from '@/lib/scanJobs/closeStale'

/** Jobs hold real emails: never open without the key, previews included. */
function allowed(key: string | null) {
  const expected = process.env.LAB_KEY?.trim()
  // on a laptop (npm run dev) with no LAB_KEY: open, like the lab. Never on previews or production:
  // those are public links and the jobs hold real emails.
  if (!expected) return process.env.NODE_ENV === 'development' && !process.env.VERCEL_ENV
  return expected.length >= 24 && key === expected
}

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const runtime = 'nodejs'

const BASE_COLS = 'id,scan_id,created_at,updated_at,email,url,status,error,answers'
// added by supabase/scan_jobs_reliability.sql: may not exist yet
const NEW_COLS = 'step,alerted_at'
// newest top-level jobs to load: ?limit= (the page asks for MAX_LIMIT and pages through them itself)
const DEFAULT_LIMIT = 50
const MAX_LIMIT = 200
// report parents per or() filter: keeps the request URL short
const CHUNK = 50

type Filter = 'all' | 'failed' | 'test' | 'real'
const FILTERS: Filter[] = ['all', 'failed', 'test', 'real']

/** Postgres / PostgREST answer for a column the migration has not added yet. */
const missingColumn = (msg: string) => /column .* does not exist|could not find the .* column/i.test(msg)

async function client() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Supabase is not configured')
  const { createClient } = await import('@supabase/supabase-js')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}
type Sb = Awaited<ReturnType<typeof client>>

/** Runs the query with step/alerted_at, and again without them if the columns are not there yet. */
async function withFallback(run: (cols: string) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<JobRow[]> {
  let { data, error } = await run(`${BASE_COLS},${NEW_COLS}`)
  if (error && missingColumn(error.message)) ({ data, error } = await run(BASE_COLS))
  if (error) throw new Error(error.message)
  return (data || []) as JobRow[]
}

type Range = { from: string | null; to: string | null }

async function loadRows(sb: Sb, limit: number, range: Range): Promise<JobRow[]> {
  // newest top-level jobs: no report pages (scan_id with "__"), no outbound prospects
  // ?from= / ?to=: created_at in [from, to), in the query itself (uses the created_at index)
  const top = await withFallback((cols) => {
    let q = sb
      .from('scan_jobs')
      .select(cols)
      .not('scan_id', 'like', '%\\_\\_%')
      .not('scan_id', 'like', 'prospect\\_%')
    if (range.from) q = q.gte('created_at', range.from)
    if (range.to) q = q.lt('created_at', range.to)
    return q.order('created_at', { ascending: false }).limit(limit)
  })
  // their report pages, a few queries of CHUNK reports each, in parallel. Only ids safe to put in a PostgREST or() filter.
  const parents = top.map((r) => r.scan_id).filter((s) => s.startsWith('report_') && /^[A-Za-z0-9_-]+$/.test(s))
  if (!parents.length) return top
  const chunks: string[][] = []
  for (let i = 0; i < parents.length; i += CHUNK) chunks.push(parents.slice(i, i + CHUNK))
  const pages = (await Promise.all(chunks.map((part) => withFallback((cols) =>
    sb
      .from('scan_jobs')
      .select(cols)
      .or(part.map((p) => `scan_id.like.${p}__%`).join(','))
      .order('created_at', { ascending: false })
      .limit(1000),
  )))).flat()
  // "_" is a LIKE wildcard: keep only real pages of these reports
  const wanted = pages.filter((r) => parents.some((p) => r.scan_id.startsWith(`${p}__`)))
  return [...top, ...wanted]
}

function applyFilter(views: JobView[], filter: Filter): JobView[] {
  if (filter === 'failed') return views.filter((v) => v.status === 'failed' || v.pages.some((p) => p.status === 'failed'))
  if (filter === 'test') return views.filter((v) => v.test)
  if (filter === 'real') return views.filter((v) => !v.test)
  return views
}

export async function GET(req: NextRequest) {
  if (!allowed(req.nextUrl.searchParams.get('key'))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const asked = req.nextUrl.searchParams.get('filter') as Filter | null
  const filter: Filter = asked && FILTERS.includes(asked) ? asked : 'all'
  const n = Math.floor(Number(req.nextUrl.searchParams.get('limit')))
  const limit = Number.isFinite(n) && n > 0 ? Math.min(n, MAX_LIMIT) : DEFAULT_LIMIT
  try {
    const sp = req.nextUrl.searchParams
    // close scans stuck open for hours first, so none shows "running" for ever (no retry, no email, no credit)
    await closeStaleScans().catch((e) => console.warn('[jobs] close stale failed', e))
    const rows = await loadRows(await client(), limit, { from: isoOrNull(sp.get('from')), to: isoOrNull(sp.get('to')) })
    return NextResponse.json({ jobs: applyFilter(groupJobs(rows, Date.now()), filter) })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message || e) }, { status: 500 })
  }
}
