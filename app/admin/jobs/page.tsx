'use client'

// Jobs dashboard: the 50 newest free scans and paid reports, with status, step, time taken and error.
// Open with ?key=LAB_KEY. Data: app/api/admin/jobs. Read only, no auto refresh.
import Link from 'next/link'
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/base'
import { dayRange, formatMs, paginate, toTsv, type JobView } from '@/lib/scanJobs/jobsView'

type Filter = 'all' | 'failed' | 'test' | 'real'
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'failed', label: 'Failed' },
  { id: 'test', label: 'Test' },
  { id: 'real', label: 'Real' },
]

// jobs loaded from the API; the page shows them PAGE_SIZES[i] at a time
const LOAD = 200
const PAGE_SIZES = [10, 25, 50, 100] as const

const COLS = 'lg:grid-cols-[110px_60px_1.1fr_1.2fr_80px_80px_90px_1.6fr_60px_50px]'

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function badge(status: string) {
  if (status === 'done') return { fg: 'var(--result-pass-fg)', bg: 'var(--status-proven-bg)' }
  if (status === 'failed') return { fg: 'var(--result-fail-fg)', bg: 'var(--surface)' }
  return { fg: 'var(--status-finding-fg)', bg: 'var(--status-finding-bg)' }
}

export default function JobsPage() {
  const [key, setKey] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [jobs, setJobs] = useState<JobView[] | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [copied, setCopied] = useState(false)
  const [page, setPage] = useState(1)
  const [size, setSize] = useState<number>(PAGE_SIZES[0])
  // date picker: "YYYY-MM-DD" days, empty = no limit on that side
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  // only the newest request may fill the table (changing dates quickly: an older answer can arrive last)
  const reqId = useRef(0)

  const load = useCallback((k: string, f: Filter, fromDay: string, toDay: string) => {
    const id = ++reqId.current
    setLoading(true)
    const qs = new URLSearchParams({ filter: f, limit: String(LOAD), ...dayRange(fromDay, toDay) })
    if (k) qs.set('key', k)
    return fetch(api(`/admin/jobs?${qs.toString()}`), { cache: 'no-store' })
      .then(async (r) => {
        const d = await r.json()
        if (!r.ok) throw new Error(d.error || String(r.status))
        if (id !== reqId.current) return
        setJobs(d.jobs)
        setPage(1)
        setError('')
      })
      .catch((e) => { if (id === reqId.current) setError(String(e.message || e)) })
      .finally(() => { if (id === reqId.current) setLoading(false) })
  }, [])

  useEffect(() => {
    setKey(new URLSearchParams(window.location.search).get('key') || '')
  }, [])

  useEffect(() => {
    if (key !== null) load(key, filter, from, to)
  }, [key, filter, from, to, load])

  const copy = () => {
    if (!jobs) return
    navigator.clipboard.writeText(toTsv(jobs)).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  const q = key ? `?key=${encodeURIComponent(key)}` : ''
  const view = paginate(jobs || [], page, size)

  return (
    <main className="min-h-screen bg-[var(--bg)] px-[var(--gutter)] py-10 font-[family-name:var(--font-body)] text-[var(--text)]">
      <div className="mx-auto flex max-w-[1300px] flex-col gap-8">
        <header className="flex flex-col gap-2">
          <span className="flex gap-4 text-sm text-[var(--text-muted)]">
            <Link href={`/lab${q}`} className="hover:underline">← Lab</Link>
            <Link href={`/admin/leads${q}`} className="hover:underline">Leads →</Link>
          </span>
          <h1 className="font-[family-name:var(--font-display)] text-3xl font-extrabold tracking-[-0.02em]">Jobs</h1>
          <p className="text-sm opacity-70">
            The last {LOAD} scans and reports{from || to ? ' in the chosen dates' : ''}. Filters apply to these {LOAD}.
          </p>
          <p className="max-w-[680px] text-sm leading-relaxed text-[var(--text-muted)]">
            The newest free scans and paid reports, newest first. Report pages sit under their report. Step is the last step the job reached (empty until the step migration is run). Prospects are left out.
          </p>
        </header>

        {error && <p className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--result-fail-fg)]">Could not load jobs: {error}</p>}
        {!jobs && !error && <p className="text-sm text-[var(--text-muted)]">Loading…</p>}

        <section className="flex flex-wrap items-center gap-2">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" onClick={() => setFilter(f.id)} className="rounded-[var(--radius-pill)] border border-[var(--border)] px-3 py-1 text-xs font-semibold" style={{ background: filter === f.id ? 'var(--text)' : 'var(--surface)', color: filter === f.id ? 'var(--surface)' : 'var(--text)' }}>
              {f.label}
            </button>
          ))}
          <span className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
            <label className="flex items-center gap-1">
              From
              <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--text)]" />
            </label>
            <label className="flex items-center gap-1">
              To
              <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--text)]" />
            </label>
            {(from || to) && (
              <button type="button" className="text-xs font-semibold underline" onClick={() => { setFrom(''); setTo('') }}>
                Clear dates
              </button>
            )}
          </span>
          <span className="ml-auto flex gap-2">
            <button type="button" className="cxo-btn cxo-btn-ghost" onClick={copy} disabled={!jobs || jobs.length === 0}>
              {copied ? 'Copied' : 'Copy as table'}
            </button>
            <button type="button" className="cxo-btn cxo-btn-ghost" onClick={() => key !== null && load(key, filter, from, to)} disabled={loading}>
              {loading ? 'Loading…' : 'Refresh'}
            </button>
          </span>
        </section>

        {jobs && (
          <section className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]">
            <div className={`hidden gap-3 border-b border-[var(--border)] px-4 py-2 text-xs font-semibold text-[var(--text-muted)] lg:grid ${COLS}`}>
              <span>Time</span>
              <span>Kind</span>
              <span>Store</span>
              <span>Email</span>
              <span>Status</span>
              <span>Step</span>
              <span>Time taken</span>
              <span>Error</span>
              <span>Alerted</span>
              <span>Open</span>
            </div>
            {jobs.length === 0 && <p className="px-4 py-6 text-sm text-[var(--text-muted)]">No jobs match.</p>}
            <div className="divide-y divide-[var(--border)]">
              {view.items.map((j) => {
                const isOpen = !!open[j.id]
                return (
                  <Fragment key={j.id}>
                    <Row job={j} toggle={j.pages.length ? () => setOpen((m) => ({ ...m, [j.id]: !isOpen })) : undefined} isOpen={isOpen} />
                    {isOpen && (
                      <div className="divide-y divide-[var(--border)] border-t border-[var(--border)] bg-[var(--bg-subtle)]">
                        {j.pages.map((p) => (
                          <Row key={p.id} job={p} nested />
                        ))}
                      </div>
                    )}
                  </Fragment>
                )
              })}
            </div>
            {view.total > 0 && (
              <nav className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] px-4 py-3 text-sm" aria-label="Pages">
                <span className="flex items-center gap-3 text-[var(--text-muted)]">
                  <label className="flex items-center gap-2 text-xs">
                    Per page
                    <select
                      value={size}
                      onChange={(e) => { setSize(Number(e.target.value)); setPage(1) }}
                      className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--text)]"
                    >
                      {PAGE_SIZES.map((n) => (
                        <option key={n} value={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                  <span>
                    {view.from}–{view.to} of {view.total}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <button type="button" className="cxo-btn cxo-btn-ghost" onClick={() => setPage(view.page - 1)} disabled={view.page <= 1}>
                    ← Previous
                  </button>
                  <span className="text-xs text-[var(--text-muted)]">
                    Page {view.page} of {view.pages}
                  </span>
                  <button type="button" className="cxo-btn cxo-btn-ghost" onClick={() => setPage(view.page + 1)} disabled={view.page >= view.pages}>
                    Next →
                  </button>
                </span>
              </nav>
            )}
          </section>
        )}
      </div>
    </main>
  )
}

function Row({ job: j, toggle, isOpen, nested }: { job: JobView; toggle?: () => void; isOpen?: boolean; nested?: boolean }) {
  const b = badge(j.status)
  const failedPages = j.pages.filter((p) => p.status === 'failed').length
  return (
    <div className={`grid grid-cols-2 gap-x-3 gap-y-1 px-4 py-3 text-sm lg:items-center ${COLS}`}>
      <span className="text-[var(--text-muted)]">{when(j.createdAt)}</span>
      <span className="text-xs">
        {toggle ? (
          <button type="button" onClick={toggle} className="font-semibold underline">
            {isOpen ? '▾' : '▸'} {j.kind === 'report' ? 'Report' : 'Free'}
          </button>
        ) : nested ? (
          <span className="text-[var(--text-muted)]">↳ page</span>
        ) : (
          <span>{j.kind === 'report' ? 'Report' : 'Free'}</span>
        )}
        {toggle && <span className="block text-[var(--text-muted)]">{j.pages.length} pages{failedPages ? `, ${failedPages} failed` : ''}</span>}
      </span>
      <span className="min-w-0 truncate font-semibold">
        {j.store || '–'}
        {j.test && <span className="ml-2 rounded-[var(--radius-pill)] bg-[var(--status-test-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--status-test-fg)]">Test</span>}
      </span>
      <span className="min-w-0 truncate text-xs text-[var(--text-muted)]">{j.email || '–'}</span>
      <span className="w-fit rounded-[var(--radius-pill)] border border-[var(--border)] px-2.5 py-0.5 text-xs font-semibold" style={{ background: b.bg, color: b.fg }}>
        {j.status}
      </span>
      <span className="text-xs">{j.step || '–'}</span>
      <span className="text-xs">{j.running ? `running ${formatMs(j.ms)}` : formatMs(j.ms)}</span>
      <span className="col-span-2 min-w-0 truncate text-xs text-[var(--result-fail-fg)] lg:col-span-1" title={j.error || undefined}>
        {j.error || ''}
      </span>
      <span className="text-xs">{j.alerted ? 'yes' : 'no'}</span>
      <a href={j.link} target="_blank" rel="noreferrer" className="text-xs font-semibold underline">
        Open ↗
      </a>
    </div>
  )
}
