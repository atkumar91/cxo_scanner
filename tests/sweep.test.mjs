import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_RETRIES, STUCK_MS, TOO_OLD_MS, WAIT_EMAIL_MS, sweepAction } from '../lib/scanJobs/sweepRules.ts'

const NOW = Date.parse('2026-12-14T12:00:00.000Z')
const ago = (ms) => new Date(NOW - ms).toISOString()
const job = (over = {}) => ({ id: 'j1', scan_id: 'bg_1', status: 'capturing', updated_at: ago(STUCK_MS + 1000), attempts: 0, step: 'capture', answers: { bg: true }, ...over })

test('thresholds', () => {
  assert.equal(MAX_RETRIES, 1)
  assert.ok(STUCK_MS > 5 * 60_000, 'longer than the 300 s function limit')
  assert.equal(WAIT_EMAIL_MS, 60 * 60_000)
})

test('a scan still moving is left alone', () => {
  assert.equal(sweepAction(job({ updated_at: ago(STUCK_MS - 1000) }), NOW).kind, 'skip')
})

test('finished jobs and reports are skipped', () => {
  assert.equal(sweepAction(job({ status: 'done' }), NOW).kind, 'skip')
  assert.equal(sweepAction(job({ status: 'failed' }), NOW).kind, 'skip')
  assert.equal(sweepAction(job({ scan_id: 'report_cs_live_1' }), NOW).kind, 'skip')
  assert.equal(sweepAction(job({ scan_id: 'report_x__product', answers: { kind: 'report' } }), NOW).kind, 'skip')
})

test('first time stuck: retry; background → capturing, classic → server', () => {
  for (const status of ['capturing', 'judging']) assert.deepEqual(sweepAction(job({ status }), NOW), { kind: 'retry', mode: 'background', to: 'capturing' })
  for (const status of ['running', 'server']) assert.deepEqual(sweepAction(job({ status, scan_id: 'abc', answers: {} }), NOW), { kind: 'retry', mode: 'classic', to: 'server' })
  // attempts missing (before the migration) counts as 0
  assert.equal(sweepAction(job({ attempts: undefined }), NOW).kind, 'retry')
})

test('stuck after the retry: fail with the step, alert', () => {
  assert.deepEqual(sweepAction(job({ attempts: 1, step: 'judge', status: 'judging' }), NOW), { kind: 'fail', error: 'timed out at judge (no progress for 6 minutes, after a retry)', alert: true })
  assert.match(sweepAction(job({ attempts: 1, step: null }), NOW).error, /timed out at unknown step/)
})

test('captured without email: waits, then closes silently after 60 minutes', () => {
  assert.equal(sweepAction(job({ status: 'captured', answers: { bg: true }, updated_at: ago(30 * 60_000) }), NOW).kind, 'skip')
  assert.deepEqual(sweepAction(job({ status: 'captured', answers: { bg: true }, updated_at: ago(WAIT_EMAIL_MS + 1000) }), NOW), { kind: 'fail', error: 'closed: no email given within 60 minutes', alert: false })
})

test('captured with the email given but never judged: stuck like any other', () => {
  assert.equal(sweepAction(job({ status: 'captured', answers: { bg: true, judge: true } }), NOW).kind, 'retry')
})

test('prospects: closed without retry or alert', () => {
  const a = sweepAction(job({ scan_id: 'prospect_1', answers: { bg: true, prospect: true } }), NOW)
  assert.equal(a.kind, 'fail')
  assert.equal(a.alert, false)
})

test('stuck for hours (from before the sweeper): closed silently, no retry', () => {
  const a = sweepAction(job({ updated_at: ago(TOO_OLD_MS + 1000) }), NOW)
  assert.deepEqual(a, { kind: 'fail', error: 'timed out at capture (found stuck, too old to retry)', alert: false })
})

test('stuck for hours: closed wherever seen, never retried or alerted', async () => {
  const { HARD_STUCK_MS, staleFail } = await import('../lib/scanJobs/sweepRules.ts')
  assert.ok(HARD_STUCK_MS >= 60 * 60_000, 'far past the 300 s function limit and the 60 min email wait')
  // a test scan left "running" for 26 hours (beardbrand, 17 Dec): failed with the step it was at
  assert.equal(staleFail(job({ status: 'running', scan_id: 'abc', answers: {}, step: null, updated_at: ago(26 * 3600_000) }), NOW), 'timed out at unknown step (found stuck, too old to retry)')
  for (const status of ['running', 'server', 'capturing', 'judging']) assert.match(staleFail(job({ status, updated_at: ago(HARD_STUCK_MS) }), NOW), /^timed out at capture/)
  // any age: weeks old too
  assert.ok(staleFail(job({ updated_at: ago(30 * 24 * 3600_000) }), NOW))
  // captured, no email: closed as such
  assert.equal(staleFail(job({ status: 'captured', answers: { bg: true }, updated_at: ago(HARD_STUCK_MS) }), NOW), 'closed: no email given within 60 minutes')
})

test('stale close leaves the rest alone', async () => {
  const { HARD_STUCK_MS, staleFail } = await import('../lib/scanJobs/sweepRules.ts')
  // younger than the limit: the sweeper's retry still gets its chance
  assert.equal(staleFail(job({ updated_at: ago(HARD_STUCK_MS - 60_000) }), NOW), null)
  assert.equal(staleFail(job({ updated_at: ago(STUCK_MS + 1000) }), NOW), null)
  for (const status of ['done', 'failed']) assert.equal(staleFail(job({ status, updated_at: ago(HARD_STUCK_MS * 10) }), NOW), null)
  assert.equal(staleFail(job({ scan_id: 'report_cs_live_1', updated_at: ago(HARD_STUCK_MS * 10) }), NOW), null)
  assert.equal(staleFail(job({ updated_at: undefined }), NOW), null)
})
