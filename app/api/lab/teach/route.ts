// Lab: teaching examples per checkpoint (lib/scanV2/examples.ts). GET lists them with image links,
// POST { checkpoint, labId, answer, why, image } adds one (max 3), DELETE ?checkpoint=&id= removes one.
// Any change turns the set off until it is measured again (/api/lab/teach/measure).
import { randomUUID } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { addExample, emptySet, removeExample, type TeachAnswer } from '@/lib/scanV2/examples'
import { getTeachSet, getTestScan, labAllowed, listTeachSets, removeTeachImage, saveTeachImage, saveTeachSet, teachImageUrls } from '@/lib/lab/store'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

const CHECKPOINT = /^rec[A-Za-z0-9]{14}$/
const MAX_BYTES = 150 * 1024
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }

export async function GET(req: NextRequest) {
  if (!labAllowed(req.nextUrl.searchParams.get('key'))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  try {
    const sets = await listTeachSets()
    const urls = await teachImageUrls(sets.flatMap((s) => s.examples.map((e) => e.image)))
    return NextResponse.json({ sets: sets.map((s) => ({ ...s, examples: s.examples.map((e) => ({ ...e, imageUrl: urls[e.image] || '' })) })) })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message || e) }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  if (!labAllowed(req.nextUrl.searchParams.get('key'))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const b = (await req.json().catch(() => ({}))) as { checkpoint?: string; labId?: string; answer?: string; why?: string; image?: string }
  if (!b.checkpoint || !CHECKPOINT.test(b.checkpoint) || !b.labId || !b.image?.startsWith('data:image/jpeg;base64,'))
    return NextResponse.json({ error: 'Need a checkpoint, a lab scan and a JPEG crop.' }, { status: 400 })
  const jpeg = Buffer.from(b.image.split(',')[1], 'base64')
  if (jpeg.length > MAX_BYTES) return NextResponse.json({ error: 'Crop too large: select a smaller area.' }, { status: 413 })
  try {
    const scan = await getTestScan(b.labId)
    if (!scan) return NextResponse.json({ error: 'Lab scan not found' }, { status: 404 })
    const now = new Date().toISOString()
    const set = (await getTeachSet(b.checkpoint)) || emptySet(b.checkpoint, now)
    const id = randomUUID().slice(0, 8)
    // validate before storing anything
    const check = addExample(set, { id, answer: b.answer as TeachAnswer, why: b.why || '', image: 'pending', labId: scan.id, store: host(scan.url), at: now }, now)
    if ('error' in check) return NextResponse.json({ error: check.error }, { status: set.examples.length >= 3 ? 409 : 400 })
    const image = await saveTeachImage(b.checkpoint, id, jpeg)
    const next = addExample(set, { id, answer: b.answer as TeachAnswer, why: b.why || '', image, labId: scan.id, store: host(scan.url), aiAnswer: scan.answers.find((a) => a.id === b.checkpoint)?.answer, at: now }, now)
    if ('error' in next) return NextResponse.json({ error: next.error }, { status: 400 })
    await saveTeachSet(next).catch(async (e) => { await removeTeachImage(image); throw e })
    return NextResponse.json({ ok: true, set: next })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message || e) }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  const q = req.nextUrl.searchParams
  if (!labAllowed(q.get('key'))) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const checkpoint = q.get('checkpoint') || ''
  const id = q.get('id') || ''
  if (!CHECKPOINT.test(checkpoint) || !id) return NextResponse.json({ error: 'Need a checkpoint and an example id.' }, { status: 400 })
  try {
    const set = await getTeachSet(checkpoint)
    const ex = set?.examples.find((e) => e.id === id)
    if (!set || !ex) return NextResponse.json({ error: 'Example not found' }, { status: 404 })
    const next = removeExample(set, id, new Date().toISOString())
    await saveTeachSet(next)
    await removeTeachImage(ex.image)
    return NextResponse.json({ ok: true, set: next })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message || e) }, { status: 500 })
  }
}
