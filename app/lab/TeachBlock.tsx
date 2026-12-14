'use client'

// Lab home: a checkpoint's teaching examples (Louis's past corrections, lib/scanV2/examples.ts), its last
// measurement (accuracy before → after) and whether the judge uses them. Measuring costs tokens: the page
// always shows the estimate first and runs only on a second click.
import { useState } from 'react'
import { api } from '@/lib/base'
import type { TeachExample, TeachSet } from '@/lib/scanV2/examples'

export type LabTeachSet = Omit<TeachSet, 'examples'> & { examples: (TeachExample & { imageUrl?: string })[] }
const WORD: Record<string, string> = { pass: 'Pass', fail: 'Fail', na: 'Not relevant' }
const pct = (a: number, n: number) => (n ? `${Math.round((a / n) * 100)}%` : '–')

/** One line for the collapsed row: "examples 2/3 · on · 62% → 81%". */
export function TeachSummary({ set }: { set?: LabTeachSet }) {
  if (!set?.examples.length) return null
  const m = set.measured
  return (
    <span className="text-xs text-[var(--text-muted)]" title="Teaching examples (Louis's past corrections shown to the AI)">
      examples {set.examples.length}/3 · {set.active ? <b className="text-[var(--result-pass-fg)]">on</b> : m ? 'off' : 'not measured'}
      {m ? ` · ${pct(m.before.agree, m.before.labelled)} → ${pct(m.after.agree, m.after.labelled)}` : ''}
    </span>
  )
}

/** The expanded row's block: examples, remove, measure (estimate first), on / off. */
export function TeachBlock({ checkpoint, set, labKey, onChange }: { checkpoint: string; set?: LabTeachSet; labKey: string; onChange: (set: LabTeachSet | null) => void }) {
  const [state, setState] = useState('')
  const [estimate, setEstimate] = useState<{ scans: number; calls: number; estimatedUsd: number } | null>(null)
  const k = labKey ? `?key=${encodeURIComponent(labKey)}` : ''
  const call = async (path: string, init: RequestInit) => {
    const r = await fetch(api(`/lab/teach${path}${k}`), { headers: { 'Content-Type': 'application/json' }, ...init }).catch(() => null)
    const d = r ? await r.json().catch(() => ({})) : {}
    if (!r || !r.ok) throw new Error(d.error || 'Not saved')
    return d
  }
  // the API returns the set without image links: keep the ones already loaded
  const withUrls = (next: TeachSet): LabTeachSet => ({ ...next, examples: next.examples.map((e) => ({ ...e, imageUrl: set?.examples.find((x) => x.id === e.id)?.imageUrl })) })
  const run = async (fn: () => Promise<void>) => {
    setState('Working…')
    try { await fn(); setState('') } catch (e) { setState(String((e as Error).message || e)) }
  }
  const remove = (id: string) => run(async () => {
    const r = await fetch(api(`/lab/teach${k}${k ? '&' : '?'}checkpoint=${encodeURIComponent(checkpoint)}&id=${encodeURIComponent(id)}`), { method: 'DELETE' })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error || 'Not removed')
    onChange(d.set.examples.length ? withUrls(d.set) : null)
  })
  const measure = (confirm: boolean) => run(async () => {
    const d = await call('/measure', { method: 'POST', body: JSON.stringify({ checkpoint, confirm }) })
    if (!confirm) return setEstimate(d)
    setEstimate(null)
    onChange(withUrls(d.set))
  })
  const toggle = (active: boolean) => run(async () => {
    const d = await call('/active', { method: 'POST', body: JSON.stringify({ checkpoint, active }) })
    onChange(withUrls(d.set))
  })

  if (!set?.examples.length)
    return <p className="text-xs text-[var(--text-muted)]">No teaching examples yet. Open a mismatch below and use &ldquo;Teach the AI&rdquo; on the screenshot.</p>
  const m = set.measured
  return (
    <div className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-sm font-semibold">Teaching examples ({set.examples.length}/3)</span>
        <span className="text-xs text-[var(--text-muted)]">
          {set.active ? 'the judge uses them' : 'the judge does not use them'}
          {m ? ` · measured ${new Date(m.at).toLocaleDateString('en-GB')} on ${m.scans} scans: ${pct(m.before.agree, m.before.labelled)} (${m.before.agree}/${m.before.labelled}) → ${pct(m.after.agree, m.after.labelled)} (${m.after.agree}/${m.after.labelled}), $${m.costUsd}` : ' · not measured yet'}
        </span>
      </div>
      <div className="flex flex-wrap gap-3">
        {set.examples.map((e) => (
          <figure key={e.id} className="flex w-56 flex-col gap-1 text-xs">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {e.imageUrl ? <img src={e.imageUrl} alt="" loading="lazy" className="max-h-40 w-full rounded border border-[var(--border)] object-contain" /> : <span className="text-[var(--text-muted)]">image link expired: reload</span>}
            <figcaption><b>{WORD[e.answer] || e.answer}</b>: {e.why} <span className="text-[var(--text-muted)]">({e.store}{e.aiAnswer ? `, AI said ${WORD[e.aiAnswer] || e.aiAnswer}` : ''})</span></figcaption>
            <button type="button" onClick={() => remove(e.id)} className="self-start text-[var(--text-muted)] underline">Remove</button>
          </figure>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {!estimate && <button type="button" className="cxo-btn cxo-btn-ghost" disabled={state === 'Working…'} onClick={() => measure(false)}>Measure</button>}
        {estimate && (
          <>
            <span className="text-xs">Judges this checkpoint again on {estimate.scans} labelled scans, with and without the examples (the AI&apos;s own answer, before guards and second looks): about {estimate.calls} AI calls, ≈ ${estimate.estimatedUsd}. Takes up to 4 minutes.</span>
            <button type="button" className="cxo-btn cxo-btn-primary" disabled={!estimate.scans || state === 'Working…'} onClick={() => measure(true)}>Run</button>
            <button type="button" className="text-xs underline" onClick={() => setEstimate(null)}>Cancel</button>
          </>
        )}
        {set.active
          ? <button type="button" className="cxo-btn cxo-btn-ghost" onClick={() => toggle(false)} title="Real scans stop using them within 10 minutes (each server keeps them cached that long)">Turn off</button>
          : m && <button type="button" className="cxo-btn cxo-btn-ghost" onClick={() => toggle(true)} title="Allowed only when the last measurement showed they help a checkpoint under 90%">Turn on</button>}
        {state && <span className="text-xs text-[var(--text-muted)]">{state}</span>}
      </div>
    </div>
  )
}
