// Lab: turn a checkpoint's teaching examples off (always allowed) or back on (only when its last measurement
// showed they help: lib/scanV2/examples.ts shouldActivate). POST { checkpoint, active }.
import { NextRequest, NextResponse } from 'next/server'
import { shouldActivate } from '@/lib/scanV2/examples'
import { getTeachSet, labAllowed, saveTeachSet } from '@/lib/lab/store'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  if (!labAllowed(req.nextUrl.searchParams.get('key'))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const b = (await req.json().catch(() => ({}))) as { checkpoint?: string; active?: boolean }
  if (!/^rec[A-Za-z0-9]{14}$/.test(b.checkpoint || '') || typeof b.active !== 'boolean') return NextResponse.json({ error: 'Need a checkpoint and active: true or false.' }, { status: 400 })
  try {
    const set = await getTeachSet(b.checkpoint!)
    if (!set) return NextResponse.json({ error: 'No teaching examples for this checkpoint.' }, { status: 404 })
    if (b.active && !shouldActivate(set.measured)) return NextResponse.json({ error: 'Measure first: examples turn on only when they raise a checkpoint that is under 90%.' }, { status: 400 })
    const next = { ...set, active: b.active, updatedAt: new Date().toISOString() }
    await saveTeachSet(next)
    return NextResponse.json({ set: next })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message || e) }, { status: 500 })
  }
}
