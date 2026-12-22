// "This looks wrong" from the free results page: POST { jobId, checkpoint, comment? }. Public, so the answer
// and reason come from the stored scan, never from the body (lib/lab/flagRules.ts recordFlagWith).
import { NextRequest, NextResponse } from 'next/server'
import { recordFlag } from '@/lib/lab/flags'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { jobId?: unknown; checkpoint?: unknown; comment?: unknown }
  const jobId = typeof b.jobId === 'string' ? b.jobId : ''
  const checkpoint = typeof b.checkpoint === 'string' ? b.checkpoint : ''
  if (!/^[0-9a-f-]{36}$/i.test(jobId) || !/^rec[a-zA-Z0-9]{8,20}$/.test(checkpoint)) return NextResponse.json({ error: 'jobId and checkpoint are required' }, { status: 400 })
  try {
    const r = await recordFlag({ jobId, checkpoint, comment: typeof b.comment === 'string' ? b.comment : '', where: 'results' })
    return 'ok' in r ? NextResponse.json({ ok: true }) : NextResponse.json({ error: r.error }, { status: r.status })
  } catch (e) {
    console.error('[flags] not saved', e)
    return NextResponse.json({ error: 'Not saved' }, { status: 500 })
  }
}
