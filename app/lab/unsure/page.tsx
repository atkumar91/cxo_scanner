'use client'

// Lab: labels marked Unsure, with the labeller's reason. Louis settles each by labelling it (the item leaves the
// list once it is no longer Unsure); a recurring reason usually means the rule text needs rewriting in Airtable.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { api } from '@/lib/base'

type Item = { scan: string; url: string; checkpoint: string; title: string; note: string; createdAt: string }
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }

export default function Unsure() {
  const [key, setKey] = useState('')
  const [items, setItems] = useState<Item[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get('key') || ''
    setKey(k)
    fetch(api(`/lab/unsure${k ? `?key=${encodeURIComponent(k)}` : ''}`))
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || String(r.status)); setItems(d.items) })
      .catch((e) => setError(String(e.message || e)))
  }, [])
  const q = key ? `key=${encodeURIComponent(key)}` : ''
  return (
    <main className="min-h-screen bg-[var(--bg)] px-[var(--gutter)] py-8 font-[family-name:var(--font-body)] text-[var(--text)]">
      <div className="mx-auto flex max-w-[1100px] flex-col gap-6">
        <header className="flex flex-col gap-2">
          <Link href={`/lab${q ? `?${q}` : ''}`} className="text-sm text-[var(--text-muted)] hover:underline">← Lab</Link>
          <h1 className="font-[family-name:var(--font-display)] text-[32px] font-bold tracking-[-0.03em]">Unsure labels</h1>
          <p className="max-w-[720px] text-sm leading-relaxed text-[var(--text-muted)]">
            Checkpoints a labeller marked Unsure, with their reason. Open one and label it; it leaves this list. The same reason on many stores usually means the rule text needs rewriting.
          </p>
        </header>
        {error && <p className="text-sm text-[var(--result-fail-fg)]">Could not load: {error}</p>}
        {!items && !error && <p className="text-sm text-[var(--text-muted)]">Loading…</p>}
        {items && !items.length && <p className="text-sm text-[var(--text-muted)]">No Unsure labels.</p>}
        {items && items.length > 0 && (
          <div className="flex flex-col divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]">
            {items.map((it) => (
              <div key={`${it.scan}-${it.checkpoint}`} className="flex flex-col gap-1 px-4 py-3">
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <span className="min-w-0 flex-1 text-sm font-semibold">{it.title}</span>
                  <Link href={`/lab/${it.scan}${q ? `?${q}` : ''}#${it.checkpoint}`} className="text-sm text-[var(--text-muted)] underline">{host(it.url)}</Link>
                  <span className="text-xs text-[var(--text-muted)]">{it.createdAt.slice(0, 10)}</span>
                </div>
                <p className="text-sm text-[var(--text-muted)]">{it.note ? <>&ldquo;{it.note}&rdquo;</> : 'No reason given (labelled before reasons were required)'}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
