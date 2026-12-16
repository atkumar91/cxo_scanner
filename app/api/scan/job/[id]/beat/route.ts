import { NextRequest, NextResponse } from 'next/server'
import { heartbeat, setStep } from '@/lib/scanJobs/store'
import { isJobStep } from '@/lib/scanJobs/steps'

export const runtime = 'nodejs'

/** The scan page is still open and scanning. A body { step } (sent once per change) records where it got to. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return NextResponse.json({ ok: false }, { status: 404 })
  const body = (await req.json().catch(() => null)) as { step?: unknown } | null
  await heartbeat(params.id).catch(() => {})
  if (isJobStep(body?.step)) await setStep(params.id, body.step)
  return NextResponse.json({ ok: true })
}
