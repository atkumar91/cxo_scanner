// Lab: every label marked Unsure (stored as skip) with its one-line reason, newest scans first: Louis's list.
import { NextRequest, NextResponse } from 'next/server'
import { labAllowed } from '@/lib/lab/store'
import { loadAllLabScans } from '@/lib/lab/scoreboard'
import { unsureItems } from '@/lib/lab/labelling'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const maxDuration = 120

export async function GET(req: NextRequest) {
  if (!labAllowed(req.nextUrl.searchParams.get('key'))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  try {
    const scans = await loadAllLabScans()
    return NextResponse.json({ items: unsureItems(scans.map(({ scan, labels, notes }) => ({ id: scan.id, url: scan.url, createdAt: scan.createdAt, checkpoints: scan.checkpoints, labels, notes }))) })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message || e) }, { status: 500 })
  }
}
