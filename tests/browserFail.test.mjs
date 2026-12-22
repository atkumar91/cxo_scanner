import { test } from 'node:test'
import assert from 'node:assert/strict'
import { browserFail } from '../lib/scanJobs/browserFail.ts'

const job = (over = {}) => ({ status: 'running', answers: {}, ...over })

test('a running browser scan that errored fails at once, with its reason and step', () => {
  assert.deepEqual(browserFail(job(), { reason: "We couldn't read this page", step: 'capture' }), {
    error: "scan failed in the browser: We couldn't read this page",
    step: 'capture',
  })
})

test('only a job the browser still owns (running) can be failed this way', () => {
  for (const status of ['server', 'capturing', 'captured', 'judging', 'done', 'failed']) {
    assert.equal(browserFail(job({ status }), { reason: 'x', step: 'capture' }), null, status)
  }
})

test('missing or odd input still gives a clear reason and a known step', () => {
  assert.deepEqual(browserFail(job(), {}), { error: 'scan failed in the browser: unknown error', step: 'capture' })
  assert.deepEqual(browserFail(job(), { reason: 42, step: 'nonsense' }), { error: 'scan failed in the browser: unknown error', step: 'capture' })
  assert.equal(browserFail(job(), { reason: 'x', step: 'resolve' }).step, 'resolve')
})

test('the reason is trimmed and capped', () => {
  const r = browserFail(job(), { reason: '  ' + 'a'.repeat(1000) + '  ' })
  assert.ok(r.error.length <= 400)
  assert.ok(!r.error.endsWith(' '))
})
