// Cart and checkout audit (scripts/eval/cart.py): the same capture a paid report runs on a product page
// (add to cart, cart drawer or page, checkout through Browserbase), with no AI judging, so an audit run of
// 20 stores costs no OpenRouter tokens. Returns counts, notes and reasons only: no screenshots, no page text.
// Behind LAB_KEY, like the rest of the lab.
import { NextRequest, NextResponse } from 'next/server'
import { labAllowed } from '@/lib/lab/store'
import { captureEvidence, PageCheckError } from '@/lib/scanV2/capture'
import { captureSummary } from '@/lib/scanV2/captureGaps'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(req: NextRequest) {
  if (!labAllowed(req.nextUrl.searchParams.get('key'))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  // free: the free scan's capture instead of the paid report's (Ticket 2, slow free scans), still with no AI
  const { url, free } = (await req.json().catch(() => ({}))) as { url?: string; free?: boolean }
  // ?browserbase=0: our own browser only, no paid Browserbase sessions (free cart audit; checkout mostly refused)
  const noRemote = req.nextUrl.searchParams.get('browserbase') === '0'
  let u: URL
  try { u = new URL(String(url || '')) } catch { return NextResponse.json({ error: 'url is required' }, { status: 400 }) }
  if (!/^https?:$/.test(u.protocol)) return NextResponse.json({ error: 'url is required' }, { status: 400 })
  const t0 = Date.now()
  try {
    const ev = await captureEvidence(u.toString(), { extended: !free, noRemote })
    // where the time went, per capture step (ms): which step makes a scan slow
    const stageMs = (ev.facts as { stageMs?: Record<string, number> } | undefined)?.stageMs ?? null
    // ?facts=1: also the ticket 3 measurements (search suggestions, add-to-cart feedback, zoom, tab title, the
    // phone cart's checkout button, time spent on the new reads), so they can be checked for free on staging
    const withFacts = req.nextUrl.searchParams.get('facts') === '1'
    const f = (ev.facts || {}) as Record<string, any>
    const m = (ev.mobileFacts || {}) as Record<string, any>
    const facts = withFacts
      ? {
          extraReadsMs: f.extraReadsMs ?? null,
          suggest: f.suggest ?? null,
          addToCartFeedback: f.addToCartFeedback ?? null,
          zoom: f.zoom ?? null,
          tabTitle: f.probes?.tabTitle ?? null,
          mobileCartCheckout: m.cartCheckout ?? null,
        }
      : undefined
    return NextResponse.json({ diag: captureSummary(ev), seconds: Math.round((Date.now() - t0) / 1000), stageMs, ...(facts ? { facts } : {}) })
  } catch (e) {
    if (e instanceof PageCheckError) return NextResponse.json({ error: e.message, code: e.code }, { status: 422 })
    console.error('[lab/capture]', u.toString(), e)
    return NextResponse.json({ error: 'capture failed' }, { status: 500 })
  }
}
