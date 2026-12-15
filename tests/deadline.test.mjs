import { test } from 'node:test'
import assert from 'node:assert/strict'
import { settleBy, retryOnce } from '../lib/scanV2/deadline.ts'

const later = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms))

test('settleBy gives the work its own answer when it finishes in time', async () => {
  assert.equal(await settleBy(later(5, 'done'), 200, () => 'partial'), 'done')
})

test('settleBy gives what is finished so far at the deadline', async () => {
  const holder = { desktop: null }
  const work = (async () => { holder.desktop = 'desktop shots'; await later(300); return 'all' })()
  assert.equal(await settleBy(work, 30, () => holder.desktop ?? 'nothing'), 'desktop shots')
})

test('settleBy turns a failure into the partial result', async () => {
  assert.equal(await settleBy(Promise.reject(new Error('x')), 200, () => 'partial'), 'partial')
})

test('retryOnce tries again only on a bad first answer', async () => {
  let n = 0
  assert.equal(await retryOnce(async () => ++n, (v) => v === 1), 2)
  let m = 0
  assert.equal(await retryOnce(async () => ++m, () => false), 1)
  assert.equal(m, 1)
})
