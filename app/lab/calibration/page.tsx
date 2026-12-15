'use client'

// Lab: calibrate a second labeller against Louis. They label the same stores blind with /lab/<scan>?as=<name>
// (their labels are kept apart); this page shows the agreement and every disagreement to discuss. 90%+ over
// 3+ stores: they label alone, and Louis checks a sample.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { api } from '@/lib/base'

type Dis = { checkpoint: string; title: string; louis: string; other: string; louisNote: string; otherNote: string }
type ScanRow = { id: string; url: string; agree: number; compared: number; disagreements: Dis[] }
type Data = { as: string; overall: { rate: number | null; scans: number; ok: boolean }; scans: ScanRow[] }
const WORD: Record<string, string> = { pass: 'Pass', fail: 'Fail', na: 'Not relevant', skip: 'Unsure' }
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }
const pct = (a: number, n: number) => (n ? `${Math.round((a / n) * 100)}%` : '–')

export default function Calibration() {
  const [key, setKey] = useState('')
  const [as, setAs] = useState('')
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search)
    const k = sp.get('key') || ''
    const a = sp.get('as') || ''
    setKey(k)
    setAs(a)
    if (!a) return
    fetch(api(`/lab/calibration?as=${encodeURIComponent(a)}${k ? `&key=${encodeURIComponent(k)}` : ''}`))
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || String(r.status)); setData(d) })
      .catch((e) => setError(String(e.message || e)))
  }, [])
  const kq = key ? `key=${encodeURIComponent(key)}` : ''
  return (
    <main className="min-h-screen bg-[var(--bg)] px-[var(--gutter)] py-8 font-[family-name:var(--font-body)] text-[var(--text)]">
      <div className="mx-auto flex max-w-[1100px] flex-col gap-6">
        <header className="flex flex-col gap-2">
          <Link href={`/lab${kq ? `?${kq}` : ''}`} className="text-sm text-[var(--text-muted)] hover:underline">← Lab</Link>
          <p className="text-xs text-[var(--text-muted)]">Checkpoint links below open the store with Louis&apos;s labels (to discuss a disagreement), not the calibration set.</p>
          <h1 className="font-[family-name:var(--font-display)] text-[32px] font-bold tracking-[-0.03em]">Calibration{as ? ` · ${as}` : ''}</h1>
          <p className="max-w-[760px] text-sm leading-relaxed text-[var(--text-muted)]">
            A second labeller labels the same stores as Louis, blind, by opening a lab scan with <code>?as=&lt;name&gt;</code> (their labels are kept apart and never count in the accuracy table). At 90% agreement or more over 3 stores they label alone; Louis then checks a sample.
          </p>
        </header>
        {!as && <p className="text-sm">Add <code>?as=&lt;name&gt;</code> to this page&apos;s address to see someone&apos;s calibration.</p>}
        {error && <p className="text-sm text-[var(--result-fail-fg)]">Could not load: {error}</p>}
        {as && !data && !error && <p className="text-sm text-[var(--text-muted)]">Loading…</p>}
        {data && (
          <>
            <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
              {data.overall.scans === 0 ? (
                <p>No store labelled by both yet. Open a store Louis labelled with <code>?as={data.as}</code> and label it.</p>
              ) : (
                <p>
                  Agreement with Louis: <b>{data.overall.rate === null ? '–' : `${Math.round(data.overall.rate * 100)}%`}</b> over {data.overall.scans} store{data.overall.scans === 1 ? '' : 's'} ·{' '}
                  {data.overall.ok ? <b className="text-[var(--result-pass-fg)]">Calibrated: labels alone</b> : 'Not calibrated yet (90% over 3 stores)'}
                </p>
              )}
            </section>
            {data.scans.map((s) => (
              <section key={s.id} className="flex flex-col gap-2">
                <h2 className="text-lg font-bold">{host(s.url)} <span className="text-sm font-normal text-[var(--text-muted)]">{pct(s.agree, s.compared)} ({s.agree}/{s.compared})</span></h2>
                {s.disagreements.length === 0 ? <p className="text-sm text-[var(--text-muted)]">No disagreement.</p> : (
                  <div className="flex flex-col divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]">
                    {s.disagreements.map((d) => (
                      <div key={d.checkpoint} className="flex flex-col gap-1 px-4 py-3 text-sm">
                        <div className="flex flex-wrap items-baseline gap-x-4">
                          <Link href={`/lab/${s.id}${kq ? `?${kq}` : ''}#${d.checkpoint}`} className="min-w-0 flex-1 font-semibold underline">{d.title}</Link>
                          <span>Louis: <b>{WORD[d.louis] || d.louis}</b> · {data.as}: <b>{WORD[d.other] || d.other}</b></span>
                        </div>
                        {(d.louisNote || d.otherNote) && <p className="text-[var(--text-muted)]">{d.louisNote && <>Louis: &ldquo;{d.louisNote}&rdquo; </>}{d.otherNote && <>{data.as}: &ldquo;{d.otherNote}&rdquo;</>}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </>
        )}
      </div>
    </main>
  )
}
