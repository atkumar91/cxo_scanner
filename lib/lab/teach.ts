// Teaching examples for the judge: the sets in the lab bucket with their crops as data URLs, cached for
// 10 minutes. Any failure means "no examples": a scan never fails because of them.
import { examplesFor, raceTimeout, type JudgeExample, type TeachSet } from '@/lib/scanV2/examples'
import { listTeachSets, teachImageData } from '@/lib/lab/store'

const TTL_MS = 10 * 60 * 1000
const LOAD_TIMEOUT_MS = 3000
let cache: { at: number; sets: TeachSet[] } | null = null
const images = new Map<string, string>()

type Opts = { exceptLabId?: string; exceptStore?: string; includeInactive?: boolean; fresh?: boolean }

/** Capped at 3 s: a slow or hanging storage call means "no examples", never a stalled scan. */
export function loadJudgeExamples(rules: { id: string }[], opts: Opts = {}): Promise<Record<string, JudgeExample[]>> {
  return raceTimeout(load(rules, opts), LOAD_TIMEOUT_MS, {})
}

async function load(rules: { id: string }[], opts: Opts): Promise<Record<string, JudgeExample[]>> {
  try {
    if (opts.fresh || !cache || Date.now() - cache.at > TTL_MS) cache = { at: Date.now(), sets: await listTeachSets() }
    const picked = examplesFor(rules, cache.sets, opts)
    const out: Record<string, JudgeExample[]> = {}
    for (const [id, list] of Object.entries(picked)) {
      const withImages: JudgeExample[] = []
      const urls = await Promise.all(list.map(async (ex) => {
        let dataUrl = images.get(ex.image)
        if (!dataUrl) {
          dataUrl = (await teachImageData(ex.image)) || ''
          if (dataUrl) images.set(ex.image, dataUrl)
        }
        return dataUrl
      }))
      list.forEach((ex, i) => { if (urls[i]) withImages.push({ answer: ex.answer, why: ex.why, dataUrl: urls[i]! }) })
      if (withImages.length) out[id] = withImages
    }
    return out
  } catch (e) {
    console.warn('[teach] examples not loaded, judging without', String((e as Error)?.message || e).slice(0, 200))
    return {}
  }
}
