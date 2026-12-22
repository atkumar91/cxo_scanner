// Timing of a scan run in the visitor's browser (Ticket 2: find why some scans take ~8 minutes).
// Background scans save answers.timing on the server (./background.ts); browser scans saved nothing,
// so a slow one could not be explained. The scan page now sends this with the finished or failed scan,
// and it is kept on the job as answers.browserTiming (its own key: a server retry writes answers.timing).
// Pure, so node --test loads it directly (tests/browserTiming.test.mjs).

/** One call to /api/scan for one batch: how long it took, and why it failed when it did. */
export type BrowserAttempt = { batch: number; attempt: number; ms: number; ok: boolean; status?: number; error?: string }

export type BrowserTiming = {
  source: 'browser'
  /** from the start of the scan job to the moment the browser reported done or failed */
  totalMs: number
  /** finding the product page (/resolve-product), all batches with their retries, the final combine */
  resolveMs?: number
  scanMs?: number
  combineMs?: number
  attempts: BrowserAttempt[]
  /** the server's own split for the successful attempt (captureMs can itself be a split by sub-step) */
  server?: Record<string, number | Record<string, number>>
}

const MAX_ATTEMPTS = 10
const MAX_KEYS = 40

const ms = (x: unknown): number | undefined =>
  typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.round(Math.min(x, 24 * 3600_000)) : undefined

function cleanServer(x: unknown): BrowserTiming['server'] | undefined {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return undefined
  const out: NonNullable<BrowserTiming['server']> = {}
  for (const [k, v] of Object.entries(x as Record<string, unknown>).slice(0, MAX_KEYS)) {
    const n = ms(v)
    if (n !== undefined) { out[k.slice(0, 40)] = n; continue }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const sub: Record<string, number> = {}
      for (const [k2, v2] of Object.entries(v as Record<string, unknown>).slice(0, MAX_KEYS)) {
        const n2 = ms(v2)
        if (n2 !== undefined) sub[k2.slice(0, 40)] = n2
      }
      if (Object.keys(sub).length) out[k.slice(0, 40)] = sub
    }
  }
  return Object.keys(out).length ? out : undefined
}

/** What a browser sent, kept only if it is well formed: numbers, at most 10 attempts, short errors. */
export function cleanBrowserTiming(x: unknown): BrowserTiming | null {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null
  const t = x as Record<string, unknown>
  const totalMs = ms(t.totalMs)
  if (totalMs === undefined) return null
  const attempts: BrowserAttempt[] = (Array.isArray(t.attempts) ? t.attempts : []).slice(0, MAX_ATTEMPTS).flatMap((a) => {
    if (!a || typeof a !== 'object') return []
    const r = a as Record<string, unknown>
    const d = ms(r.ms)
    if (d === undefined) return []
    const status = typeof r.status === 'number' && Number.isInteger(r.status) && r.status >= 100 && r.status < 600 ? r.status : undefined
    const error = typeof r.error === 'string' && r.error.trim() ? r.error.trim().slice(0, 200) : undefined
    return [{ batch: Math.max(1, Math.round(Number(r.batch) || 1)), attempt: Math.max(1, Math.round(Number(r.attempt) || 1)), ms: d, ok: r.ok === true, ...(status ? { status } : {}), ...(error ? { error } : {}) }]
  })
  const out: BrowserTiming = { source: 'browser', totalMs, attempts }
  for (const k of ['resolveMs', 'scanMs', 'combineMs'] as const) {
    const n = ms(t[k])
    if (n !== undefined) out[k] = n
  }
  const server = cleanServer(t.server)
  if (server) out.server = server
  return out
}
