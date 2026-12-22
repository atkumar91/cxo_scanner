import { test } from 'node:test'
import assert from 'node:assert/strict'
import { plainReason, uncheckedAreas } from '../lib/fullReport/unchecked.ts'

const ALL = ['homepage', 'category', 'product', 'cart', 'checkout', 'site']
const done = (key) => ({ key, status: 'done', error: null })

test('plain reasons, never the raw error', () => {
  assert.match(plainReason('capture: blocked (bot wall)'), /blocked our scan/)
  assert.match(plainReason('timed out (no answer for 8 minutes)'), /too long/)
  assert.match(plainReason('page not found (404)'), /could not be found/)
  assert.match(plainReason('redirected to /password'), /blocked our scan/) // password wins over redirect
  assert.match(plainReason('redirected'), /redirected/)
  assert.match(plainReason('fetch failed'), /could not reach/)
  assert.equal(plainReason('TypeError: x is undefined'), 'Our scan could not load this page.')
  assert.equal(plainReason(null), 'Our scan could not load this page.')
})

test('every page done: nothing unchecked', () => {
  const m = uncheckedAreas(ALL, new Set(ALL), ['homepage', 'category', 'product'].map(done))
  assert.equal(m.size, 0)
})

test('a failed homepage: only the homepage is unchecked, with its reason', () => {
  const m = uncheckedAreas(ALL, new Set(['category', 'product', 'cart', 'checkout', 'site']), [{ key: 'homepage', status: 'failed', error: 'timed out' }, done('category'), done('product')])
  assert.deepEqual([...m.keys()], ['homepage'])
  assert.match(m.get('homepage'), /too long/)
})

test('a failed product page: product, cart, checkout and store-wide are unchecked', () => {
  const m = uncheckedAreas(ALL, new Set(['homepage', 'category']), [done('homepage'), done('category'), { key: 'product', status: 'failed', error: 'blocked' }])
  assert.deepEqual([...m.keys()], ['product', 'cart', 'checkout', 'site'])
})

test('a page never found: says so', () => {
  const m = uncheckedAreas(ALL, new Set(['homepage', 'product', 'cart', 'checkout', 'site']), [done('homepage'), done('product')])
  assert.deepEqual([...m.keys()], ['category'])
  assert.equal(m.get('category'), 'We could not find a collection page on your store to scan.')
})

test('a done page whose part has no checkpoints stays hidden', () => {
  const m = uncheckedAreas(ALL, new Set(['homepage', 'category', 'product', 'site']), ['homepage', 'category', 'product'].map(done))
  assert.equal(m.size, 0)
})
