// Weekly accuracy email (Vercel cron, Monday 07:00 UTC, vercel.json): what to promote, what to demote, what
// customers flagged and the totals, to the team inbox. ?dry=1 returns the email as a page and sends nothing.
// Auth: the CRON_SECRET bearer Vercel sends, or the lab key (lib/lab/cronAuth.ts); never the x-vercel-cron header.
import { NextRequest, NextResponse } from 'next/server'
import { fetchAllRecordsForFormula, getConversionCheckpointRules, getListRecordsBaseUrl } from '@/lib/conversionCheckpoints/getCheckpointRules'
import { cronOrLab } from '@/lib/lab/cronAuth'
import { loadAllLabScans, scoreboard } from '@/lib/lab/scoreboard'
import { weeklyReport, withLiveStatus } from '@/lib/lab/weekly'
import { verdictOf } from '@/lib/lab/verdict'
import { listFlags } from '@/lib/lab/store'
import { flagCounts } from '@/lib/lab/flagRules'
import { PROMOTE_TOKEN_DAYS, signPromoteToken } from '@/lib/lab/promoteToken'
import { sendEmail } from '@/lib/email/send'
import { ALERT_TO } from '@/lib/scanJobs/alertCore'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const maxDuration = 300

/** Off checkpoints are never fetched by the scanner: one count from Airtable. Null when it can't be read. */
async function countOff(): Promise<number | null> {
  const apiKey = process.env.API_KEY
  if (!apiKey) return null
  const base = getListRecordsBaseUrl(process.env.API_URL ?? 'https://api.airtable.com/v0/app1HP8C17pAMjacf/Conversion%20Checkpoints')
  const r = await fetchAllRecordsForFormula(base, apiKey, "AND(NOT({Archived}), {Scanner status}='Off')").catch(() => null)
  return r && r.ok ? r.records.length : null
}

export async function GET(req: NextRequest) {
  if (!cronOrLab(req)) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  try {
    // flags failing to load must not stop the email: null shows "not available" instead of a wrong "no flags"
    const [scans, rules, off, allFlags] = await Promise.all([loadAllLabScans(), getConversionCheckpointRules(), countOff(), listFlags().catch((e) => { console.warn('[weekly] flags not read', e); return null })])
    const statusOf = (rec: { fields?: Record<string, unknown> }) => String(rec.fields?.['Scanner status'] || '')
    const records = rules.ok ? rules.records : []
    // today's status from Airtable, not the one saved with old scans (lib/lab/scoreboard.ts keeps that)
    const statusById = new Map(records.map((r) => [r.id, statusOf(r)] as const).filter(([, st]) => st === 'Live' || st === 'Draft'))
    const now = new Date()
    const exp = now.getTime() + PROMOTE_TOKEN_DAYS * 86_400_000
    // production links stay on cxo.studio; staging/preview links open the deployment that signed them, so they are
    // checked with that environment's own LAB_KEY (pre-production and production keys are separate in Vercel)
    const DRAFTS = process.env.VERCEL_ENV === 'production' ? 'https://cxo.studio/scan/lab/drafts' : `${req.nextUrl.origin}/scan/lab/drafts`
    const report = weeklyReport({
      rows: rules.ok ? withLiveStatus(scoreboard(scans).rows, statusById, verdictOf) : scoreboard(scans).rows,
      totals: rules.ok ? { live: records.filter((r) => statusOf(r) === 'Live').length, draft: records.filter((r) => statusOf(r) === 'Draft').length, off } : { live: null, draft: null, off },
      flags: allFlags && Object.entries(flagCounts(allFlags, now, 7)).map(([id, c]) => ({ id, title: allFlags.find((f) => f.checkpoint === id)?.title || id, ...c })),
      promoteLink: (row) => {
        const t = signPromoteToken(row.id, exp, process.env.LAB_KEY)
        return t ? `${DRAFTS}?checkpoint=${row.id}&exp=${exp}&t=${t}` : `${DRAFTS}?checkpoint=${row.id}`
      },
      now,
      test: process.env.VERCEL_ENV !== 'production',
    })
    if (req.nextUrl.searchParams.get('dry') === '1')
      return new Response(`<!doctype html><meta charset="utf-8"><title>${report.subject.replace(/</g, '&lt;')}</title><body style="margin:24px"><p style="font:12px monospace;color:#6b6a64">Subject: ${report.subject.replace(/</g, '&lt;')} · to ${ALERT_TO} · dry run, not sent</p>${report.html}</body>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
    const sent = await sendEmail({ to: ALERT_TO, subject: report.subject, text: report.text, html: report.html })
    if (!sent.sent) {
      console.error('[weekly] accuracy email not sent', sent.error)
      return NextResponse.json({ sent: false, error: sent.error }, { status: 502 })
    }
    return NextResponse.json({ sent: true, counts: report.counts })
  } catch (e) {
    console.error('[weekly] failed', e)
    return NextResponse.json({ error: String((e as Error)?.message || e) }, { status: 500 })
  }
}
