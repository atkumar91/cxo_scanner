// node --test tests/leadFromJob.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leadScanFromJob } from '../lib/leads/fromJob.ts'

const job = (over = {}) => ({
  scan_id: 'bg_1',
  email: 'jane@shop.com',
  status: 'done',
  url: 'https://shop.com',
  snapshot: {
    scanUrl: 'https://shop.com/products/a',
    results: [
      { ruleId: 'r1', status: 'pass', checkpoint: { priority: 'High' } },
      { ruleId: 'r2', status: 'fail' },
    ],
  },
  ...over,
})

test('done job with email → row for the scanned product page', () => {
  const r = leadScanFromJob(job())
  assert.equal(r.scanId, 'bg_1')
  assert.equal(r.email, 'jane@shop.com')
  assert.equal(r.url, 'https://shop.com/products/a')
  assert.equal(r.results.length, 2)
  assert.deepEqual(r.checkpoints.get('r1'), { priority: 'High' })
  assert.equal(r.checkpoints.has('r2'), false)
})

test('no email, bad email, not done, no results, no snapshot → null', () => {
  assert.equal(leadScanFromJob(job({ email: '' })), null)
  assert.equal(leadScanFromJob(job({ email: null })), null)
  assert.equal(leadScanFromJob(job({ email: 'not-an-email' })), null)
  assert.equal(leadScanFromJob(job({ status: 'judging' })), null)
  assert.equal(leadScanFromJob(job({ snapshot: { results: [] } })), null)
  assert.equal(leadScanFromJob(job({ snapshot: null })), null)
})

test('no scanUrl on the snapshot → the job url', () => {
  assert.equal(leadScanFromJob(job({ snapshot: { results: [{ ruleId: 'r1', status: 'pass' }] } })).url, 'https://shop.com')
})

test('rows without a ruleId are left out', () => {
  const r = leadScanFromJob(job({ snapshot: { results: [{ status: 'pass' }, null, { ruleId: 'r1', status: 'fail' }] } }))
  assert.equal(r.results.length, 1)
  assert.equal(r.results[0].ruleId, 'r1')
})
