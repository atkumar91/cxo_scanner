// Lab: how a second labeller (?as=<name>) agrees with Louis on the scans both labelled (lib/lab/labelling.ts):
// per scan, overall, "calibrated" at 90%+ over 3+ scans, and every disagreement to talk through.
import { NextRequest, NextResponse } from 'next/server'
import { calibrated, calibration, validLabeller } from '@/lib/lab/labelling'
import { getCalib, getLabels, getNotes, getTestScan, labAllowed, listCalibScans } from '@/lib/lab/store'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  if (!labAllowed(q.get('key'))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const as = validLabeller(q.get('as'))
  if (!as) return NextResponse.json({ error: 'as must be 1 to 20 letters or digits' }, { status: 400 })
  try {
    const ids = await listCalibScans(as)
    const scans = []
    for (const id of ids) {
      const [scan, louis, louisNotes, other] = await Promise.all([getTestScan(id), getLabels(id), getNotes(id), getCalib(as, id)])
      if (!scan) continue
      const r = calibration(louis, other.labels)
      const title = (cp: string) => scan.checkpoints.find((c) => c.id === cp)?.title || cp
      scans.push({
        id, url: scan.url, agree: r.agree, compared: r.compared,
        disagreements: r.disagreements.map((cp) => ({ checkpoint: cp, title: title(cp), louis: louis[cp], other: other.labels[cp], louisNote: louisNotes[cp] || '', otherNote: other.notes[cp] || '' })),
      })
    }
    return NextResponse.json({ as, overall: calibrated(scans), scans })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message || e) }, { status: 500 })
  }
}
