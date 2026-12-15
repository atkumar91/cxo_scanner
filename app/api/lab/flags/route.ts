// Lab: "This looks wrong" flags, grouped by checkpoint, newest first. ?all=1 includes decided ones;
// ?checkpoint=<id> keeps one checkpoint (the lab table's "Flags 30d" link).
import { NextRequest, NextResponse } from 'next/server'
import { groupFlags } from '@/lib/lab/flagRules'
import { labAllowed, listFlags } from '@/lib/lab/store'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  if (!labAllowed(q.get('key'))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  try {
    const checkpoint = q.get('checkpoint')
    const flags = (await listFlags()).filter((f) => !checkpoint || f.checkpoint === checkpoint)
    return NextResponse.json({ groups: groupFlags(flags, q.get('all') !== '1'), total: flags.length })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message || e) }, { status: 500 })
  }
}
