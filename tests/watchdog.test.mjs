import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LOOKBACK_MS, PAID_GRACE_MS, isReportOrder, watchAction } from '../lib/fullReport/watchdogRules.ts'
import { alertEmail } from '../lib/scanJobs/alertCore.ts'

const NOW = Date.parse('2026-12-14T12:00:00.000Z')
const session = (over = {}) => ({ id: 'cs_live_1', created: Math.floor((NOW - PAID_GRACE_MS - 60_000) / 1000), payment_status: 'paid', metadata: { product: 'full_report' }, ...over })
const job = (over = {}) => ({ status: 'server', created_at: new Date(NOW - PAID_GRACE_MS - 60_000).toISOString(), answers: { kind: 'report' }, ...over })

test('thresholds', () => {
  assert.equal(PAID_GRACE_MS, 10 * 60_000)
  assert.equal(LOOKBACK_MS, 2 * 3600_000)
})

test('only paid full-report orders count', () => {
  assert.equal(isReportOrder(session()), true)
  assert.equal(isReportOrder(session({ payment_status: 'unpaid' })), false)
  assert.equal(isReportOrder(session({ metadata: { product: 'other' } })), false)
  assert.equal(isReportOrder(session({ metadata: null })), false)
  assert.equal(watchAction(session({ payment_status: 'unpaid' }), null, NOW).kind, 'skip')
})

test('no report job: wait 10 minutes, then start it', () => {
  assert.equal(watchAction(session({ created: Math.floor((NOW - 5 * 60_000) / 1000) }), null, NOW).kind, 'skip')
  assert.deepEqual(watchAction(session(), null, NOW), { kind: 'start' })
})

test('report done or failed: nothing to do (a failure already alerted)', () => {
  assert.equal(watchAction(session(), job({ status: 'done' }), NOW).kind, 'skip')
  assert.equal(watchAction(session(), job({ status: 'failed' }), NOW).kind, 'skip')
})

test('report running: in time, then late once', () => {
  assert.equal(watchAction(session(), job({ created_at: new Date(NOW - 4 * 60_000).toISOString() }), NOW).kind, 'skip')
  assert.deepEqual(watchAction(session(), job(), NOW), { kind: 'late', minutes: 11 })
  assert.equal(watchAction(session(), job({ answers: { watchdogAt: '2026-12-14T11:55:00Z' } }), NOW).kind, 'skip')
})

test('the alert can say what happened instead of "failed"', () => {
  const m = alertEmail({ id: 'j', scan_id: 'report_cs_live_1', url: 'shop.com', email: 'a@b.com', created_at: new Date(NOW).toISOString() }, { what: 'Paid order without a report', step: 'resolve', error: 'x' }, NOW)
  assert.equal(m.subject, 'Paid order without a report · shop.com · resolve · PAID')
})
