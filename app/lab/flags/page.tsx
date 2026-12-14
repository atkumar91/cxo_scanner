'use client'

// Lab: findings store owners flagged as wrong ("This looks wrong" on the results page and the report),
// grouped by checkpoint, newest first, with the screenshots the AI judged. Undecided ones by default.
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/base'
import type { LabFlag } from '@/lib/lab/flagRules'

type Group = { checkpoint: string; title: string; flags: LabFlag[] }
const WORD: Record<string, string> = { pass: 'Pass', fail: 'Fail', na: 'Not relevant', unknown: "Couldn't check" }
const SOURCE: Record<string, string> = { free: 'free scan', report: 'paid report', test: 'test scan' }
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** The screenshots of the flagged scan, loaded when the flag is opened (a scan holds 20+ images). */
function Shots({ labId, k }: { labId: string; k: string }) {
  const [images, setImages] = useState<string[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    fetch(api(`/lab/flags/images?labId=${encodeURIComponent(labId)}${k ? `&key=${encodeURIComponent(k)}` : ''}`))
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || String(r.status)); setImages(d.images || []) })
      .catch((e) => setError(String(e.message || e)))
  }, [labId, k])
  if (error) return <p className="text-sm text-[var(--result-fail-fg)]">{error}</p>
  if (!images) return <p className="text-sm text-[var(--text-muted)]">Loading screenshots…</p>
  if (!images.length) return <p className="text-sm text-[var(--text-muted)]">No screenshots saved for this scan.</p>
  return (
    <div className="flex gap-2 overflow-x-auto pb-2">
      {images.map((src) => (
        // eslint-disable-next-line @next/next/no-img-element
        <a key={src} href={src} target="_blank" rel="noreferrer" className="shrink-0"><img src={src} alt="" loading="lazy" className="h-56 w-auto rounded-[var(--radius-md)] border border-[var(--border)]" /></a>
      ))}
    </div>
  )
}

// one decision at a time: labels of one scan are read, changed and written back, so two at once could lose one
let decisions: Promise<unknown> = Promise.resolve()
const oneAtATime = <T,>(job: () => Promise<T>): Promise<T> => { const run = decisions.then(job, job); decisions = run.catch(() => {}); return run }

/** AI was right / AI was wrong: saved as a lab label (pass, fail or not relevant), with an optional why. */
function Decide({ f, k, onDone }: { f: LabFlag; k: string; onDone: (flag: LabFlag, note: string) => void }) {
  const [why, setWhy] = useState('')
  const [pick, setPick] = useState<'' | 'pass' | 'fail' | 'na'>('')
  const [state, setState] = useState('')
  // the right answer must be picked when "wrong" doesn't say it (not relevant, couldn't check), or to say "not relevant"
  const needsPick = f.answer === 'na' || f.answer === 'unknown'
  const send = async (verdict: 'right' | 'wrong' | 'undo') => {
    setState('saving')
    const r = await oneAtATime(() => fetch(api(`/lab/flags/decide${k ? `?key=${encodeURIComponent(k)}` : ''}`), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ labId: f.labId, checkpoint: f.checkpoint, verdict, label: verdict === 'wrong' && pick ? pick : undefined, why }) }))
    const d = await r.json().catch(() => ({}))
    if (!r.ok) return setState(d.error || 'Not saved')
    setState('')
    onDone(d.flag, verdict === 'undo' ? 'Undone' : d.label ? `Labelled ${WORD[d.label]}${d.replaced ? ` (replaced ${WORD[d.replaced] || d.replaced})` : ''}` : 'Decided, no label (couldn\'t check)')
  }
  if (f.decision) return <button type="button" disabled={state === 'saving'} onClick={() => send('undo')} className="self-start text-sm text-[var(--text-muted)] underline">Undo decision</button>
  const others = (['pass', 'fail', 'na'] as const).filter((x) => x !== f.answer)
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2">
      <input value={why} onChange={(e) => setWhy(e.target.value)} maxLength={500} placeholder="Why, in one line (optional)" className="min-w-0 flex-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm" />
      <button type="button" disabled={state === 'saving'} onClick={() => send('right')} className="cxo-btn cxo-btn-ghost">AI was right</button>
      <select value={pick} onChange={(e) => setPick(e.target.value as typeof pick)} aria-label="The right answer" className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm">
        <option value="">{needsPick ? 'Right answer…' : `Right answer: ${WORD[others[0]]}`}</option>
        {others.map((x) => <option key={x} value={x}>{WORD[x]}</option>)}
      </select>
      <button type="button" disabled={state === 'saving' || (needsPick && !pick)} onClick={() => send('wrong')} className="cxo-btn cxo-btn-ghost">AI was wrong</button>
      {state && state !== 'saving' && <span className="text-xs text-[var(--result-fail-fg)]">{state}</span>}
    </div>
  )
}

function FlagRow({ f: initial, k, q }: { f: LabFlag; k: string; q: string }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState(initial)
  const [note, setNote] = useState('')
  return (
    <div className="flex flex-col gap-1.5 px-4 py-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        {/^https?:\/\//i.test(f.url) ? <a href={f.url} target="_blank" rel="noreferrer" className="text-sm font-semibold underline">{host(f.url)}</a> : <span className="text-sm font-semibold">{host(f.url) || '(no link)'}</span>}
        <span className="rounded-[var(--radius-pill)] bg-[var(--bg)] px-2 py-0.5 text-xs text-[var(--text-muted)]">{SOURCE[f.source] || f.source}</span>
        <span className="text-sm text-[var(--text-muted)]">{day(f.updatedAt)}</span>
        <span className="text-sm">AI said: <b>{WORD[f.answer] || f.answer}</b></span>
        {f.decision && <span className="text-sm text-[var(--text-muted)]">decided: AI was {f.decision.verdict}{f.decision.label ? `, labelled ${WORD[f.decision.label]}` : ''}</span>}
        <button type="button" onClick={() => setOpen((o) => !o)} className="ml-auto text-sm text-[var(--text-muted)] underline">{open ? 'Close' : 'Open'}</button>
      </div>
      <p className="text-sm leading-relaxed text-[var(--text-muted)]">AI&apos;s reason: {f.reason || '(none)'}</p>
      <p className="text-sm leading-relaxed">{f.comment ? <>Customer: &ldquo;{f.comment}&rdquo;</> : <span className="text-[var(--text-muted)]">No comment</span>}</p>
      <Decide f={f} k={k} onDone={(next, n) => { setF(next); setNote(n) }} />
      {note && <p className="text-xs text-[var(--text-muted)]">{note}</p>}
      {open && (
        <div className="mt-2 flex flex-col gap-2">
          <Shots labId={f.labId} k={k} />
          <Link href={`/lab/${f.labId}${q}${q ? '&' : '?'}reveal=1#${f.checkpoint}`} className="text-sm text-[var(--text-muted)] underline">Open the whole scan in the lab</Link>
        </div>
      )}
    </div>
  )
}

export default function Flags() {
  const [key, setKey] = useState('')
  const [all, setAll] = useState(false)
  const [checkpoint, setCheckpoint] = useState('')
  const [groups, setGroups] = useState<Group[] | null>(null)
  const [error, setError] = useState('')
  const load = useCallback((k: string, everything: boolean, cp: string) => {
    setGroups(null)
    const p = new URLSearchParams()
    if (k) p.set('key', k)
    if (everything) p.set('all', '1')
    if (cp) p.set('checkpoint', cp)
    fetch(api(`/lab/flags?${p}`))
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || String(r.status)); setGroups(d.groups || []) })
      .catch((e) => setError(String(e.message || e)))
  }, [])
  useEffect(() => {
    const s = new URLSearchParams(window.location.search)
    const k = s.get('key') || ''
    const cp = s.get('checkpoint') || ''
    setKey(k)
    setCheckpoint(cp)
    load(k, false, cp)
  }, [load])
  const q = key ? `?key=${encodeURIComponent(key)}` : ''
  const count = groups?.reduce((n, g) => n + g.flags.length, 0) ?? 0
  return (
    <main className="min-h-screen bg-[var(--bg)] px-[var(--gutter)] py-8 font-[family-name:var(--font-body)] text-[var(--text)]">
      <div className="mx-auto flex max-w-[1100px] flex-col gap-6">
        <header className="flex flex-col gap-2">
          <Link href={`/lab${q}`} className="text-sm text-[var(--text-muted)] hover:underline">← Lab</Link>
          <h1 className="font-[family-name:var(--font-display)] text-[32px] font-bold tracking-[-0.03em]">Flags</h1>
          <p className="max-w-[720px] text-sm leading-relaxed text-[var(--text-muted)]">
            Findings store owners marked &ldquo;This looks wrong&rdquo;, on the free results page and in the full report. Decide each one: the decision becomes a lab label and counts in the accuracy table.
          </p>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <button type="button" onClick={() => { setAll(false); load(key, false, checkpoint) }} className={`cxo-btn ${all ? 'cxo-btn-ghost' : 'cxo-btn-primary'}`}>Undecided</button>
            <button type="button" onClick={() => { setAll(true); load(key, true, checkpoint) }} className={`cxo-btn ${all ? 'cxo-btn-primary' : 'cxo-btn-ghost'}`}>All</button>
            {checkpoint && <Link href={`/lab/flags${q}`} className="text-[var(--text-muted)] underline">Show every checkpoint</Link>}
          </div>
        </header>
        {error && <p className="text-sm text-[var(--result-fail-fg)]">Could not load: {error}</p>}
        {!groups && !error && <p className="text-sm text-[var(--text-muted)]">Loading…</p>}
        {groups && !groups.length && <p className="text-sm text-[var(--text-muted)]">{all ? 'No flags yet.' : 'No undecided flags.'}</p>}
        {groups?.map((g) => (
          <section key={g.checkpoint} className="flex flex-col gap-3">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-bold">
              {g.title} <span className="text-base font-normal text-[var(--text-muted)]">({g.flags.length}{all ? `, ${g.flags.filter((f) => !f.decision).length} undecided` : ''})</span>
            </h2>
            <div className="flex flex-col divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]">
              {g.flags.map((f) => <FlagRow key={`${f.labId}-${f.checkpoint}`} f={f} k={key} q={q} />)}
            </div>
          </section>
        ))}
        {groups && count > 0 && <p className="text-xs text-[var(--text-muted)]">{count} flag{count === 1 ? '' : 's'} shown.</p>}
      </div>
    </main>
  )
}
