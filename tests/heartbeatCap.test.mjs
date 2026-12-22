import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_BROWSER_MS, STUCK_MS, TOO_OLD_MS, beatCutoff, sweepAction } from '../lib/scanJobs/sweepRules.ts'

const NOW = Date.parse('2026-12-16T12:00:00.000Z')
const iso = (ms) => new Date(ms).toISOString()

test('the cap leaves real scans alone: slowest seen in the 50-store run was 249 s', () => {
  assert.ok(MAX_BROWSER_MS >= 2 * 249_000, 'at least twice the slowest real scan')
  assert.ok(MAX_BROWSER_MS + STUCK_MS < TOO_OLD_MS, 'a capped job is still retried and alerted, not closed silently as too old')
})

test('beatCutoff: heartbeats keep only jobs created after it alive', () => {
  assert.equal(beatCutoff(NOW), iso(NOW - MAX_BROWSER_MS))
})

test('bombas: a tab hung on a bot wall stops counting as alive, then the sweeper retries and later fails + alerts', () => {
  // the last heartbeat that still counted was at created + MAX_BROWSER_MS; the sweeper sees it quiet after STUCK_MS
  const created = NOW - MAX_BROWSER_MS - STUCK_MS - 1000
  const job = { id: 'j', scan_id: 'abc', status: 'running', updated_at: iso(created + MAX_BROWSER_MS), attempts: 0, step: 'capture', answers: {} }
  assert.deepEqual(sweepAction(job, NOW), { kind: 'retry', mode: 'classic', to: 'server' })
  const after = sweepAction({ ...job, status: 'server', attempts: 1 }, NOW)
  assert.equal(after.kind, 'fail')
  assert.equal(after.alert, true)
  assert.match(after.error, /timed out at capture/)
})
