// Lab: the screenshots a flagged scan was judged on (signed links), asked for when a flag is opened.
import { NextRequest, NextResponse } from 'next/server'
import { getTestScan, imageUrls, labAllowed } from '@/lib/lab/store'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  if (!labAllowed(q.get('key'))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const scan = await getTestScan(q.get('labId') || '').catch(() => null)
  if (!scan) return NextResponse.json({ error: 'Scan not in the lab (its screenshots were not saved)' }, { status: 404 })
  try {
    return NextResponse.json({ images: await imageUrls(scan) })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message || e) }, { status: 500 })
  }
}
