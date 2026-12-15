// Louis's blind labels for one test scan: { [checkpointId]: 'pass' | 'fail' | 'na' | 'skip' },
// or { labels, notes } with a short note per checkpoint.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { addTimings, getTestScan, labAllowed, saveCalib, saveLabels, saveModes, saveNotes } from '@/lib/lab/store'
import { capTiming, validLabeller } from '@/lib/lab/labelling'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

const Labels = z.record(z.enum(['pass', 'fail', 'na', 'skip']))
const Body = z.union([z.object({ labels: Labels, notes: z.record(z.string().max(1000)).optional(), modes: z.record(z.enum(['blind', 'review'])).optional(), timings: z.record(z.number()).optional() }), Labels])

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  if (!labAllowed(req.nextUrl.searchParams.get('key'))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid labels' }, { status: 400 })
  const body = 'labels' in parsed.data && typeof parsed.data.labels === 'object' ? (parsed.data as { labels: Record<string, 'pass' | 'fail' | 'na' | 'skip'>; notes?: Record<string, string>; modes?: Record<string, 'blind' | 'review'>; timings?: Record<string, number> }) : { labels: parsed.data as Record<string, 'pass' | 'fail' | 'na' | 'skip'>, notes: undefined, modes: undefined, timings: undefined }
  try {
    const scan = await getTestScan(params.id)
    if (!scan) return NextResponse.json({ error: 'Scan not found' }, { status: 404 })
    const known = new Set(scan.checkpoints.map((c) => c.id))
    const clean = Object.fromEntries(Object.entries(body.labels).filter(([k]) => known.has(k)))
    // ?as=<name>: calibration labels, saved apart; Louis's labels, notes and modes are never touched
    const asParam = req.nextUrl.searchParams.get('as')
    if (asParam !== null) {
      const as = validLabeller(asParam)
      if (!as) return NextResponse.json({ error: 'as must be 1 to 20 letters or digits' }, { status: 400 })
      await saveCalib(as, scan.id, { labels: clean, notes: Object.fromEntries(Object.entries(body.notes || {}).filter(([k, v]) => known.has(k) && v.trim())) })
      return NextResponse.json({ ok: true, labelled: Object.keys(clean).length, as })
    }
    await saveLabels(scan.id, clean)
    if (body.notes) await saveNotes(scan.id, Object.fromEntries(Object.entries(body.notes).filter(([k, v]) => known.has(k) && v.trim())))
    if (body.modes) await saveModes(scan.id, Object.fromEntries(Object.entries(body.modes).filter(([k]) => known.has(k) && clean[k])))
    // how long each label took (capped at 5 min): best effort, never fails the save
    const timings = Object.fromEntries(Object.entries(body.timings || {}).map(([k, ms]) => [k, capTiming(ms)] as const).filter(([k, ms]) => known.has(k) && clean[k] && ms !== null)) as Record<string, number>
    if (Object.keys(timings).length) await addTimings(scan.id, timings).catch((e) => console.warn('[lab] timing not saved', e))
    return NextResponse.json({ ok: true, labelled: Object.keys(clean).length })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message || e) }, { status: 500 })
  }
}
