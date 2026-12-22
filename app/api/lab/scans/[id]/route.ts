// One test scan for labelling. The scanner's answers stay hidden until ?reveal=1, so labels are blind.
import { NextRequest, NextResponse } from 'next/server'
import { deleteTestScan, loadEvidence, getHiddenText, getLabels, getModes, getNotes, isBlindCheck, getTestScan, imageUrls, labAllowed, labelQueue, lastReadError, getCalib } from '@/lib/lab/store'
import { validLabeller } from '@/lib/lab/labelling'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  if (!labAllowed(req.nextUrl.searchParams.get('key'))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  try {
    const scan = await getTestScan(params.id)
    if (!scan) return NextResponse.json({ error: 'Scan not found', detail: lastReadError }, { status: 404 })
    // ?as=<name>: a second labeller calibrating against Louis: their own labels, blind (never the AI's answers)
    const asParam = req.nextUrl.searchParams.get('as')
    const as = asParam === null ? null : validLabeller(asParam)
    if (asParam !== null && !as) return NextResponse.json({ error: 'as must be 1 to 20 letters or digits' }, { status: 400 })
    const calib = as ? await getCalib(as, scan.id) : null
    const [labels, notes, urls, hiddenText, modes] = await Promise.all([calib ? calib.labels : getLabels(scan.id), calib ? calib.notes : getNotes(scan.id), imageUrls(scan), getHiddenText(scan.id), calib ? {} : getModes(scan.id)])
    const reveal = !as && req.nextUrl.searchParams.get('reveal') === '1'
    // ?facts=1 (with reveal): the measured page facts, to check a measurement
    if (reveal && req.nextUrl.searchParams.get('facts') === '1') {
      const ev = await loadEvidence(scan)
      return NextResponse.json({ id: scan.id, facts: ev?.facts ?? null, mobileFacts: ev?.mobileFacts ?? null })
    }
    // history holds earlier answers: never sent, or labelling would not be blind
    const { history, rules, ...rest } = scan
    // "Seen in" per checkpoint, so the label page opens on the screenshots it is about (lib/lab/labelling.ts)
    const seenIn = new Map((rules || []).map((r) => [r.id, (r as { seenIn?: string[] }).seenIn || []] as const))
    return NextResponse.json({
      ...rest,
      runs: (history?.length || 0) + 1,
      judgedAt: scan.judgedAt,
      // in page order, with the reason a checkpoint is left out of labelling
      checkpoints: labelQueue(scan).map((c) => ({ ...c, blindCheck: isBlindCheck(scan.id, c.id), seenIn: seenIn.get(c.id) || [] })),
      modes,
      notes,
      hiddenText,
      answers: reveal ? scan.answers : undefined,
      images: scan.images.map((img, i) => ({ label: img.label, url: urls[i], ...(img.areas ? { areas: img.areas } : {}) })),
      labels,
    })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message || e) }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  if (!labAllowed(req.nextUrl.searchParams.get('key'))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  try {
    return NextResponse.json({ ok: true, removed: await deleteTestScan(params.id) })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message || e) }, { status: 500 })
  }
}
