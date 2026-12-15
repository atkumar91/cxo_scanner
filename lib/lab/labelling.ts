// Labelling in the lab, faster and more reliable (ClickUp "Label faster and better"): keys, Unsure with a reason,
// the screenshots a checkpoint is about, calibration against Louis, Measured first, and the time per label.
// Pure: no imports, so node --test loads it directly (tests/labelling.test.mjs).

export type LabelValue = 'pass' | 'fail' | 'na' | 'skip'
type KeyAction = 'pass' | 'fail' | 'na' | 'unsure' | 'accept' | 'disagree' | 'prev' | 'next'

/** What a key press does on the label page. Nothing while typing in a field. */
export function keyAction(key: string, s: { typing: boolean; aiShown: boolean }): KeyAction | null {
  if (s.typing) return null
  if (key === 'ArrowLeft') return 'prev'
  if (key === 'ArrowRight') return 'next'
  const k = key.toLowerCase()
  if (k === 'p') return 'pass'
  if (k === 'f') return 'fail'
  if (k === 'n') return 'na'
  if (k === 'u' || k === 's') return 'unsure' // S was "Can't tell": kept
  if (s.aiShown && k === 'a') return 'accept'
  if (s.aiShown && k === 'd') return 'disagree'
  return null
}

/** Unsure is saved only with one line why: it goes to Louis. */
export function canSaveUnsure(note: string | undefined): boolean {
  return !!note && note.trim().length > 0
}

type ScanLabels = { id: string; url: string; createdAt: string; checkpoints: { id: string; title: string }[]; labels: Record<string, string>; notes: Record<string, string> }

/** Every Unsure label (stored as skip) with its reason, newest scan first: Louis's list. */
export function unsureItems(scans: ScanLabels[]) {
  const out: { scan: string; url: string; checkpoint: string; title: string; note: string; createdAt: string }[] = []
  for (const s of [...scans].sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
    for (const c of s.checkpoints)
      if (s.labels[c.id] === 'skip') out.push({ scan: s.id, url: s.url, checkpoint: c.id, title: c.title, note: s.notes[c.id] || '', createdAt: s.createdAt })
  return out
}

// Menu: on the desktop and mobile tabs its button sits in the header; the opened menu has its own tab
const TOP = new Set(['First screen', 'Header', 'Menu', 'Buy box', 'Pop-up or banner'])
const FOOTER = 'Footer'

/**
 * Which screenshots of a desktop or mobile page show the part a checkpoint is about ("Seen in", else its "Page
 * area"): the first one for the top of the page, the footer ones for the footer. Anything else, or nothing known:
 * every screenshot (never hide what might be needed).
 */
export function focusTiles(labels: string[], seenIn: string[] | undefined, area?: string): { focus: number[]; rest: number[] } {
  const all = labels.map((_, i) => i)
  const places = seenIn && seenIn.length ? seenIn : area ? [area] : []
  if (!labels.length || !places.length || places.some((p) => !TOP.has(p) && p !== FOOTER)) return { focus: all, rest: [] }
  const focus = new Set<number>()
  if (places.some((p) => TOP.has(p))) focus.add(0)
  if (places.includes(FOOTER)) {
    const footer = all.filter((i) => /footer|page bottom/i.test(labels[i]))
    for (const i of footer.length ? footer : [labels.length - 1]) focus.add(i)
  }
  const f = all.filter((i) => focus.has(i))
  return { focus: f, rest: all.filter((i) => !focus.has(i)) }
}

/** A second labeller's name for ?as= (letters and digits, at most 20), lower case; anything else is refused. */
export function validLabeller(as: string | null | undefined): string | null {
  return as && /^[a-z0-9]{1,20}$/i.test(as) ? as.toLowerCase() : null
}

/** Where a scan's labels live: Louis's in labels/, a calibrating labeller's apart in calib/<name>/. */
export function labelPath(scanId: string, as?: string | null): string {
  return as ? `calib/${as}/${scanId}` : `labels/${scanId}`
}

const ANSWER = new Set(['pass', 'fail', 'na'])

/** Agreement between Louis and a second labeller on one scan: only checkpoints both answered (not Unsure). */
export function calibration(louis: Record<string, string>, other: Record<string, string>): { agree: number; compared: number; disagreements: string[] } {
  let agree = 0
  let compared = 0
  const disagreements: string[] = []
  for (const [id, l] of Object.entries(louis)) {
    const o = other[id]
    if (!ANSWER.has(l) || !o || !ANSWER.has(o)) continue
    compared++
    if (l === o) agree++
    else disagreements.push(id)
  }
  return { agree, compared, disagreements }
}

/** Calibrated: at least 90% agreement over at least 3 scans both labelled. */
export function calibrated(perScan: { agree: number; compared: number }[]): { rate: number | null; scans: number; ok: boolean } {
  const used = perScan.filter((s) => s.compared > 0)
  const compared = used.reduce((n, s) => n + s.compared, 0)
  const rate = compared ? used.reduce((n, s) => n + s.agree, 0) / compared : null
  return { rate, scans: used.length, ok: rate !== null && used.length >= 3 && rate >= 0.9 }
}

/** The labelling queue: checkpoints still needing labels first, Measured ones first among those (they need
 *  only 3 stores and go Live fastest); then, as before, the fewest labels and the most stores first. */
export function queueOrder<T extends { labelled: number; method?: string; title: string; stores?: number }>(rows: T[], minFor: (method?: string) => number): T[] {
  const rank = (r: T) => (r.labelled < minFor(r.method) ? (r.method === 'Measured' ? 0 : 1) : 2)
  return [...rows].sort((a, b) => rank(a) - rank(b) || a.labelled - b.labelled || (b.stores || 0) - (a.stores || 0) || a.title.localeCompare(b.title))
}

const MAX_MS = 5 * 60 * 1000

/** Time from showing a checkpoint to labelling it; a break longer than 5 minutes counts as 5. */
export function capTiming(ms: number): number | null {
  return Number.isFinite(ms) && ms > 0 ? Math.min(ms, MAX_MS) : null
}

const median = (xs: number[]): number | null => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2)
}

/** Median seconds per label: the last 7 days, and the 30 days before. */
export function labelSpeed(entries: { ms: number; at: string }[], now: Date): { week: { median: number | null; count: number }; before: { median: number | null; count: number } } {
  const day = 86400000
  const week: number[] = []
  const before: number[] = []
  for (const e of entries) {
    const age = now.getTime() - Date.parse(e.at)
    if (!(age >= 0)) continue
    if (age <= 7 * day) week.push(e.ms / 1000)
    else if (age <= 37 * day) before.push(e.ms / 1000)
  }
  return { week: { median: median(week), count: week.length }, before: { median: median(before), count: before.length } }
}

/** Time only a checkpoint's first label (a quick correction would otherwise replace it and pull the median
 *  down), and never calibration labels. */
export function shouldTime(previous: string | undefined, calibrating: boolean): boolean {
  return !calibrating && !previous
}
