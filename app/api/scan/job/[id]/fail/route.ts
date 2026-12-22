import { NextRequest, NextResponse } from 'next/server'
import { failRunningJob, getJob, setBrowserTiming } from '@/lib/scanJobs/store'
import { cleanBrowserTiming } from '@/lib/scanJobs/browserTiming'
import { alertFailure } from '@/lib/scanJobs/alert'
import { browserFail } from '@/lib/scanJobs/browserFail'
import { retryInstead } from '@/lib/scanJobs/retryOnce'

export const runtime = 'nodejs'
export const maxDuration = 30

/**
 * The scan page hit an error and shows "Try again": fail the job now with the reason and step, and
 * alert info@cxo.studio once. Without this the job stayed "running" until the sweeper found it.
 */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return NextResponse.json({ ok: false }, { status: 404 })
  const body = (await request.json().catch(() => null)) as { reason?: unknown; step?: unknown; timing?: unknown } | null
  const job = await getJob(params.id).catch(() => null)
  if (!job) return NextResponse.json({ ok: false }, { status: 404 })
  // how long each attempt took and why it failed (kept before a retry or the failure, which never wait on it)
  const timing = cleanBrowserTiming(body?.timing)
  if (timing && job.status === 'running') await setBrowserTiming(job.id, timing).catch((e) => console.warn('[scan-job] timing not saved', job.id, e))
  const f = browserFail(job, body)
  if (!f) return NextResponse.json({ ok: true, failed: false })
  // a failure on our side (network, time limit, browser): the server runs the scan once more first, and only
  // that run's failure alerts (Ticket 2, point 6). Store-caused failures (bad URL, password) fail + alert now.
  if (await retryInstead(job, f.error)) return NextResponse.json({ ok: true, failed: false, retrying: true })
  const failed = await failRunningJob(job.id, f.error, f.step).catch(() => null)
  if (!failed) return NextResponse.json({ ok: true, failed: false })
  await alertFailure({ ...failed, step: f.step }, { step: f.step, error: f.error })
  return NextResponse.json({ ok: true, failed: true })
}
