import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanBrowserTiming } from '../lib/scanJobs/browserTiming.ts'

test('a slow browser scan keeps each attempt, its error and the server split', () => {
  const t = cleanBrowserTiming({
    source: 'browser',
    totalMs: 558_123.4,
    resolveMs: 2100,
    scanMs: 540_000,
    combineMs: 900,
    attempts: [
      { batch: 1, attempt: 1, ms: 300_400, ok: false, status: 504, error: 'Failed to scan batch 1' },
      { batch: 1, attempt: 2, ms: 238_000, ok: true, status: 200 },
    ],
    server: { captureMs: { desktopOpen: 29454, 'd.scroll': 6565 }, judgeMs: 41000, stageMs: 3000 },
  })
  assert.equal(t.source, 'browser')
  assert.equal(t.totalMs, 558_123)
  assert.deepEqual(t.attempts[0], { batch: 1, attempt: 1, ms: 300_400, ok: false, status: 504, error: 'Failed to scan batch 1' })
  assert.equal(t.attempts[1].ok, true)
  assert.deepEqual(t.server.captureMs, { desktopOpen: 29454, 'd.scroll': 6565 })
  assert.equal(t.server.judgeMs, 41000)
  assert.equal(t.resolveMs, 2100)
})

test('without a total, or not an object, nothing is kept', () => {
  for (const x of [null, undefined, 'x', 42, [], {}, { totalMs: -1 }, { totalMs: 'slow' }]) assert.equal(cleanBrowserTiming(x), null)
})

test('odd input is trimmed: at most 10 attempts, short errors, numbers only', () => {
  const many = Array.from({ length: 15 }, (_, i) => ({ batch: 1, attempt: i + 1, ms: 1000, ok: false, error: 'e'.repeat(500) }))
  const t = cleanBrowserTiming({ totalMs: 5000, scanMs: 'x', attempts: [...many, 'junk'], server: { judgeMs: 'fast', note: 'hi', stageMs: 10 } })
  assert.equal(t.attempts.length, 10)
  assert.equal(t.attempts[0].error.length, 200)
  assert.equal(t.scanMs, undefined)
  assert.deepEqual(t.server, { stageMs: 10 })
  assert.equal(cleanBrowserTiming({ totalMs: 1, attempts: [{ ms: 5, status: 99999 }] }).attempts[0].status, undefined)
})
