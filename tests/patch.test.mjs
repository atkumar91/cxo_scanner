import { test } from 'node:test'
import assert from 'node:assert/strict'
import { patchVersions } from '../lib/lab/patch.ts'

// An in-memory versioned folder, like lib/lab/store.ts's: every write is a new version, names sort in time order.
function memoryStore(initial = null) {
  const versions = new Map()
  let n = 0
  const name = () => `${String(++n).padStart(6, '0')}.json`
  if (initial) versions.set(name(), initial)
  const store = {
    versions,
    // `pause` lets a test hold one writer between its read and its write
    pause: null,
    list: async () => [...versions.keys()],
    read: async (v) => (v ? structuredClone(versions.get(v)) : null),
    write: async (data) => {
      if (store.pause) await store.pause()
      const v = name()
      versions.set(v, structuredClone(data))
      return v
    },
    newest: () => versions.get([...versions.keys()].sort().pop()),
  }
  return store
}

test('a patch changes only its own keys', async () => {
  const s = memoryStore({ a: 'pass', b: 'fail' })
  await patchVersions(s, { b: 'pass' })
  assert.deepEqual(s.newest(), { a: 'pass', b: 'pass' })
})

test('null removes a key', async () => {
  const s = memoryStore({ a: 'pass', b: 'fail' })
  await patchVersions(s, { a: null })
  assert.deepEqual(s.newest(), { b: 'fail' })
})

test('no versions yet: starts from nothing', async () => {
  const s = memoryStore()
  await patchVersions(s, { a: 'na' })
  assert.deepEqual(s.newest(), { a: 'na' })
})

test('two saves at the same moment: both labels survive', async () => {
  const s = memoryStore({ x: 'pass' })
  // the flag decision reads, then waits while the label page saves, then writes
  let release
  const held = new Promise((r) => (release = r))
  let first = true
  s.pause = async () => {
    if (first) {
      first = false
      await held
    }
  }
  const flag = patchVersions(s, { a: 'fail' })
  await new Promise((r) => setTimeout(r, 0))
  s.pause = null
  await patchVersions(s, { b: 'pass' }) // the label page, saved in the meantime
  s.pause = async () => {}
  release()
  await flag
  assert.deepEqual(s.newest(), { x: 'pass', a: 'fail', b: 'pass' })
})

test('the old whole-map save would have lost one: the patch does not', async () => {
  const s = memoryStore({ x: 'pass' })
  const stale = structuredClone(s.newest()) // the label page loaded before the flag was decided
  await patchVersions(s, { a: 'fail' }) // flag decided
  stale.b = 'pass' // the page labels b and, before ticket 5, sent its whole copy
  await patchVersions(s, { b: stale.b }) // now it sends only b
  assert.deepEqual(s.newest(), { x: 'pass', a: 'fail', b: 'pass' })
})
