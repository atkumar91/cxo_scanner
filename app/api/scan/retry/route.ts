import { NextRequest, NextResponse } from 'next/server'
import { waitUntil } from '@vercel/functions'
import { getJob } from '@/lib/scanJobs/store'
import { runInBackground } from '@/lib/scanJobs/background'
import { finishOnServer } from '@/lib/scanJobs/takeover'
import { internalKey } from '@/lib/fullReport/run'
import { isBackground } from '@/lib/scanJobs/sweepRules'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// the second run of a stuck free scan runs after the reply, in this invocation
export const maxDuration = 300

/**
 * Internal: the free-scan sweeper (lib/scanJobs/sweep) runs a stuck scan again, once. The sweeper has
 * already claimed the job (status capturing or server, attempts + 1). A failure here is final: it
 * fails the job and alerts info@cxo.studio.
 */
export async function POST(request: NextRequest) {
  if (request.headers.get('x-report-key') !== internalKey()) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { id } = (await request.json().catch(() => ({}))) as { id?: string }
  const job = id ? await getJob(id).catch(() => null) : null
  if (!job || job.scan_id.startsWith('report_')) return NextResponse.json({ error: 'Unknown scan' }, { status: 404 })
  if (job.status === 'done' || job.status === 'failed') return NextResponse.json({ ok: true, already: job.status })
  if (isBackground(job)) {
    if (job.status !== 'capturing') return NextResponse.json({ error: `not claimed (${job.status})` }, { status: 409 })
    waitUntil(runInBackground(job))
  } else {
    if (job.status !== 'server') return NextResponse.json({ error: `not claimed (${job.status})` }, { status: 409 })
    waitUntil(finishOnServer(job))
  }
  return NextResponse.json({ ok: true })
}
