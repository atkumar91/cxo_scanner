import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_EXAMPLES, emptySet, addExample, removeExample, examplesFor, exampleText, withExamples, agreement, shouldActivate, estimateCalls, EXAMPLES_HEADER } from '../lib/scanV2/examples.ts'

const NOW = '2026-12-14T10:00:00.000Z'
const ex = (id, over = {}) => ({ id, answer: 'fail', why: 'stars only, no review text', image: `teach/rec1/img/${id}.jpg`, labId: `scan-${id}`, store: 's.com', at: NOW, ...over })
const fill = (n, set = emptySet('rec1', NOW)) => { for (let i = 0; i < n; i++) set = addExample(set, ex(`e${i}`), NOW); return set }

test('a set holds at most 3 examples', () => {
  assert.equal(MAX_EXAMPLES, 3)
  const three = fill(3)
  assert.equal(three.examples.length, 3)
  assert.ok('error' in addExample(three, ex('e9'), NOW))
})

test('an example needs a reason and a pass, fail or not-relevant answer', () => {
  const s = emptySet('rec1', NOW)
  assert.ok('error' in addExample(s, ex('a', { why: '   ' }), NOW))
  assert.ok('error' in addExample(s, ex('a', { answer: 'unknown' }), NOW))
  assert.equal(addExample(s, ex('a', { why: `  ${'x'.repeat(250)}  ` }), NOW).examples[0].why.length, 200)
})

test('changing a set turns it off and drops its measurement', () => {
  const measured = { ...fill(2), active: true, measured: { before: { agree: 6, labelled: 10 }, after: { agree: 8, labelled: 10 }, scans: 10, costUsd: 0.05, model: 'm', at: NOW } }
  const added = addExample(measured, ex('new'), NOW)
  assert.equal(added.active, false)
  assert.equal(added.measured, undefined)
  const removed = removeExample(measured, 'e0', NOW)
  assert.deepEqual(removed.examples.map((e) => e.id), ['e1'])
  assert.equal(removed.active, false)
  assert.equal(removed.measured, undefined)
})

test('a judge call gets active sets only, at most 3, for its own checkpoints', () => {
  const a = { ...fill(3), active: true }
  const b = { ...emptySet('rec2', NOW), examples: [ex('b1')], active: false }
  const old = { ...emptySet('rec3', NOW), examples: [ex('c1'), ex('c2'), ex('c3'), ex('c4')], active: true }
  assert.deepEqual(Object.keys(examplesFor([{ id: 'rec1' }, { id: 'rec2' }], [a, b])), ['rec1'])
  assert.deepEqual(Object.keys(examplesFor([{ id: 'rec1' }, { id: 'rec2' }], [a, b], { includeInactive: true })).sort(), ['rec1', 'rec2'])
  assert.deepEqual(Object.keys(examplesFor([{ id: 'rec2' }], [a])), [])
  assert.equal(examplesFor([{ id: 'rec3' }], [old]).rec3.length, 3)
  assert.deepEqual(examplesFor([{ id: 'rec1' }], [a], { exceptLabId: 'scan-e1' }).rec1.map((e) => e.id), ['e0', 'e2'])
})

test('the words the AI reads for an example', () => {
  assert.equal(exampleText({ id: 'rec1', title: 'Reviews' }, { answer: 'fail', why: 'stars only' }), '[example for rec1 "Reviews": correct answer FAIL, because stars only]')
  assert.equal(exampleText({ id: 'rec1' }, { answer: 'na', why: 'no reviews app' }), '[example for rec1: correct answer NOT RELEVANT, because no reviews app]')
  assert.match(EXAMPLES_HEADER, /^WORKED EXAMPLES FROM OTHER STORES/)
})

test('with no examples the request content is left exactly as it was', () => {
  const c = [{ type: 'text', text: 'x' }]
  assert.equal(withExamples(c, []), c)
  assert.deepEqual(withExamples(c, [{ h: 1 }, { i: 2 }]), [{ type: 'text', text: 'x' }, { h: 1 }, { i: 2 }])
})

test('agreement skips skip labels, couldn\'t check answers and unlabelled scans', () => {
  assert.deepEqual(agreement([{ label: 'pass', answer: 'pass' }, { label: 'fail', answer: 'pass' }, { label: 'skip', answer: 'pass' }, { label: 'pass', answer: 'unknown' }, { answer: 'pass' }]), { agree: 1, labelled: 2 })
})

test('examples turn on only under 90% and only when the score goes up', () => {
  const r = (agree, labelled) => ({ agree, labelled })
  assert.equal(shouldActivate({ before: r(6, 10), after: r(8, 10) }), true)
  assert.equal(shouldActivate({ before: r(9, 10), after: r(10, 10) }), false)
  assert.equal(shouldActivate({ before: r(6, 10), after: r(6, 10) }), false)
  assert.equal(shouldActivate({ before: r(0, 0), after: r(0, 0) }), false)
  assert.equal(shouldActivate(undefined), false)
})

test('a measurement makes two calls per scan', () => {
  assert.equal(estimateCalls(12), 24)
})

import { exampleBlocks } from '../lib/scanV2/examples.ts'

test('example blocks: header, then each example\'s words and picture, for the group\'s checkpoints only', () => {
  const group = [{ id: 'rec1', title: 'Reviews' }, { id: 'rec2' }]
  const examples = { rec1: [{ answer: 'fail', why: 'stars only', dataUrl: 'data:image/jpeg;base64,AA' }], rec9: [{ answer: 'pass', why: 'x', dataUrl: 'data:,' }] }
  assert.deepEqual(exampleBlocks(group, examples).slice(0, 3), [
    { type: 'text', text: EXAMPLES_HEADER },
    { type: 'text', text: '[example for rec1 "Reviews": correct answer FAIL, because stars only]' },
    { type: 'image_url', imageUrl: { url: 'data:image/jpeg;base64,AA' } },
  ])
  assert.equal(exampleBlocks(group, examples).length, 4)
  assert.deepEqual(exampleBlocks(group, {}), [])
  assert.deepEqual(exampleBlocks(group, undefined), [])
})

import { canMeasure, raceTimeout } from '../lib/scanV2/examples.ts'

test('a scan never sees an example from the same store', () => {
  const a = { ...fill(3), active: true }
  a.examples[1] = { ...a.examples[1], store: 'other.com' }
  assert.deepEqual(examplesFor([{ id: 'rec1' }], [a], { exceptStore: 's.com' }).rec1.map((e) => e.id), ['e1'])
})

test('examples end with the reply instruction, so the last picture is not taken for the page', () => {
  const blocks = exampleBlocks([{ id: 'rec1' }], { rec1: [{ answer: 'fail', why: 'w', dataUrl: 'd' }] })
  assert.deepEqual(blocks.at(-1), { type: 'text', text: 'End of examples. Judge THIS page only. Reply with the JSON object only.' })
})

test('checkpoints production settles another way cannot be measured', () => {
  assert.equal(canMeasure('rec1', { doubleCheck: ['rec9'], measured: ['rec8'] }), true)
  assert.equal(canMeasure('rec9', { doubleCheck: ['rec9'], measured: [] }), false)
  assert.equal(canMeasure('rec8', { doubleCheck: [], measured: ['rec8'] }), false)
})

test('raceTimeout gives the fallback when the work is too slow, or fails', async () => {
  assert.equal(await raceTimeout(new Promise((r) => setTimeout(() => r('late'), 200)), 20, 'fallback'), 'fallback')
  assert.equal(await raceTimeout(Promise.resolve('fast'), 200, 'fallback'), 'fast')
  assert.equal(await raceTimeout(Promise.reject(new Error('x')), 200, 'fallback'), 'fallback')
})
