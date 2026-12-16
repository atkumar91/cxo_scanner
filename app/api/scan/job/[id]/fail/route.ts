import { NextRequest, NextResponse } from 'next/server'
import { failRunningJob, getJob } from '@/lib/scanJobs/store'
import { alertFailure } from '@/lib/scanJobs/alert'
import { browserFail } from '@/lib/scanJobs/browserFail'

export const runtime = 'nodejs'
export const maxDuration = 30

/**
 * The scan page hit an error and shows "Try again": fail the job now with the reason and step, and
 * alert info@cxo.studio once. Without this the job stayed "running" until the sweeper found it.
 */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return NextResponse.json({ ok: false }, { status: 404 })
  const body = (await request.json().catch(() => null)) as { reason?: unknown; step?: unknown } | null
  const job = await getJob(params.id).catch(() => null)
  if (!job) return NextResponse.json({ ok: false }, { status: 404 })
  const f = browserFail(job, body)
  if (!f) return NextResponse.json({ ok: true, failed: false })
  const failed = await failRunningJob(job.id, f.error, f.step).catch(() => null)
  if (!failed) return NextResponse.json({ ok: true, failed: false })
  await alertFailure({ ...failed, step: f.step }, { step: f.step, error: f.error })
  return NextResponse.json({ ok: true, failed: true })
}
