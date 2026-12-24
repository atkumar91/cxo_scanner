import { test } from 'node:test'
import assert from 'node:assert/strict'
import { keyAction, canSaveUnsure, unsureItems, focusTiles, labelPath, validLabeller, calibration, calibrated, queueOrder, capTiming, labelSpeed } from '../lib/lab/labelling.ts'

test('keys: P F N U (S kept), arrows, A and D only with the AI answer shown, nothing while typing', () => {
  const s = { typing: false, aiShown: false }
  assert.equal(keyAction('p', s), 'pass')
  assert.equal(keyAction('P', s), 'pass')
  assert.equal(keyAction('f', s), 'fail')
  assert.equal(keyAction('n', s), 'na')
  assert.equal(keyAction('u', s), 'unsure')
  assert.equal(keyAction('s', s), 'unsure')
  assert.equal(keyAction('ArrowLeft', s), 'prev')
  assert.equal(keyAction('ArrowRight', s), 'next')
  assert.equal(keyAction('a', s), null)
  assert.equal(keyAction('a', { ...s, aiShown: true }), 'accept')
  assert.equal(keyAction('d', { ...s, aiShown: true }), 'disagree')
  assert.equal(keyAction('u', { typing: true, aiShown: true }), null)
  assert.equal(keyAction('x', s), null)
})

test('unsure needs a reason', () => {
  assert.equal(canSaveUnsure(''), false)
  assert.equal(canSaveUnsure('   '), false)
  assert.equal(canSaveUnsure(undefined), false)
  assert.equal(canSaveUnsure('rule unclear'), true)
})

test('the unsure list: skip labels only, with the note, newest scan first', () => {
  const scans = [
    { id: 'old', url: 'https://a.com', createdAt: '2026-12-01', checkpoints: [{ id: 'c1', title: 'One' }], labels: { c1: 'skip' }, notes: {} },
    { id: 'new', url: 'https://b.com', createdAt: '2026-12-10', checkpoints: [{ id: 'c1', title: 'One' }, { id: 'c2', title: 'Two' }], labels: { c1: 'pass', c2: 'skip' }, notes: { c2: 'tab hidden' } },
  ]
  assert.deepEqual(unsureItems(scans), [
    { scan: 'new', url: 'https://b.com', checkpoint: 'c2', title: 'Two', note: 'tab hidden', createdAt: '2026-12-10' },
    { scan: 'old', url: 'https://a.com', checkpoint: 'c1', title: 'One', note: '', createdAt: '2026-12-01' },
  ])
})

const T = ['desktop screenshot 1/4', 'desktop screenshot 2/4', 'desktop screenshot 3/4', 'desktop page bottom / footer']
test('focus: the screenshots a checkpoint is about first, never hide everything', () => {
  assert.deepEqual(focusTiles(T, ['First screen']), { focus: [0], rest: [1, 2, 3] })
  assert.deepEqual(focusTiles(T, ['Footer']), { focus: [3], rest: [0, 1, 2] })
  assert.deepEqual(focusTiles(['m 1', 'm 2', 'm 3'], ['Footer']), { focus: [2], rest: [0, 1] })
  assert.deepEqual(focusTiles(T, ['Header', 'Footer']), { focus: [0, 3], rest: [1, 2] })
  for (const seen of [[], undefined, ['Page sections']]) assert.deepEqual(focusTiles(T, seen), { focus: [0, 1, 2, 3], rest: [] })
  assert.deepEqual(focusTiles(T, [], 'Header'), { focus: [0], rest: [1, 2, 3] })
  // real Airtable values: the menu button sits in the header (the opened menu has its own tab); Anywhere = whole page
  assert.deepEqual(focusTiles(T, ['Header', 'Menu']), { focus: [0], rest: [1, 2, 3] })
  assert.deepEqual(focusTiles(T, ['Anywhere']), { focus: [0, 1, 2, 3], rest: [] })
  assert.deepEqual(focusTiles([], ['Footer']), { focus: [], rest: [] })
})

test('calibration labels live apart from Louis\'s', () => {
  assert.equal(labelPath('s1'), 'labels/s1')
  assert.equal(labelPath('s1', 'ashish'), 'calib/ashish/s1')
  assert.equal(validLabeller('Ashish'), 'ashish')
  for (const bad of ['a b', '../x', '', null, undefined, 'x'.repeat(21)]) assert.equal(validLabeller(bad), null)
})

test('calibration agreement skips unsure and one-sided labels', () => {
  assert.deepEqual(calibration({ a: 'pass', b: 'fail', c: 'na', d: 'skip', e: 'pass' }, { a: 'pass', b: 'pass', c: 'na', d: 'pass' }), { agree: 2, compared: 3, disagreements: ['b'] })
})

test('calibrated: 90% over at least 3 scans', () => {
  const s = (agree, compared) => ({ agree, compared })
  assert.deepEqual(calibrated([s(9, 10), s(9, 10), s(9, 10)]), { rate: 0.9, scans: 3, ok: true })
  assert.equal(calibrated([s(10, 10), s(10, 10)]).ok, false)
  assert.equal(calibrated([s(9, 10), s(9, 10), s(8, 10)]).ok, false)
  assert.deepEqual(calibrated([]), { rate: null, scans: 0, ok: false })
})

test('queue: checkpoints still needing labels first, Measured first among them', () => {
  const min = (m) => (m === 'Measured' ? 3 : 5)
  const rows = [
    { title: 'B', labelled: 1, method: 'AI on screenshots' },
    { title: 'Z', labelled: 0, method: 'Measured' },
    { title: 'A', labelled: 9, method: 'Measured' },
    { title: 'C', labelled: 2, method: 'AI on screenshots' },
  ]
  assert.deepEqual(queueOrder(rows, min).map((r) => r.title), ['Z', 'B', 'C', 'A'])
})

test('timing is capped at 5 minutes and ignores nonsense', () => {
  assert.equal(capTiming(-1), null)
  assert.equal(capTiming(0), null)
  assert.equal(capTiming(4000), 4000)
  assert.equal(capTiming(400000), 300000)
})

test('label speed: median seconds this week vs the 30 days before', () => {
  const now = new Date(Date.UTC(2026, 11, 14))
  const ago = (d, ms) => ({ ms, at: new Date(now.getTime() - d * 86400000).toISOString() })
  const r = labelSpeed([ago(1, 10000), ago(2, 20000), ago(3, 30000), ago(9, 40000), ago(10, 60000), ago(50, 1)], now)
  assert.deepEqual(r, { week: { median: 20, count: 3 }, before: { median: 50, count: 2 } })
  assert.deepEqual(labelSpeed([], now), { week: { median: null, count: 0 }, before: { median: null, count: 0 } })
})

import { shouldTime } from '../lib/lab/labelling.ts'

test('only a checkpoint\'s first label is timed, and never in calibration', () => {
  assert.equal(shouldTime(undefined, false), true)
  assert.equal(shouldTime('pass', false), false)
  assert.equal(shouldTime(undefined, true), false)
})

// zoom (ticket 5, step 3.2)
import { zoomPlaces, zoomBox, focusByAreas } from '../lib/lab/labelling.ts'

test('zoom only when every place of the checkpoint can be zoomed', () => {
  assert.deepEqual(zoomPlaces(['Buy box']), ['Buy box'])
  assert.deepEqual(zoomPlaces(['Header', 'Footer']), ['Header', 'Footer'])
  assert.deepEqual(zoomPlaces(['Buy box', 'Page sections']), [])
  assert.deepEqual(zoomPlaces([], 'Gallery'), ['Gallery'])
  assert.deepEqual(zoomPlaces(undefined, undefined), [])
})

test('the zoom covers the parts, a little wider', () => {
  // the buy box column on desktop: cropped both ways
  assert.deepEqual(zoomBox({ 'Buy box': { x: 0.5, y: 0.2, w: 0.45, h: 0.5 } }, ['Buy box']), { x: 0.48, y: 0.18, w: 0.49, h: 0.54 })
  // two parts: the box around both
  assert.deepEqual(zoomBox({ Header: { x: 0, y: 0, w: 1, h: 0.1 }, 'Buy box': { x: 0.5, y: 0.3, w: 0.4, h: 0.2 } }, ['Header', 'Buy box']), { x: 0, y: 0, w: 1, h: 0.52 })
  // older areas without x/w: full width (and a footer runs to the bottom of the picture)
  assert.deepEqual(zoomBox({ Footer: { y: 0.5, h: 0.3 } }, ['Footer']), { x: 0, y: 0.48, w: 1, h: 0.52 })
  // the part is not in this picture, or fills it: no zoom
  assert.equal(zoomBox({ Footer: { x: 0, y: 0.5, w: 1, h: 0.5 } }, ['Buy box']), null)
  assert.equal(zoomBox({ Gallery: { x: 0.02, y: 0.02, w: 0.96, h: 0.95 } }, ['Gallery']), null)
  assert.equal(zoomBox(undefined, ['Gallery']), null)
})

test('the screenshots shown are the ones that hold the part; unknown falls back', () => {
  const shots = [{ Header: { y: 0, h: 0.1 }, 'Buy box': { y: 0.2, h: 0.8 } }, { 'Buy box': { y: 0, h: 0.4 } }, undefined, { Footer: { y: 0.3, h: 0.7 } }]
  assert.deepEqual(focusByAreas(shots, ['Buy box']), { focus: [0, 1], rest: [2, 3] })
  assert.deepEqual(focusByAreas(shots, ['Footer']), { focus: [3], rest: [0, 1, 2] })
  // older scans recorded nothing: null, so the label page keeps choosing by name
  assert.equal(focusByAreas([undefined, undefined], ['Buy box']), null)
  assert.equal(focusByAreas(shots, []), null)
})

test('a footer zoom keeps the bottom bar, a header zoom keeps what sits above it', () => {
  // doreandrose.com, 24 Dec: the footer element stops above the payment logos and copyright (a separate bar)
  assert.deepEqual(zoomBox({ Footer: { x: 0, y: 0.193, w: 1, h: 0.566 } }, ['Footer']), { x: 0, y: 0.173, w: 1, h: 0.827 })
  // an announcement bar above the measured header stays in
  assert.deepEqual(zoomBox({ Header: { x: 0, y: 0.06, w: 1, h: 0.1 } }, ['Header']), { x: 0, y: 0, w: 1, h: 0.18 })
  // other parts keep their own band
  assert.deepEqual(zoomBox({ Gallery: { x: 0.05, y: 0.2, w: 0.5, h: 0.4 } }, ['Gallery']), { x: 0.03, y: 0.18, w: 0.54, h: 0.44 })
})
