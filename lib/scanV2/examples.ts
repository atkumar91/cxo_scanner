// Teaching examples: Louis's past corrections shown to the judge ("this screenshot = fail, because …").
// At most 3 per checkpoint; a set reaches the judge only after a measurement shows it helps a checkpoint under
// 90%. Pure: no imports, never throws, so node --test loads it directly (tests/examples.test.mjs).

export type TeachAnswer = 'pass' | 'fail' | 'na'
export type TeachExample = { id: string; answer: TeachAnswer; why: string; image: string; labId: string; store: string; aiAnswer?: string; at: string }
export type Rate = { agree: number; labelled: number }
export type Measurement = { before: Rate; after: Rate; scans: number; costUsd: number; model: string; at: string }
export type TeachSet = { checkpoint: string; examples: TeachExample[]; active: boolean; measured?: Measurement; updatedAt: string }

export const MAX_EXAMPLES = 3
export const EXAMPLES_HEADER = 'WORKED EXAMPLES FROM OTHER STORES (already judged by CXO studio; they show how to apply the rule, they are not this page):'
export const EXAMPLES_FOOTER = 'End of examples. Judge THIS page only. Reply with the JSON object only.'
const WORD: Record<string, string> = { pass: 'PASS', fail: 'FAIL', na: 'NOT RELEVANT' }

export function emptySet(checkpoint: string, now: string): TeachSet {
  return { checkpoint, examples: [], active: false, updatedAt: now }
}

/** Any change makes the old measurement meaningless: the set goes off until it is measured again. */
function changed(set: TeachSet, examples: TeachExample[], now: string): TeachSet {
  const { measured: _old, ...rest } = set
  return { ...rest, examples, active: false, updatedAt: now }
}

export function addExample(set: TeachSet, ex: TeachExample, now: string): TeachSet | { error: string } {
  if (set.examples.length >= MAX_EXAMPLES) return { error: `this checkpoint already has ${MAX_EXAMPLES} examples: remove one first` }
  if (!WORD[ex.answer]) return { error: 'the answer must be pass, fail or not relevant' }
  const why = (ex.why || '').trim().slice(0, 200)
  if (!why) return { error: 'say in one line why' }
  return changed(set, [...set.examples, { ...ex, why }], now)
}

export function removeExample(set: TeachSet, id: string, now: string): TeachSet {
  return changed(set, set.examples.filter((e) => e.id !== id), now)
}

/** The examples a judge call gets, per checkpoint it judges: active sets only (unless measuring), at most 3,
 *  never one cropped from the scan being judged. */
export function examplesFor(rules: { id: string }[], sets: TeachSet[], opts: { exceptLabId?: string; exceptStore?: string; includeInactive?: boolean } = {}): Record<string, TeachExample[]> {
  const ids = new Set(rules.map((r) => r.id))
  const out: Record<string, TeachExample[]> = {}
  for (const s of sets) {
    if (!ids.has(s.checkpoint) || (!s.active && !opts.includeInactive)) continue
    // never the page being judged, nor another scan of the same store: that would hand the AI the answer
    const list = s.examples.filter((e) => e.labId !== opts.exceptLabId && (!opts.exceptStore || e.store !== opts.exceptStore)).slice(0, MAX_EXAMPLES)
    if (list.length) out[s.checkpoint] = list
  }
  return out
}

/** What the AI reads above an example's picture. */
export function exampleText(checkpoint: { id: string; title?: string }, ex: { answer: string; why: string }): string {
  return `[example for ${checkpoint.id}${checkpoint.title ? ` "${checkpoint.title}"` : ''}: correct answer ${WORD[ex.answer] || ex.answer.toUpperCase()}, because ${ex.why}]`
}

/** The request with the example blocks after it; the very same array when there are none. */
export function withExamples<T>(content: T[], blocks: T[]): T[] {
  return blocks.length ? [...content, ...blocks] : content
}

/** Agreement with the labels, the scoreboard's way: "skip" labels and "couldn't check" answers left out. */
export function agreement(pairs: { label?: string; answer?: string }[]): Rate {
  let agree = 0
  let labelled = 0
  for (const p of pairs) {
    if (!p.label || p.label === 'skip' || !p.answer || p.answer === 'unknown') continue
    labelled++
    if (p.label === p.answer) agree++
  }
  return { agree, labelled }
}

const rate = (r: Rate) => (r.labelled ? r.agree / r.labelled : 0)

/** Examples go on only for a checkpoint under the target before, and only when they raise its agreement. */
export function shouldActivate(m: { before: Rate; after: Rate } | undefined, target = 0.9): boolean {
  if (!m || !m.before.labelled || !m.after.labelled) return false
  return rate(m.before) < target && rate(m.after) > rate(m.before)
}

/** One judge call without and one with the examples, per labelled scan. */
export function estimateCalls(scans: number): number {
  return scans * 2
}

export type JudgeExample = { answer: string; why: string; dataUrl: string }
type Block = { type: 'text'; text: string } | { type: 'image_url'; imageUrl: { url: string } }

/** The examples part of a judge request for one group of checkpoints: [] when none of them has examples. */
export function exampleBlocks(group: { id: string; title?: string }[], examples: Record<string, JudgeExample[]> | undefined): Block[] {
  if (!examples) return []
  const out: Block[] = []
  for (const r of group)
    for (const ex of (examples[r.id] || []).slice(0, MAX_EXAMPLES)) {
      out.push({ type: 'text', text: exampleText(r, ex) })
      out.push({ type: 'image_url', imageUrl: { url: ex.dataUrl } })
    }
  return out.length ? [{ type: 'text', text: EXAMPLES_HEADER }, ...out, { type: 'text', text: EXAMPLES_FOOTER }] : []
}

/** Checkpoints production answers without the plain judge (a second look by another model, or code that
 *  measures the page) can't be measured with and without examples: the numbers would not be what customers get. */
export function canMeasure(id: string, settled: { doubleCheck: string[]; measured: string[] }): boolean {
  return !settled.doubleCheck.includes(id) && !settled.measured.includes(id)
}

/** The work's result, or `fallback` when it fails or takes longer than `ms` (a scan must not wait on examples). */
export function raceTimeout<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<T>((resolve) => { timer = setTimeout(() => resolve(fallback), ms) })
  return Promise.race([work.catch(() => fallback), late]).finally(() => clearTimeout(timer))
}

