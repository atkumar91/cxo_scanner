import { test } from 'node:test'
import assert from 'node:assert/strict'
import { labIdFor, sourceOf, flagFromRow, mergeFlag, pageJobFor, labelForDecision, flagCounts, groupFlags } from '../lib/lab/flagRules.ts'

test('lab ids match what /api/scan saves', () => {
  assert.equal(labIdFor('test', 'abc'), 'abc')
  assert.equal(labIdFor('test', '', null, 5), 'scan-5')
  assert.equal(labIdFor('free', 'job/1.x'), 'free-job1x')
  assert.equal(labIdFor('report', 'report_ab__product'), 'paid-report_ab__product')
  assert.equal(labIdFor('report', '', 'uuid-1'), 'paid-uuid-1')
})

test('source of a job', () => {
  assert.equal(sourceOf({ scan_id: 'report_a__product' }, false), 'report')
  assert.equal(sourceOf({ scan_id: 'x' }, true), 'test')
  assert.equal(sourceOf({ scan_id: 'x' }, false), 'free')
})

const ctx = { labId: 'free-x', url: 'https://s.com/products/a', source: 'free', where: 'results', comment: '  hi  ', now: '2026-12-14T10:00:00.000Z' }

test('a flag takes the answer and reason from the stored result row', () => {
  const f = flagFromRow({ ruleId: 'rec1', ruleTitle: 'T', status: 'fail', passed: false, reason: 'No reviews' }, ctx)
  assert.deepEqual(f, { labId: 'free-x', checkpoint: 'rec1', title: 'T', url: 'https://s.com/products/a', source: 'free', answer: 'fail', reason: 'No reviews', comment: 'hi', where: 'results', at: ctx.now, updatedAt: ctx.now })
  assert.equal(flagFromRow({ ruleId: 'r', passed: true }, ctx).answer, 'pass')
  assert.equal(flagFromRow({ ruleId: 'r', passed: false }, ctx).answer, 'fail')
  assert.equal(flagFromRow({ ruleId: 'r', status: 'unknown', passed: false }, ctx).answer, 'unknown')
  assert.equal(flagFromRow({ ruleId: 'r', status: 'na', passed: true }, ctx).answer, 'na')
  assert.equal(flagFromRow({ ruleId: 'r', status: 'fail' }, { ...ctx, comment: 'x'.repeat(400) }).comment.length, 300)
})

test('flagging again keeps the first date and the decision, updates the comment', () => {
  const first = { ...flagFromRow({ ruleId: 'r', status: 'fail' }, ctx), decision: { verdict: 'right', label: 'fail', at: 'd' } }
  const again = flagFromRow({ ruleId: 'r', status: 'fail' }, { ...ctx, comment: 'new', now: '2026-12-15T00:00:00.000Z' })
  const m = mergeFlag(first, again)
  assert.equal(m.at, ctx.now)
  assert.equal(m.updatedAt, '2026-12-15T00:00:00.000Z')
  assert.equal(m.comment, 'new')
  assert.deepEqual(m.decision, first.decision)
  assert.deepEqual(mergeFlag(null, again), again)
})

test('a report flag finds the page job that holds the checkpoint', () => {
  const pages = [{ id: 'home', results: [{ ruleId: 'x' }] }, { id: 'prod', results: [{ ruleId: 'rec1' }] }]
  assert.equal(pageJobFor('rec1', pages), 'prod')
  assert.equal(pageJobFor('nope', pages), null)
})

test('the label each decision saves', () => {
  const ok = (a, v, p) => labelForDecision(a, v, p).label
  const bad = (a, v, p) => 'error' in labelForDecision(a, v, p)
  assert.equal(ok('fail', 'right'), 'fail')
  assert.equal(ok('pass', 'right'), 'pass')
  assert.equal(ok('na', 'right'), 'na')
  assert.equal(ok('fail', 'wrong'), 'pass')
  assert.equal(ok('fail', 'wrong', 'na'), 'na')
  assert.equal(ok('pass', 'wrong'), 'fail')
  assert.equal(ok('pass', 'wrong', 'na'), 'na')
  assert.ok(bad('na', 'wrong'))
  assert.equal(ok('na', 'wrong', 'pass'), 'pass')
  assert.equal(labelForDecision('unknown', 'right').label, null)
  assert.ok(bad('unknown', 'wrong'))
  assert.equal(ok('unknown', 'wrong', 'na'), 'na')
  assert.ok(bad('pass', 'wrong', 'pass'))
  assert.ok(bad('fail', 'wrong', 'fail'))
})

const at = (daysAgo) => new Date(Date.UTC(2026, 11, 14) - daysAgo * 86400000).toISOString()
const f = (checkpoint, daysAgo, decided = false, title = checkpoint) => ({ ...flagFromRow({ ruleId: checkpoint, ruleTitle: title, status: 'fail' }, { ...ctx, now: at(daysAgo) }), ...(decided ? { decision: { verdict: 'right', label: 'fail', at: 'x' } } : {}) })

test('flags in the last 30 days, undecided counted apart', () => {
  const now = new Date(Date.UTC(2026, 11, 14))
  assert.deepEqual(flagCounts([f('a', 29), f('a', 31), f('a', 1, true), f('b', 2)], now), { a: { total: 2, undecided: 1 }, b: { total: 1, undecided: 1 } })
})

test('groups by checkpoint, newest first, undecided filter', () => {
  const flags = [f('a', 5), f('b', 1), f('a', 2, true)]
  const all = groupFlags(flags, false)
  assert.deepEqual(all.map((g) => g.checkpoint), ['b', 'a'])
  assert.deepEqual(all[1].flags.map((x) => x.updatedAt), [at(2), at(5)])
  const open = groupFlags([f('a', 2, true), f('b', 1)], true)
  assert.deepEqual(open.map((g) => g.checkpoint), ['b'])
})
