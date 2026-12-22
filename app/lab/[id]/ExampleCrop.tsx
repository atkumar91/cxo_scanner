'use client'

// One screenshot in the lab. "Good example" turns on crop mode: drag a box over the part that shows the
// checkpoint done well, then save. The crop is made in the browser and attached to the checkpoint in Airtable.
// "Teach the AI" crops the same way into a teaching example (correct answer + one line why), kept in the lab
// only (lib/scanV2/examples.ts): the judge sees it once a measurement shows it helps.
import { useRef, useState } from 'react'
import { api } from '@/lib/base'

type Box = { x: number; y: number; w: number; h: number } // fractions of the image

const TEACH_MAX_SIDE = 768
const TEACH_MAX_BYTES = 150 * 1024
const ANSWERS = [['fail', 'Fail'], ['pass', 'Pass'], ['na', 'Not relevant']] as const

export function ExampleCrop({ img, zoom, zoomName, checkpointId, checkpointTitle, store, labKey, mobile, onBroken, labId, label, note }: { img: { url: string; label: string }; zoom?: { x: number; y: number; w: number; h: number } | null; zoomName?: string; checkpointId: string; checkpointTitle: string; store: string; labKey: string; mobile: boolean; onBroken?: () => void; labId?: string; label?: string; note?: string }) {
  const [mode, setMode] = useState<false | 'good' | 'teach'>(false)
  // zoom (ticket 5): only the band of the screenshot that shows the checkpoint's part, until "whole" is asked.
  // Cropping for an example always works on the whole picture (the box is measured on it).
  const [whole, setWhole] = useState(false)
  const zoomed = !!zoom && !whole && !mode
  const on = !!mode
  const setOn = (v: boolean) => setMode(v ? 'good' : false)
  const [answer, setAnswer] = useState<string>(label === 'pass' || label === 'fail' || label === 'na' ? label : '')
  const [why, setWhy] = useState(note || '')
  const [box, setBox] = useState<Box | null>(null)
  const [state, setState] = useState('')
  const start = useRef<{ x: number; y: number } | null>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const pic = useRef<HTMLImageElement>(null)

  const at = (e: React.PointerEvent) => {
    const r = wrap.current!.getBoundingClientRect()
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
  }

  /** The boxed part (or the whole image) as a JPEG data URL; `maxSide` shrinks it for the AI. */
  const crop = async (maxSide?: number, quality = 0.85): Promise<string> => {
      // a fresh copy with CORS, so the canvas can export it
      const source = await new Promise<HTMLImageElement>((ok, ko) => {
        const im = new Image()
        im.crossOrigin = 'anonymous'
        im.onload = () => ok(im)
        im.onerror = () => ko(new Error('could not load the screenshot'))
        im.src = img.url
      })
      const b = box && box.w > 0.02 && box.h > 0.02 ? box : { x: 0, y: 0, w: 1, h: 1 }
      const sx = Math.round(b.x * source.naturalWidth)
      const sy = Math.round(b.y * source.naturalHeight)
      const sw = Math.round(b.w * source.naturalWidth)
      const sh = Math.round(b.h * source.naturalHeight)
      const scale = maxSide ? Math.min(1, maxSide / Math.max(sw, sh)) : 1
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(sw * scale))
      canvas.height = Math.max(1, Math.round(sh * scale))
      canvas.getContext('2d')!.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
      return canvas.toDataURL('image/jpeg', quality)
  }

  const teach = async () => {
    if (!labId) return
    if (!answer || !why.trim()) return setState('Pick the correct answer and say in one line why.')
    setState('Saving…')
    try {
      const image = await crop(TEACH_MAX_SIDE, 0.8)
      if ((image.length - 'data:image/jpeg;base64,'.length) * 0.75 > TEACH_MAX_BYTES) throw new Error('crop too large: select a smaller area')
      const r = await fetch(api(`/lab/teach${labKey ? `?key=${encodeURIComponent(labKey)}` : ''}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ checkpoint: checkpointId, labId, answer, why: why.trim(), image }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || String(r.status))
      setState(`Teaching example saved (${d.set.examples.length}/3 on this checkpoint; measure it in the lab to turn it on)`)
      setMode(false)
      setBox(null)
    } catch (e) {
      setState(`Not saved: ${String((e as Error).message || e)}`)
    }
  }

  const save = async () => {
    const el = pic.current
    if (!el) return
    setState('Saving…')
    try {
      const image = await crop()
      const r = await fetch(api(`/lab/example${labKey ? `?key=${encodeURIComponent(labKey)}` : ''}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: checkpointId, image, store, label: checkpointTitle }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || String(r.status))
      setState(`Saved to Airtable (${d.examples} example${d.examples > 1 ? 's' : ''} on this checkpoint)`)
      setOn(false)
      setBox(null)
    } catch (e) {
      setState(`Not saved: ${String((e as Error).message || e)}`)
    }
  }

  return (
    <figure className={`overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] ${mobile ? 'max-w-[420px]' : ''}`}>
      <div
        ref={wrap}
        className="relative select-none"
        style={{ cursor: on ? 'crosshair' : undefined, touchAction: on ? 'none' : undefined }}
        onPointerDown={(e) => {
          if (!on) return
          start.current = at(e)
          setBox({ ...start.current, w: 0, h: 0 })
          ;(e.target as Element).setPointerCapture?.(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!on || !start.current) return
          const p = at(e)
          const s = start.current
          setBox({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) })
        }}
        onPointerUp={() => {
          start.current = null
        }}
      >
        {zoomed ? (
          // a window onto the part, scaled to the full width: its height keeps the part's own proportions
          <div className="relative w-full overflow-hidden" style={{ paddingTop: `calc(${zoom!.h / zoom!.w} * var(--shot-ratio, ${mobile ? '216%' : '62.5%'}))` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={pic}
              src={img.url}
              alt={img.label}
              className="absolute block h-auto max-w-none"
              style={{ width: `${100 / zoom!.w}%`, left: `${(-zoom!.x / zoom!.w) * 100}%`, top: `${(-zoom!.y / zoom!.h) * 100}%` }}
              loading="lazy"
              draggable={false}
              onError={onBroken}
              onLoad={(e) => {
                const im = e.currentTarget
                if (im.naturalWidth) im.parentElement?.style.setProperty('--shot-ratio', `${(im.naturalHeight / im.naturalWidth) * 100}%`)
              }}
            />
          </div>
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img ref={pic} src={img.url} alt={img.label} className="block h-auto w-full" loading="lazy" draggable={false} onError={onBroken} />
        )}
        {on && box && (
          <div
            className="pointer-events-none absolute border-2 border-[var(--cta-bg)]"
            style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%`, boxShadow: '0 0 0 9999px rgba(0,0,0,0.35)' }}
          />
        )}
      </div>
      <figcaption className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--border)] px-3 py-1.5 text-xs text-[var(--text-muted)]">
        <span className="min-w-0 flex-1">{zoomed ? `Zoomed to the ${zoomName ? zoomName.toLowerCase() : 'part'} · ` : ''}{img.label}</span>
        {zoom && !mode && (
          <button type="button" className="font-semibold text-[var(--text)] hover:underline" onClick={() => setWhole((v) => !v)}>
            {whole ? 'Zoom in' : 'Show the whole screenshot'}
          </button>
        )}
        {mode === 'good' ? (
          <>
            <span>Drag a box over the good part (or save the whole image)</span>
            <button type="button" className="font-semibold text-[var(--text)] hover:underline" onClick={save}>Save example</button>
            <button type="button" className="hover:underline" onClick={() => { setOn(false); setBox(null) }}>Cancel</button>
          </>
        ) : mode === 'teach' ? (
          <>
            <span className="w-full">Drag a box over the part that decides &ldquo;{checkpointTitle}&rdquo; (or keep the whole image).</span>
            <select value={answer} onChange={(e) => setAnswer(e.target.value)} aria-label="Correct answer" className="rounded border border-[var(--border)] bg-[var(--surface)] px-1 py-0.5 text-[var(--text)]">
              <option value="">Correct answer…</option>
              {ANSWERS.map(([v, w]) => <option key={v} value={v}>{w}</option>)}
            </select>
            <input value={why} onChange={(e) => setWhy(e.target.value)} maxLength={200} placeholder="Why, in one line" aria-label="Why, in one line" className="min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[var(--text)]" />
            <button type="button" className="font-semibold text-[var(--text)] hover:underline" onClick={teach}>Save teaching example</button>
            <button type="button" className="hover:underline" onClick={() => { setMode(false); setBox(null) }}>Cancel</button>
          </>
        ) : (
          <>
            <button type="button" className="font-semibold text-[var(--text)] hover:underline" onClick={() => { setOn(true); setState('') }}>Good example</button>
            {labId && <button type="button" className="font-semibold text-[var(--text)] hover:underline" onClick={() => { setMode('teach'); setState('') }}>Teach the AI</button>}
          </>
        )}
        {state && <span className="w-full">{state}</span>}
      </figcaption>
    </figure>
  )
}
