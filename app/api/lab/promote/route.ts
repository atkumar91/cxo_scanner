// Test lab: change a checkpoint's Scanner status in Airtable (Promote to Live, back to Draft, audit only).
// Louis clicks; the change and the score at that moment are logged in the lab storage.
// From the weekly email (lib/lab/weekly.ts): a signed one-checkpoint link (lib/lab/promoteToken.ts) may promote
// that checkpoint to Live without the lab key, and GET shows what it is about; nothing else.
import { NextRequest, NextResponse } from 'next/server'
import { getConversionCheckpointRules, getListRecordsBaseUrl, refreshCheckpointRulesCache } from '@/lib/conversionCheckpoints/getCheckpointRules'
import { labAllowed, logPromotion } from '@/lib/lab/store'
import { loadAllLabScans, scoreboard } from '@/lib/lab/scoreboard'
import { verifyPromoteToken } from '@/lib/lab/promoteToken'

const tokenOk = (id: string, exp: unknown, t: unknown) => typeof t === 'string' && verifyPromoteToken(id, Number(exp), t, process.env.LAB_KEY, Date.now())

/** The checkpoint as Airtable lists it (Live or Draft), or null: a link for anything else does nothing. */
async function checkpointRecord(id: string) {
  const rules = await getConversionCheckpointRules()
  const rec = rules.ok ? rules.records.find((r) => r.id === id) : undefined
  return rec ? { id, title: String(rec.fields?.['Conversion Checkpoint'] || rules.ok && rules.rules.find((r) => r.id === id)?.title || id), status: String(rec.fields?.['Scanner status'] || '') } : null
}

/** For the email link's card: what this checkpoint is and how it scores. Token only, read-only. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  const id = q.get('checkpoint') || ''
  if (!/^rec[A-Za-z0-9]{14}$/.test(id) || !(labAllowed(q.get('key')) || tokenOk(id, q.get('exp'), q.get('t')))) return NextResponse.json({ error: 'This link has expired or is not valid.' }, { status: 403 })
  const rec = await checkpointRecord(id).catch(() => null)
  if (!rec) return NextResponse.json({ error: 'Checkpoint not found' }, { status: 404 })
  const row = scoreboard(await loadAllLabScans()).rows.find((r) => r.id === id)
  return NextResponse.json({ ...rec, labelled: row?.labelled || 0, agree: row?.agree || 0 })
}

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
// the email card's GET reads every lab scan for the checkpoint's numbers, like /api/lab/scans
export const maxDuration = 120

const ACTIONS: Record<string, Record<string, unknown>> = {
  live: { 'Scanner status': 'Live' },
  draft: { 'Scanner status': 'Draft' },
  audit: { 'Scanner status': 'Draft', 'Check method': 'Manual (audit only)' },
  off: { 'Scanner status': 'Off' },
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { id?: string; action?: string; title?: string; score?: string; exp?: number; t?: string }
  // the lab key for anything; the email's signed link only to promote its own checkpoint to Live
  const viaEmail = !labAllowed(req.nextUrl.searchParams.get('key'))
  if (viaEmail && !(body.action === 'live' && body.id && tokenOk(body.id, body.exp, body.t))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const fields = ACTIONS[body.action || '']
  if (!body.id || !/^rec[A-Za-z0-9]{14}$/.test(body.id) || !fields) return NextResponse.json({ error: 'Need a checkpoint id and an action (live, draft, audit, off).' }, { status: 400 })
  if (viaEmail && !(await checkpointRecord(body.id).catch(() => null))) return NextResponse.json({ error: 'Checkpoint not found' }, { status: 404 })
  const apiUrl = process.env.API_URL ?? 'https://api.airtable.com/v0/app1HP8C17pAMjacf/Conversion%20Checkpoints'
  const apiKey = process.env.API_KEY
  if (!apiKey) return NextResponse.json({ error: 'API_KEY missing on this deployment.' }, { status: 500 })
  const res = await fetch(`${getListRecordsBaseUrl(apiUrl)}/${body.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields, typecast: true }),
    cache: 'no-store',
  })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) {
    const msg = (out as any)?.error?.message || (out as any)?.error?.type || res.status
    return NextResponse.json({ error: `Airtable refused the change (${msg}). The token needs write access to this base.` }, { status: 502 })
  }
  await logPromotion({ id: body.id, title: body.title, action: body.action, score: body.score, ...(viaEmail ? { via: 'email link' } : {}) }).catch(() => {})
  await refreshCheckpointRulesCache().catch(() => {})
  return NextResponse.json({ ok: true, fields })
}
