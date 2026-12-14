'use client'

// From the weekly accuracy email: one checkpoint and one "Promote to Live" button (click 2 of 2). Works with the
// lab key, or with the email's signed one-checkpoint link (lib/lab/promoteToken.ts) when the key isn't in the URL.
import { useEffect, useState } from 'react'
import { api } from '@/lib/base'

type Info = { id: string; title: string; status: string; labelled: number; agree: number }

export function PromoteCard({ checkpoint, labKey, exp, t }: { checkpoint: string; labKey: string; exp: string; t: string }) {
  const [info, setInfo] = useState<Info | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'saving' | 'done' | 'error'>('loading')
  const [error, setError] = useState('')
  const auth = labKey ? `key=${encodeURIComponent(labKey)}` : `exp=${encodeURIComponent(exp)}&t=${encodeURIComponent(t)}`

  useEffect(() => {
    fetch(api(`/lab/promote?checkpoint=${encodeURIComponent(checkpoint)}&${auth}`))
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || String(r.status)); setInfo(d); setState('ready') })
      .catch((e) => { setError(String(e.message || e)); setState('error') })
  }, [checkpoint, auth])

  const promote = async () => {
    if (!info) return
    setState('saving')
    const r = await fetch(api(`/lab/promote${labKey ? `?key=${encodeURIComponent(labKey)}` : ''}`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: info.id, action: 'live', title: info.title, score: info.labelled ? `${info.agree}/${info.labelled}` : undefined, ...(labKey ? {} : { exp: Number(exp), t }) }),
    }).catch(() => null)
    const d = r ? await r.json().catch(() => ({})) : {}
    if (!r || !r.ok) { setError(d.error || 'Not promoted. Try again, or open the lab with your key.'); setState('error'); return }
    setState('done')
  }

  const box = 'flex flex-col gap-3 rounded-[var(--radius-lg)] border-2 border-[var(--result-pass-fg)] bg-[var(--surface)] p-5'
  if (state === 'loading') return <section className={box}><p className="text-sm text-[var(--text-muted)]">Loading the checkpoint…</p></section>
  if (!info) return <section className={box}><p className="text-sm text-[var(--text)]">This link has expired or is not valid: open the lab with your key.</p>{error && <p className="text-xs text-[var(--text-muted)]">{error}</p>}</section>
  const pct = info.labelled ? `${Math.round((100 * info.agree) / info.labelled)}% on ${info.labelled} stores` : 'no labels yet'
  return (
    <section className={box} aria-label="Promote from the weekly email">
      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">From the weekly accuracy email</span>
      <h2 className="text-lg font-bold leading-snug text-[var(--text)]">{info.title}</h2>
      <p className="text-sm text-[var(--text-muted)]">Now {info.status || 'unknown'} · {pct}</p>
      {state === 'done' ? (
        <p className="text-sm font-semibold text-[var(--result-pass-fg)]">Promoted: it is Live. Scans use it within minutes.</p>
      ) : info.status === 'Live' ? (
        <p className="text-sm text-[var(--text)]">Already Live: nothing to do.</p>
      ) : (
        <button type="button" disabled={state === 'saving'} onClick={promote} className="cxo-btn cxo-btn-primary self-start">
          {state === 'saving' ? 'Promoting…' : 'Promote to Live'}
        </button>
      )}
      {state === 'error' && <p className="text-sm text-[var(--result-fail-fg)]">{error}</p>}
    </section>
  )
}
