// The label queue reads every lab scan, and the label page asks for the next store after each label
// (ticket 5: "the queue will slow down" as customer scans are added daily). What a scan offers the queue
// changes only when it is re-judged, so a small summary of each is kept per server for a few minutes;
// labels are always read fresh, since they are what changes while labelling.
import { getLabels, getTestScan, getTimings, labelQueue, listTestScans, type LabelTimings } from '@/lib/lab/store'

export type QueueItem = { id: string; title: string; status?: string; area?: string; method?: string }
/** One scan as the queue needs it: the checkpoints to label (niche ones left out), and where the scanner answered. */
export type ScanSummary = { id: string; url: string; items: QueueItem[]; answered: string[] }

const TTL = 10 * 60 * 1000
const summaries = new Map<string, { at: number; s: ScanSummary | null }>()
const timingsCache = new Map<string, { at: number; t: LabelTimings }>()

/** At most `limit` storage calls at once: hundreds together make storage drop downloads. */
export async function pool<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}

async function summary(id: string, now: number): Promise<ScanSummary | null> {
  const hit = summaries.get(id)
  if (hit && now - hit.at < TTL) return hit.s
  const scan = await getTestScan(id).catch(() => null)
  const s: ScanSummary | null = scan
    ? {
        id: scan.id,
        url: scan.url,
        items: labelQueue(scan)
          .filter((c) => c.skip !== 'niche')
          .map((c) => ({ id: c.id, title: c.title, status: c.status, area: c.area, method: c.method })),
        answered: scan.answers.filter((a) => a.answer !== 'unknown' && !a.coveredByShopify).map((a) => a.id),
      }
    : null
  summaries.set(id, { at: now, s })
  return s
}

/** Every lab scan's summary with its current labels, in a stable order (by scan id). */
export async function queueScans(): Promise<{ scan: ScanSummary; labels: Record<string, string> }[]> {
  const now = Date.now()
  const list = await listTestScans()
  const live = new Set(list.map((s) => s.id))
  for (const id of Array.from(summaries.keys())) if (!live.has(id)) summaries.delete(id) // deleted scans
  const loaded = await pool(list, 16, async ({ id }) => {
    const scan = await summary(id, now)
    return scan ? { scan, labels: (await getLabels(id).catch(() => ({}))) as Record<string, string> } : null
  })
  return loaded.filter((x): x is { scan: ScanSummary; labels: Record<string, string> } => !!x).sort((a, b) => a.scan.id.localeCompare(b.scan.id))
}

/** Label timings per scan, cached like the summaries (the speed figure is over days, minutes don't matter). */
export async function queueTimings(ids: string[]): Promise<LabelTimings[]> {
  const now = Date.now()
  return pool(ids, 16, async (id) => {
    const hit = timingsCache.get(id)
    if (hit && now - hit.at < TTL) return hit.t
    const t: LabelTimings = await getTimings(id).catch(() => ({}))
    timingsCache.set(id, { at: now, t })
    return t
  })
}
