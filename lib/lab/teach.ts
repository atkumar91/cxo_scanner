// Teaching examples for the judge: the sets in the lab bucket with their crops as data URLs, cached for
// 10 minutes. Any failure means "no examples": a scan never fails because of them.
import { examplesFor, type JudgeExample, type TeachSet } from '@/lib/scanV2/examples'
import { listTeachSets, teachImageData } from '@/lib/lab/store'

const TTL_MS = 10 * 60 * 1000
let cache: { at: number; sets: TeachSet[] } | null = null
const images = new Map<string, string>()

export async function loadJudgeExamples(rules: { id: string }[], opts: { exceptLabId?: string; includeInactive?: boolean; fresh?: boolean } = {}): Promise<Record<string, JudgeExample[]>> {
  try {
    if (opts.fresh || !cache || Date.now() - cache.at > TTL_MS) cache = { at: Date.now(), sets: await listTeachSets() }
    const picked = examplesFor(rules, cache.sets, opts)
    const out: Record<string, JudgeExample[]> = {}
    for (const [id, list] of Object.entries(picked)) {
      const withImages: JudgeExample[] = []
      for (const ex of list) {
        let dataUrl = images.get(ex.image)
        if (!dataUrl) {
          dataUrl = (await teachImageData(ex.image)) || ''
          if (dataUrl) images.set(ex.image, dataUrl)
        }
        if (dataUrl) withImages.push({ answer: ex.answer, why: ex.why, dataUrl })
      }
      if (withImages.length) out[id] = withImages
    }
    return out
  } catch (e) {
    console.warn('[teach] examples not loaded, judging without', String((e as Error)?.message || e).slice(0, 200))
    return {}
  }
}
