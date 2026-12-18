// Test lab: label one checkpoint across every store that has it.
// GET            → checkpoints with how many stores have them and how many are labelled (most needed first)
// GET ?cp=rec…   → the scans with that checkpoint, labelled or not, in a stable order
import { NextRequest, NextResponse } from 'next/server'
import { MIN_LABELS, minLabels } from '@/lib/lab/verdict'
import { labAllowed } from '@/lib/lab/store'
import { queueScans, queueTimings } from '@/lib/lab/queueCache'
import { labelSpeed, queueOrder } from '@/lib/lab/labelling'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  if (!labAllowed(req.nextUrl.searchParams.get('key'))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  // summaries cached per server for a few minutes, labels always fresh (lib/lab/queueCache.ts, ticket 5)
  const loaded = await queueScans()

  const cp = req.nextUrl.searchParams.get('cp')
  if (cp) {
    const scans = loaded
      .filter(({ scan }) => scan.items.some((c) => c.id === cp))
      .map(({ scan, labels }) => ({ id: scan.id, url: scan.url, label: labels[cp] || null, answered: scan.answered.includes(cp) }))
      // scans where the scanner gave an answer first: a label on a "couldn't check" teaches nothing
      // (older scans have no data for new measurements)
      .sort((a, b) => Number(b.answered) - Number(a.answered))
    return NextResponse.json({ cp, scans })
  }

  const rows = new Map<string, { id: string; title: string; status?: string; area?: string; method?: string; stores: number; labelled: number }>()
  for (const { scan, labels } of loaded) {
    // measured checkpoints are in too: a new measurement needs your eye before it can go Live
    for (const c of scan.items) {
      const r = rows.get(c.id) || { id: c.id, title: c.title, status: c.status, area: c.area, method: c.method, stores: 0, labelled: 0 }
      r.stores++
      if (labels[c.id] && labels[c.id] !== 'skip') r.labelled++
      rows.set(c.id, r)
    }
  }
  // most useful first: checkpoints still short of the labels needed to go Live (Measured ones first: 3 stores
  // and they go Live), then the rest
  const checkpoints = queueOrder(Array.from(rows.values()), minLabels)
  // how long a label takes: last 7 days vs the 30 days before (unreadable timing files are skipped)
  const timings = await queueTimings(loaded.map(({ scan }) => scan.id))
  const speed = labelSpeed(timings.flatMap((t) => Object.values(t)), new Date())
  return NextResponse.json({ min: MIN_LABELS, speed, checkpoints: checkpoints.map((c) => ({ ...c, min: minLabels(c.method) })) })
}
