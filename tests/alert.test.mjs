import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ALERT_TO, alertEmail, isTestAlert, makeAlerter, orderLabel, storeOf } from '../lib/scanJobs/alertCore.ts'

const job = (over = {}) => ({
  id: 'j1', scan_id: 'bg_abc', url: 'https://www.shop.com/products/x', email: 'owner@shop.com',
  created_at: '2026-12-14T10:00:00.000Z', updated_at: '2026-12-14T10:01:30.000Z', step: null, answers: null, ...over,
})

// fake deps: markAlerted keeps a set like the alerted_at column does
function deps() {
  const alerted = new Set()
  const sent = []
  return {
    sent,
    deps: {
      markAlerted: async (id) => { if (alerted.has(id)) return false; alerted.add(id); return true },
      send: async (msg) => { sent.push(msg); return { sent: true } },
      log: () => {},
      now: () => Date.parse('2026-12-14T10:05:00.000Z'),
    },
  }
}

test('free scan alert: to info@, store and step in subject, error and details in body', () => {
  const m = alertEmail(job(), { step: 'capture', error: 'blocked (bot wall)' }, 0)
  assert.equal(ALERT_TO, 'info@cxo.studio')
  assert.equal(m.subject, 'Scan failed · shop.com · capture')
  assert.match(m.text, /Step: capture/)
  assert.match(m.text, /Error: blocked \(bot wall\)/)
  assert.match(m.text, /Customer: owner@shop\.com/)
  assert.match(m.text, /Time taken: 1m 30s/)
  assert.match(m.text, /\/scan\/results\?id=j1/)
})

test('report alert: PAID label, report link, details listed', () => {
  const m = alertEmail(job({ scan_id: 'report_cs_live_123' }), { step: 'finalize', error: 'every page failed', details: ['product: timed out'] }, 0)
  assert.equal(m.subject, 'Report failed · shop.com · finalize · PAID')
  assert.match(m.text, /\/scan\/report\?id=j1/)
  assert.match(m.text, /- product: timed out/)
})

test('step falls back to the job step, then "unknown step"', () => {
  assert.match(alertEmail(job({ step: 'judge' }), { error: 'x' }, 0).subject, /· judge$/)
  assert.match(alertEmail(job(), { error: 'x' }, 0).subject, /· unknown step$/)
})

test('test jobs get [TEST] in the subject', () => {
  assert.equal(isTestAlert(job({ email: 'info+s01@cxo.studio' })), true)
  assert.equal(isTestAlert(job({ email: 'andrew+test@gmail.com' })), true)
  assert.equal(isTestAlert(job({ answers: { quiet: true } })), true)
  assert.equal(isTestAlert(job()), false)
  assert.match(alertEmail(job({ answers: { quiet: true }, scan_id: 'report_t1' }), { step: 'capture', error: 'x' }, 0).subject, /^\[TEST\] Report failed · shop\.com · capture · test report$/)
})

test('HTML is escaped', () => {
  const m = alertEmail(job(), { step: 'judge', error: '<script>alert(1)</script>' }, 0)
  assert.ok(!m.html.includes('<script>'))
  assert.match(m.html, /&lt;script&gt;/)
})

test('helpers', () => {
  assert.equal(orderLabel('report_cs_test_1'), 'sandbox')
  assert.equal(storeOf('shop.com/x'), 'shop.com')
  assert.equal(storeOf(''), 'unknown store')
})

test('one alert per job: a second call sends nothing', async () => {
  const { deps: d, sent } = deps()
  const alertFailure = makeAlerter(d)
  assert.equal(await alertFailure(job(), { step: 'capture', error: 'x' }), true)
  assert.equal(await alertFailure(job(), { step: 'capture', error: 'x' }), false)
  assert.equal(await alertFailure(job({ id: 'j2' }), { step: 'judge', error: 'y' }), true)
  assert.equal(sent.length, 2)
  assert.equal(sent[0].to, 'info@cxo.studio')
  assert.equal(sent[0].replyTo, 'owner@shop.com')
})

test('never throws when the database or email fails', async () => {
  const { deps: d } = deps()
  const boom = makeAlerter({ ...d, markAlerted: async () => { throw new Error('db down') } })
  assert.equal(await boom(job(), { error: 'x' }), false)
  const noMail = makeAlerter({ ...d, send: async () => ({ sent: false, error: 'not configured' }) })
  assert.equal(await noMail(job(), { error: 'x' }), false)
})
