import { NextRequest, NextResponse } from 'next/server'
import { waitUntil } from '@vercel/functions'
import { getJob, setBrowserTiming, type ScanSnapshot } from '@/lib/scanJobs/store'
import { cleanBrowserTiming } from '@/lib/scanJobs/browserTiming'
import { finishJob } from '@/lib/scanJobs/finish'

export const runtime = 'nodejs'
export const maxDuration = 60

/** The browser finished the scan: store it (unless the server already did) and send the email. */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return NextResponse.json({ ok: false }, { status: 404 })
  const body = (await request.json().catch(() => null)) as (ScanSnapshot & { timing?: unknown }) | null
  // the browser's timing travels with the snapshot but is kept on the job, not in the results snapshot
  const { timing: rawTiming, ...rest } = body || ({} as ScanSnapshot & { timing?: unknown })
  const snap = body ? (rest as ScanSnapshot) : null
  const timing = cleanBrowserTiming(rawTiming)
  if (!snap || !Array.isArray(snap.results) || !snap.scanUrl) return NextResponse.json({ error: 'results and scanUrl are required' }, { status: 400 })
  const job = await getJob(params.id).catch(() => null)
  if (!job) return NextResponse.json({ ok: false }, { status: 404 })
  if (timing) await setBrowserTiming(job.id, timing).catch((e) => console.warn('[scan-job] timing not saved', params.id, e))
  waitUntil(finishJob(job, snap).catch((e) => console.error('[scan-job] finish failed', params.id, e)))
  return NextResponse.json({ ok: true })
}
