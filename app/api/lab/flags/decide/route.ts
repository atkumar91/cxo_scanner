// Lab: decide a "This looks wrong" flag. POST { labId, checkpoint, verdict: 'right' | 'wrong' | 'undo', label?, why? }.
// The decision is a lab label on the flagged scan (counted by the accuracy table like any label), labelled in
// "review" mode (Louis saw the AI's answer); Louis's why goes to the scan's notes and the checkpoint's decisions.
// The customer's comment never does: those notes feed the rule rewrites, and customer text is untrusted.
import { NextRequest, NextResponse } from 'next/server'
import { applyDecision, type FlagLabel } from '@/lib/lab/flagRules'
import { addDecision, getFlag, getLabels, getTestScan, labAllowed, patchLabels, patchModes, patchNotes, saveFlag, type LabLabel } from '@/lib/lab/store'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  if (!labAllowed(req.nextUrl.searchParams.get('key'))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const b = (await req.json().catch(() => ({}))) as { labId?: string; checkpoint?: string; verdict?: string; label?: string; why?: string }
  const verdict = b.verdict as 'right' | 'wrong' | 'undo'
  if (!b.labId || !b.checkpoint || !['right', 'wrong', 'undo'].includes(verdict)) return NextResponse.json({ error: 'labId, checkpoint and verdict are required' }, { status: 400 })
  const label = ['pass', 'fail', 'na'].includes(b.label || '') ? (b.label as FlagLabel) : undefined
  try {
    const [flag, scan] = await Promise.all([getFlag(b.labId, b.checkpoint), getTestScan(b.labId)])
    if (!flag) return NextResponse.json({ error: 'Flag not found' }, { status: 404 })
    if (!scan) return NextResponse.json({ error: 'The flagged scan is not in the lab' }, { status: 404 })
    const labels = await getLabels(scan.id)
    const r = applyDecision(flag, labels, { verdict, label, why: b.why }, new Date().toISOString())
    if ('error' in r) return NextResponse.json({ error: r.error }, { status: 400 })
    // only this checkpoint's label changes: a label saved elsewhere at the same moment is kept (ticket 5)
    await patchLabels(scan.id, { [b.checkpoint]: ((r.labels as Record<string, LabLabel>)[b.checkpoint] ?? null) as LabLabel | null })
    if (r.label) {
      await patchModes(scan.id, { [b.checkpoint]: 'review' })
      const why = r.flag.decision?.why
      if (why) await patchNotes(scan.id, { [b.checkpoint]: why })
      const a = scan.answers.find((x) => x.id === b.checkpoint)
      await addDecision(b.checkpoint, { scan: scan.id, url: scan.url, you: r.label, scanner: a?.answer || flag.answer, second: a?.second?.answer || '', winner: verdict === 'wrong' ? 'you' : 'scanner', answer: r.label, why: why || 'customer flag', at: r.flag.decision!.at })
    }
    await saveFlag(r.flag)
    return NextResponse.json({ ok: true, label: r.label, ...(r.replaced ? { replaced: r.replaced } : {}), flag: r.flag })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message || e) }, { status: 500 })
  }
}
