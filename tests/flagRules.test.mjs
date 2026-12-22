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
  assert.equal(flagFromRow({ ruleId: 'r', status: 'fail' }, { ...ctx, comment: 'x'.repeat(2500) }).comment.length, 2000)
  assert.equal(flagFromRow({ ruleId: 'r', status: 'fail' }, { ...ctx, comment: 'x'.repeat(1500) }).comment.length, 1500)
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

import { recordFlagWith } from '../lib/lab/flagRules.ts'

function fakes(jobs, existing = null) {
  const saved = []
  return {
    saved,
    deps: {
      getJob: async (id) => jobs.find((j) => j.id === id) || null,
      listJobsByPrefix: async (p) => jobs.filter((j) => j.scan_id.startsWith(p)),
      getFlag: async () => existing,
      saveFlag: async (f) => { saved.push(f) },
      isTestEmail: (e) => /@cxo\.studio$/.test(e || ''),
      // what /api/scan saved for the job (the server's copy): by default the job's own results
      getLabScan: async (id) => {
        const j = jobs.find((x) => x.snapshot && labIdFor(sourceOf(x, /@cxo\.studio$/.test(x.email || '')), x.scan_id) === id)
        return j ? { id, url: j.url, checkpoints: j.snapshot.results.map((r) => ({ id: r.ruleId, title: r.ruleTitle })), answers: j.snapshot.results.map((r) => ({ id: r.ruleId, answer: r.status, reason: r.reason })) } : null
      },
      now: () => '2026-12-14T10:00:00.000Z',
    },
  }
}
const row = { ruleId: 'recAAAAAAAAAAAAAA', ruleTitle: 'Reviews', status: 'fail', passed: false, reason: 'No reviews' }
const freeJob = { id: 'j1', scan_id: 'scan-1', email: 'a@b.com', url: 'https://s.com/products/a', status: 'done', snapshot: { results: [row] } }

test('recordFlag saves a flag on the free scan\'s lab scan', async () => {
  const { deps, saved } = fakes([freeJob])
  assert.deepEqual(await recordFlagWith(deps, { jobId: 'j1', checkpoint: row.ruleId, comment: 'we have reviews', where: 'results', answer: 'pass' }), { ok: true })
  assert.equal(saved.length, 1)
  assert.equal(saved[0].labId, 'free-scan-1')
  assert.equal(saved[0].answer, 'fail')
  assert.equal(saved[0].comment, 'we have reviews')
})

test('recordFlag refuses unfinished jobs and unknown checkpoints, writing nothing', async () => {
  for (const job of [{ ...freeJob, status: 'running' }, { ...freeJob, status: 'failed' }, { ...freeJob, snapshot: null }]) {
    const { deps, saved } = fakes([job])
    assert.equal((await recordFlagWith(deps, { jobId: 'j1', checkpoint: row.ruleId, where: 'results' })).status, 404)
    assert.equal(saved.length, 0)
  }
  const { deps, saved } = fakes([freeJob])
  assert.equal((await recordFlagWith(deps, { jobId: 'nope', checkpoint: row.ruleId, where: 'results' })).status, 404)
  assert.equal((await recordFlagWith(deps, { jobId: 'j1', checkpoint: 'recBBBBBBBBBBBBBB', where: 'results' })).status, 404)
  assert.equal(saved.length, 0)
})

test('a report flag lands on the page job that holds the checkpoint', async () => {
  const parent = { id: 'p', scan_id: 'report_o1', email: 'b@b.com', url: 'https://s.com', status: 'done', snapshot: { kind: 'report', results: [row] } }
  const home = { id: 'h', scan_id: 'report_o1__homepage', email: 'b@b.com', url: 'https://s.com/', status: 'done', snapshot: { results: [{ ruleId: 'recX' }] } }
  const prod = { id: 'q', scan_id: 'report_o1__product', email: 'b@b.com', url: 'https://s.com/products/a', status: 'done', snapshot: { results: [row] } }
  const { deps, saved } = fakes([parent, home, prod])
  assert.deepEqual(await recordFlagWith(deps, { jobId: 'p', checkpoint: row.ruleId, where: 'report' }), { ok: true })
  assert.equal(saved[0].labId, 'paid-report_o1__product')
  assert.equal(saved[0].url, 'https://s.com/products/a')
  assert.equal(saved[0].source, 'report')
})

test('flagging twice keeps one record with the first date', async () => {
  const first = { labId: 'free-scan-1', checkpoint: row.ruleId, at: '2026-12-01T00:00:00.000Z', decision: { verdict: 'right', label: 'fail', at: 'x' } }
  const { deps, saved } = fakes([freeJob], first)
  await recordFlagWith(deps, { jobId: 'j1', checkpoint: row.ruleId, comment: 'again', where: 'results' })
  assert.equal(saved[0].at, '2026-12-01T00:00:00.000Z')
  assert.deepEqual(saved[0].decision, first.decision)
})

import { applyDecision } from '../lib/lab/flagRules.ts'

const flag = (answer, decision) => ({ ...flagFromRow({ ruleId: 'rec1', status: answer }, ctx), ...(decision ? { decision } : {}) })
const NOW = '2026-12-14T12:00:00.000Z'

test('"AI was wrong" on a fail labels it pass and remembers the old label', () => {
  const r = applyDecision(flag('fail'), { rec1: 'fail', other: 'na' }, { verdict: 'wrong', why: 'reviews are in a tab' }, NOW)
  assert.deepEqual(r.labels, { rec1: 'pass', other: 'na' })
  assert.equal(r.label, 'pass')
  assert.equal(r.replaced, 'fail')
  assert.deepEqual(r.flag.decision, { verdict: 'wrong', label: 'pass', previous: 'fail', why: 'reviews are in a tab', at: NOW })
})

test('"AI was right" on couldn\'t check labels nothing and closes the flag', () => {
  const r = applyDecision(flag('unknown'), {}, { verdict: 'right' }, NOW)
  assert.deepEqual(r.labels, {})
  assert.equal(r.label, null)
  assert.equal(r.flag.decision.verdict, 'right')
})

test('an impossible decision is refused', () => {
  assert.ok('error' in applyDecision(flag('na'), {}, { verdict: 'wrong' }, NOW))
})

test('undo restores the label from before the decision, or removes it', () => {
  const decided = applyDecision(flag('fail'), { rec1: 'fail' }, { verdict: 'wrong' }, NOW)
  const back = applyDecision(decided.flag, decided.labels, { verdict: 'undo' }, NOW)
  assert.deepEqual(back.labels, { rec1: 'fail' })
  assert.equal(back.flag.decision, undefined)
  const fresh = applyDecision(flag('fail'), {}, { verdict: 'wrong' }, NOW)
  assert.deepEqual(applyDecision(fresh.flag, fresh.labels, { verdict: 'undo' }, NOW).labels, {})
  assert.ok('error' in applyDecision(flag('fail'), {}, { verdict: 'undo' }, NOW))
})

test('deciding again keeps the label from before the first decision', () => {
  const first = applyDecision(flag('fail'), { rec1: 'na' }, { verdict: 'wrong' }, NOW)
  const second = applyDecision(first.flag, first.labels, { verdict: 'right' }, NOW)
  assert.equal(second.labels.rec1, 'fail')
  assert.equal(second.flag.decision.previous, 'na')
})

import { labSourceFor, collectPages } from '../lib/lab/flagRules.ts'

test('background scans (no email yet, a job id) are kept in the lab as free scans', () => {
  assert.equal(labSourceFor({ email: '', isTest: false, paidScan: false, reportJob: undefined, jobId: 'j1' }), 'free')
  assert.equal(labSourceFor({ email: 'a@b.com', isTest: false, paidScan: false }), 'free')
  assert.equal(labSourceFor({ email: 'me@cxo.studio', isTest: true, paidScan: false }), 'test')
  assert.equal(labSourceFor({ email: '', isTest: false, paidScan: true, reportJob: 'r1' }), 'report')
  assert.equal(labSourceFor({ email: '', isTest: false, paidScan: false }), null)
})

test('a report bought with a test email is still a report lab scan', () => {
  assert.equal(sourceOf({ scan_id: 'report_o1__product' }, true), 'report')
})

test('a report flag lands on the newest finished scan of that page (after a rescan)', async () => {
  const parent = { id: 'p', scan_id: 'report_o1', email: 'b@b.com', url: 'https://s.com', status: 'done', snapshot: { results: [row] } }
  const old = { id: 'q0', scan_id: 'report_o1__product', answers: { page: 'product' }, email: '', url: 'https://s.com/products/old', status: 'done', snapshot: { results: [row] } }
  const fresh = { id: 'q1', scan_id: 'report_o1__product~1', answers: { page: 'product' }, email: '', url: 'https://s.com/products/new', status: 'done', snapshot: { results: [row] } }
  const running = { id: 'q2', scan_id: 'report_o1__product~2', answers: { page: 'product' }, email: '', url: 'https://s.com/products/next', status: 'running', snapshot: null }
  const { deps, saved } = fakes([parent, old, fresh, running])
  await recordFlagWith(deps, { jobId: 'p', checkpoint: row.ruleId, where: 'report' })
  assert.equal(saved[0].url, 'https://s.com/products/new')
  assert.equal(saved[0].labId, 'paid-report_o1__product1')
})

test('collectPages reads every page until a short one, up to the cap', async () => {
  const items = Array.from({ length: 23 }, (_, i) => i)
  const calls = []
  const all = await collectPages(async (offset, size) => { calls.push(offset); return items.slice(offset, offset + size) }, 10, 1000)
  assert.equal(all.length, 23)
  assert.deepEqual(calls, [0, 10, 20])
  assert.equal((await collectPages(async (o, s) => items.slice(o, o + s), 10, 15)).length, 15)
})

import { safeHttpUrl } from '../lib/lab/flagRules.ts'

const labScan = (over = {}) => ({ id: 'free-scan-1', url: 'https://s.com/products/a', checkpoints: [{ id: row.ruleId, title: 'Reviews (lab)' }], answers: [{ id: row.ruleId, answer: 'fail', reason: 'Server reason' }], ...over })
function fakes2(jobs, scans) {
  const f = fakes(jobs)
  f.deps.getLabScan = async (id) => scans.find((s) => s.id === id) || null
  return f
}

test('a flag takes answer, reason, title and url from the lab scan the server saved, not the job', async () => {
  const forged = { ...freeJob, url: 'javascript:alert(1)', snapshot: { results: [{ ...row, status: 'pass', reason: 'forged' }] } }
  const { deps, saved } = fakes2([forged], [labScan()])
  assert.deepEqual(await recordFlagWith(deps, { jobId: 'j1', checkpoint: row.ruleId, where: 'results' }), { ok: true })
  assert.equal(saved[0].answer, 'fail')
  assert.equal(saved[0].reason, 'Server reason')
  assert.equal(saved[0].title, 'Reviews (lab)')
  assert.equal(saved[0].url, 'https://s.com/products/a')
})

test('no lab scan, or checkpoint not in it: 404, nothing written', async () => {
  for (const scans of [[], [labScan({ answers: [] })]]) {
    const { deps, saved } = fakes2([freeJob], scans)
    assert.equal((await recordFlagWith(deps, { jobId: 'j1', checkpoint: row.ruleId, where: 'results' })).status, 404)
    assert.equal(saved.length, 0)
  }
})

test('only http(s) links are kept', () => {
  assert.equal(safeHttpUrl('https://s.com/a'), 'https://s.com/a')
  assert.equal(safeHttpUrl('http://s.com'), 'http://s.com/')
  assert.equal(safeHttpUrl('javascript:alert(1)'), '')
  assert.equal(safeHttpUrl('data:text/html,x'), '')
  assert.equal(safeHttpUrl('not a url'), '')
})

test('a job cannot point its flag at another scan\'s lab copy', async () => {
  // a visitor's job with a test email and scanId 'free-abc' maps to lab id 'free-abc', which belongs to another scan
  const spoof = { id: 'j9', scan_id: 'free-abc', email: 'x+test@cxo.studio', url: 'https://s.com', status: 'done', snapshot: { results: [row] } }
  const victim = { id: 'free-abc', scanRef: 'abc', url: 'https://other.com/products/x', checkpoints: [{ id: row.ruleId, title: 'T' }], answers: [{ id: row.ruleId, answer: 'fail', reason: 'r' }] }
  const { deps, saved } = fakes2([spoof], [victim])
  assert.equal((await recordFlagWith(deps, { jobId: 'j9', checkpoint: row.ruleId, where: 'results' })).status, 404)
  assert.equal(saved.length, 0)
})

test('the lab copy made for this job is accepted', async () => {
  const mine = { ...labScan(), scanRef: 'scan-1' }
  const { deps, saved } = fakes2([freeJob], [mine])
  assert.deepEqual(await recordFlagWith(deps, { jobId: 'j1', checkpoint: row.ruleId, where: 'results' }), { ok: true })
  assert.equal(saved.length, 1)
})
