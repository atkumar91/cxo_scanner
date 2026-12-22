import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MEASURED } from '../lib/scanV2/measured.ts'

// ticket 3 #9 and #11: a measurement that saw nothing says "couldn't check", never "fail"
const zoom = (z) => MEASURED.reckvvOz1p1ZbqVVZ({}, { zoom: z })
const tab = (t) => MEASURED.rec4FB41t10SPslqM({}, { probes: t === undefined ? {} : { tabTitle: t } })

test('zoom: hover or lightbox is a pass', () => {
  assert.equal(zoom({ zoom: 'hover', detail: 'the image zooms in under the mouse' }).answer, 'pass')
  assert.equal(zoom({ zoom: 'lightbox', detail: 'clicking the image opens a larger view' }).answer, 'pass')
})

test('zoom: a blurry zoomed image is still a fail (something was measured)', () => {
  assert.equal(zoom({ zoom: 'lightbox', shownPx: 1200, filePx: 600, detail: 'x' }).answer, 'fail')
})

test('zoom: nothing detected is "couldn\'t check", not a fail', () => {
  const v = zoom({ zoom: 'none', detail: 'hover and click showed no larger view' })
  assert.equal(v.answer, 'unknown')
  assert.match(v.evidence, /could not confirm/)
})

test('zoom: unclear, too long or not run is "couldn\'t check"', () => {
  assert.equal(zoom({ zoom: 'unclear', detail: 'no main product image found in the first screen' }).answer, 'unknown')
  assert.match(zoom({ zoom: 'unclear', detail: 'took too long' }).evidence, /took too long/)
  assert.equal(zoom(null).answer, 'unknown')
  assert.equal(zoom(undefined).answer, 'unknown')
})

test('tab title: a change is a pass', () => {
  const v = tab({ before: 'Shop', after: 'Come back!', changed: true })
  assert.equal(v.answer, 'pass')
  assert.match(v.evidence, /Come back!/)
})

test('tab title: no change is "couldn\'t check", not a fail', () => {
  const v = tab({ before: 'Shop', after: 'Shop', changed: false })
  assert.equal(v.answer, 'unknown')
  assert.match(v.evidence, /simulated/)
})

test('tab title: test did not run is "couldn\'t check"', () => {
  assert.equal(tab(undefined).answer, 'unknown')
  assert.equal(tab(null).answer, 'unknown')
})
