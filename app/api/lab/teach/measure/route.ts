// Lab: does a checkpoint's teaching example set help? POST { checkpoint } returns what a run would cost (no AI
// call); POST { checkpoint, confirm: true } judges the checkpoint again on its labelled lab scans (newest 40),
// once without and once with the examples (never a scan's own crop), and turns the set on only when the
// checkpoint was under 90% and agreement went up (lib/scanV2/examples.ts shouldActivate). Costs tokens.
import { NextRequest, NextResponse } from 'next/server'
import { getConversionCheckpointRules } from '@/lib/conversionCheckpoints/getCheckpointRules'
import { agreement, canMeasure, estimateCalls, shouldActivate, type Rate } from '@/lib/scanV2/examples'
import { DOUBLE_CHECK, judge, V2_MODEL } from '@/lib/scanV2/judge'
import { MEASURED } from '@/lib/scanV2/measured'
import { loadJudgeExamples } from '@/lib/lab/teach'
import { getTeachSet, labAllowed, loadEvidence, saveTeachSet } from '@/lib/lab/store'
import { loadAllLabScans } from '@/lib/lab/scoreboard'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const maxDuration = 300

const MAX_SCANS = 40
const PARALLEL = 4
const USD_PER_CALL = 0.003
// stop starting new scans past this, and save what was measured: the function is killed at 300 s
const BUDGET_MS = 240_000
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '' } }

export async function POST(req: NextRequest) {
  if (!labAllowed(req.nextUrl.searchParams.get('key'))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const b = (await req.json().catch(() => ({}))) as { checkpoint?: string; confirm?: boolean }
  const checkpoint = b.checkpoint || ''
  if (!/^rec[A-Za-z0-9]{14}$/.test(checkpoint)) return NextResponse.json({ error: 'Need a checkpoint id.' }, { status: 400 })
  try {
    const set = await getTeachSet(checkpoint)
    if (!set?.examples.length) return NextResponse.json({ error: 'This checkpoint has no teaching examples.' }, { status: 404 })
    const rules = await getConversionCheckpointRules()
    const rule = rules.ok ? rules.rules.find((r) => r.id === checkpoint) : undefined
    if (!rule) return NextResponse.json({ error: 'Checkpoint not in the Live or Draft list.' }, { status: 404 })
    if (!canMeasure(checkpoint, { doubleCheck: Array.from(DOUBLE_CHECK), measured: Object.keys(MEASURED) }))
      return NextResponse.json({ error: 'This checkpoint is answered by a second model or by code in real scans: examples would not change what customers get.' }, { status: 400 })
    const labelled = (await loadAllLabScans()).filter(({ labels }) => labels[checkpoint] && labels[checkpoint] !== 'skip').slice(0, MAX_SCANS)
    const calls = estimateCalls(labelled.length)
    if (!b.confirm) return NextResponse.json({ scans: labelled.length, calls, estimatedUsd: Math.round(calls * USD_PER_CALL * 1000) / 1000 })
    if (!labelled.length) return NextResponse.json({ error: 'No labelled scans for this checkpoint.' }, { status: 404 })
    const key = process.env.OPENROUTER_API_KEY
    if (!key) return NextResponse.json({ error: 'OPENROUTER_API_KEY missing on this deployment.' }, { status: 500 })

    await loadJudgeExamples([rule], { includeInactive: true, fresh: true }) // warm the cache once
    const before: { label: string; answer?: string }[] = []
    const after: { label: string; answer?: string }[] = []
    let costUsd = 0
    let scans = 0
    const started = Date.now()
    for (let i = 0; i < labelled.length && Date.now() - started < BUDGET_MS; i += PARALLEL) {
      await Promise.all(labelled.slice(i, i + PARALLEL).map(async ({ scan, labels }) => {
        const ev = await loadEvidence(scan).catch(() => null)
        if (!ev) return
        const examples = await loadJudgeExamples([rule], { includeInactive: true, exceptLabId: scan.id, exceptStore: host(scan.url) })
        const [plain, taught] = await Promise.all([
          judge(ev, [rule], key, { verify: false }),
          judge(ev, [rule], key, { verify: false, examples }),
        ])
        costUsd += plain.usage.costUsd + taught.usage.costUsd
        scans++
        before.push({ label: labels[checkpoint], answer: plain.verdicts[0]?.answer })
        after.push({ label: labels[checkpoint], answer: taught.verdicts[0]?.answer })
      }))
    }
    const measured = { before: agreement(before) as Rate, after: agreement(after) as Rate, scans, costUsd: Math.round(costUsd * 10000) / 10000, model: V2_MODEL(), at: new Date().toISOString() }
    const next = { ...set, measured, active: shouldActivate(measured), updatedAt: measured.at }
    await saveTeachSet(next)
    return NextResponse.json({ set: next })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message || e) }, { status: 500 })
  }
}
