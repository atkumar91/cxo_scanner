import { NextRequest, NextResponse } from 'next/server'
import { runFollowups } from '@/lib/followups/run'
import { sweepStuckReports } from '@/lib/fullReport/run'
import { sweepStuckScans } from '@/lib/scanJobs/sweep'
import { closeStaleScans } from '@/lib/scanJobs/closeStale'
import { watchPaidOrders } from '@/lib/fullReport/watchdog'
import { runCallReminders } from '@/lib/calls/bookings'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

/** Vercel Cron, every 5 minutes (vercel.json). ?dry=1 lists what is due without sending. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim()
  const ok = request.headers.get('x-vercel-cron') === '1' || (!!secret && request.headers.get('authorization') === `Bearer ${secret}`)
  if (!ok) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  try {
    // reports whose page died without answering: close them (they alert the team)
    const swept = request.nextUrl.searchParams.get('dry') === '1' ? [] : await sweepStuckReports().catch((e) => [`sweep failed: ${e instanceof Error ? e.message : e}`])
    const dry = request.nextUrl.searchParams.get('dry') === '1'
    // free scans whose function died: run again once, then fail + alert (?dry=1 only lists them)
    const scans = await sweepStuckScans({ dry }).catch((e) => [`scan sweep failed: ${e instanceof Error ? e.message : e}`])
    // stuck for hours, any age (the sweep above only looks at the last 2 days): fail, no retry, no alert
    const stale = dry ? [] : await closeStaleScans({ force: true }).catch((e) => [`stale close failed: ${e instanceof Error ? e.message : e}`])
    // paid orders with no finished report 10 minutes after payment: start it if missing, alert once
    const orders = await watchPaidOrders({ dry }).catch((e) => [`order watchdog failed: ${e instanceof Error ? e.message : e}`])
    const reminders = await runCallReminders({ dry }).catch((e) => [`call reminders failed: ${e instanceof Error ? e.message : e}`])
    const log = [...swept, ...scans, ...stale, ...orders, ...reminders, ...(await runFollowups({ dry }))]
    if (log.length) console.log('[followups]', log)
    return NextResponse.json({ ok: true, log })
  } catch (e) {
    console.error('[followups] run failed', e)
    return NextResponse.json({ error: e instanceof Error ? e.message : 'failed' }, { status: 500 })
  }
}
