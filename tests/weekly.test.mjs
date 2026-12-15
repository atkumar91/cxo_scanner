import { test } from 'node:test'
import assert from 'node:assert/strict'
import { weeklyReport, liveAccuracy } from '../lib/lab/weekly.ts'

const row = (id, verdict, agree, labelled, extra = {}) => ({ id, title: `T ${id}`, status: 'Draft', labelled, agree, flips: 0, verdict, ...extra })
const base = (over = {}) => ({
  rows: [row('a', 'ready', 9, 10), row('b', 'ready', 19, 20), row('c', 'demote', 8, 10, { status: 'Live', flips: 2 }), row('d', 'demote', 6, 10, { status: 'Live' }), row('e', 'testing', 1, 2)],
  totals: { live: 180, draft: 70, off: 40 },
  flags: null,
  promoteLink: (r) => `https://cxo.studio/scan/lab/drafts?checkpoint=${r.id}`,
  now: new Date(Date.UTC(2026, 11, 14, 7)),
  ...over,
})

test('ready list: highest agreement first, each with its promote link', () => {
  const r = weeklyReport(base())
  assert.ok(r.text.indexOf('T b — 95% on 20 stores') < r.text.indexOf('T a — 90% on 10 stores'))
  assert.ok(r.html.includes('href="https://cxo.studio/scan/lab/drafts?checkpoint=a"'))
  assert.ok(r.text.includes('https://cxo.studio/scan/lab/drafts?checkpoint=b'))
  assert.equal(r.counts.ready, 2)
})

test('back to draft: lowest agreement first, unstable marked, no link', () => {
  const r = weeklyReport(base())
  assert.ok(r.text.indexOf('T d — 60% on 10 stores') < r.text.indexOf('T c — 80% on 10 stores · unstable'))
  assert.ok(!r.html.includes('checkpoint=c'))
  assert.equal(r.counts.demote, 2)
})

test('live accuracy is pooled over Live checkpoints with labels', () => {
  assert.deepEqual(liveAccuracy([row('x', 'live', 9, 10, { status: 'Live' }), row('y', 'live', 1, 2, { status: 'Live' }), row('z', 'ready', 5, 5)]), { rate: 10 / 12, checkpoints: 2 })
  assert.deepEqual(liveAccuracy([row('z', 'ready', 5, 5)]), { rate: null, checkpoints: 0 })
  assert.ok(weeklyReport(base()).text.includes('Live 180 · Draft 70 · Off 40'))
})

test('flags: a placeholder until the flags feature is merged, then the top 5', () => {
  assert.ok(weeklyReport(base()).text.includes('Flag counts start once the flags feature is merged.'))
  const flags = Array.from({ length: 7 }, (_, i) => ({ id: `f${i}`, title: `F${i}`, total: i + 1, undecided: 1 }))
  const r = weeklyReport(base({ flags }))
  assert.ok(r.text.includes('F6 — 7 flags (1 undecided)'))
  assert.ok(!r.text.includes('F1 —'))
  assert.ok(r.text.indexOf('F6') < r.text.indexOf('F5'))
  assert.equal(r.counts.flagged, 5)
})

test('subject says what to do, test emails are marked', () => {
  assert.equal(weeklyReport(base()).subject, 'Scanner accuracy · week of 14 Dec · 2 ready, 2 to demote')
  assert.match(weeklyReport(base({ test: true })).subject, /^\[TEST\] Scanner accuracy/)
})

test('an empty week is still reported', () => {
  const r = weeklyReport(base({ rows: [row('e', 'testing', 1, 2)] }))
  assert.equal(r.subject, 'Scanner accuracy · week of 14 Dec · nothing to promote or demote')
  assert.ok(r.text.includes('Nothing to promote or demote this week.'))
})

test('titles are escaped in the HTML', () => {
  const r = weeklyReport(base({ rows: [row('a', 'ready', 9, 10, { title: 'A <b>&</b>' })] }))
  assert.ok(r.html.includes('A &lt;b&gt;&amp;&lt;/b&gt;'))
  assert.ok(!r.html.includes('<b>&</b>'))
})

import { withLiveStatus } from '../lib/lab/weekly.ts'

test('rows take today\'s Airtable status, verdicts recomputed, Off or archived dropped', () => {
  const verdict = (r) => (r.status === 'Live' ? (r.agree / r.labelled < 0.9 ? 'demote' : 'live') : r.agree / r.labelled >= 0.9 ? 'ready' : 'testing')
  const rows = [row('a', 'ready', 9, 10, { status: 'Draft' }), row('b', 'live', 7, 10, { status: 'Draft' }), row('c', 'ready', 10, 10, { status: 'Draft' })]
  const out = withLiveStatus(rows, new Map([['a', 'Live'], ['b', 'Live']]), verdict)
  assert.deepEqual(out.map((r) => [r.id, r.status, r.verdict]), [['a', 'Live', 'live'], ['b', 'Live', 'demote']])
})

test('totals that could not be read show as ?', () => {
  assert.ok(weeklyReport(base({ totals: { live: null, draft: null, off: null } })).text.includes('Live ? · Draft ? · Off ?'))
})
