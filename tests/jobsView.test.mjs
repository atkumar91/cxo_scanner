// node --test tests/jobsView.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { kindOf, isTestJob, timeTaken, groupJobs, toTsv, formatMs, paginate, dayRange, isoOrNull } from '../lib/scanJobs/jobsView.ts'

const row = (over = {}) => ({
  id: 'id-' + (over.scan_id || 'x'),
  scan_id: 'bg_1',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:01:30Z',
  email: 'jane@shop.com',
  url: 'https://www.shop.com/products/a',
  status: 'done',
  error: null,
  answers: null,
  ...over,
})

test('kindOf', () => {
  assert.equal(kindOf('report_cs_test_x'), 'report')
  assert.equal(kindOf('bg_1'), 'free')
})

test('timeTaken: done and failed use updated_at - created_at', () => {
  assert.deepEqual(timeTaken(row(), Date.parse('2030-01-01T00:00:00Z')), { ms: 90000, running: false })
  assert.deepEqual(timeTaken(row({ status: 'failed' }), Date.parse('2030-01-01T00:00:00Z')), { ms: 90000, running: false })
})

test('timeTaken: running uses now - created_at', () => {
  const now = Date.parse('2026-01-01T00:00:00Z') + 120000
  assert.deepEqual(timeTaken(row({ status: 'running' }), now), { ms: 120000, running: true })
  assert.deepEqual(timeTaken(row({ status: 'server' }), now), { ms: 120000, running: true })
})

test('timeTaken: never negative', () => {
  assert.equal(timeTaken(row({ status: 'running' }), Date.parse('2025-12-31T00:00:00Z')).ms, 0)
  assert.equal(timeTaken(row({ updated_at: '2025-12-31T00:00:00Z' }), 0).ms, 0)
})

test('groupJobs: report pages nest under their parent', () => {
  const rows = [
    row({ scan_id: 'report_a__product', created_at: '2026-01-01T00:00:03Z' }),
    row({ scan_id: 'report_a__homepage', created_at: '2026-01-01T00:00:02Z', status: 'failed', error: 'boom' }),
    row({ scan_id: 'report_a', created_at: '2026-01-01T00:00:01Z' }),
  ]
  const out = groupJobs(rows, Date.now())
  assert.equal(out.length, 1)
  assert.equal(out[0].id, 'id-report_a')
  assert.equal(out[0].kind, 'report')
  assert.equal(out[0].pages.length, 2)
  assert.equal(out[0].link, '/scan/report?id=id-report_a')
  assert.equal(out[0].store, 'shop.com')
})

test('groupJobs: orphan page becomes a top-level row', () => {
  const out = groupJobs([row({ scan_id: 'report_b__product' })], Date.now())
  assert.equal(out.length, 1)
  assert.equal(out[0].id, 'id-report_b__product')
  assert.equal(out[0].pages.length, 0)
})

test('groupJobs: prospects dropped, newest first, free link', () => {
  const out = groupJobs(
    [
      row({ scan_id: 'bg_old', created_at: '2026-01-01T00:00:00Z' }),
      row({ scan_id: 'prospect_1', created_at: '2026-01-03T00:00:00Z', answers: { prospect: true } }),
      row({ scan_id: 'bg_new', created_at: '2026-01-02T00:00:00Z' }),
    ],
    Date.now(),
  )
  assert.deepEqual(out.map((v) => v.id), ['id-bg_new', 'id-bg_old'])
  assert.equal(out[0].link, '/scan/results?id=id-bg_new')
  assert.equal(out[0].kind, 'free')
})

test('groupJobs: step and alerted pass through, absent columns become null/false', () => {
  const [a] = groupJobs([row({ step: 'judge', alerted_at: '2026-01-01T00:05:00Z' })], Date.now())
  assert.equal(a.step, 'judge')
  assert.equal(a.alerted, true)
  const [b] = groupJobs([row()], Date.now())
  assert.equal(b.step, null)
  assert.equal(b.alerted, false)
})

test('isTestJob', () => {
  assert.equal(isTestJob(row({ email: 'info+test@x.com' })), true)
  assert.equal(isTestJob(row({ email: 'louis@cxo.studio' })), true)
  assert.equal(isTestJob(row({ answers: { quiet: true } })), true)
  assert.equal(isTestJob(row({ email: 'jane@shop.com' })), false)
})

test('toTsv: header, one line per row plus failed pages, fields cleaned', () => {
  const rows = [
    row({ scan_id: 'report_a', status: 'failed', error: 'a\tb\nc', step: 'pin' }),
    row({ scan_id: 'report_a__homepage', status: 'failed', error: 'x' }),
    row({ scan_id: 'report_a__product', status: 'done' }),
  ]
  const lines = toTsv(groupJobs(rows, Date.now())).split('\n')
  assert.equal(lines[0], 'store\tkind\tstatus\tstep\terror\tseconds\tcreated')
  assert.equal(lines.length, 3)
  const cells = lines[1].split('\t')
  assert.equal(cells.length, 7)
  assert.deepEqual(cells.slice(0, 6), ['shop.com', 'report', 'failed', 'pin', 'a b c', '90'])
  assert.equal(lines[2].split('\t')[4], 'x')
})

test('formatMs', () => {
  assert.equal(formatMs(90000), '1m 30s')
  assert.equal(formatMs(5000), '5s')
  assert.equal(formatMs(3725000), '1h 2m')
})

test('toTsv: a cell that would run as a spreadsheet formula is quoted', () => {
  const tsv = toTsv(groupJobs([row({ scan_id: 'bg_f', status: 'failed', error: '=HYPERLINK("x")' })], Date.parse('2026-01-02T00:00:00Z')))
  assert.match(tsv, /\t'=HYPERLINK/)
})

test('paginate: 10 per page, last page partial, out-of-range pages clamped, empty list', () => {
  const xs = Array.from({ length: 23 }, (_, i) => i + 1)
  const p1 = paginate(xs, 1, 10)
  assert.deepEqual([p1.items[0], p1.items.length, p1.page, p1.pages, p1.from, p1.to, p1.total], [1, 10, 1, 3, 1, 10, 23])
  const p3 = paginate(xs, 3, 10)
  assert.deepEqual([p3.items, p3.from, p3.to], [[21, 22, 23], 21, 23])
  assert.equal(paginate(xs, 9, 10).page, 3)
  assert.equal(paginate(xs, 0, 10).page, 1)
  const e = paginate([], 1, 10)
  assert.deepEqual([e.items.length, e.page, e.pages, e.from, e.to, e.total], [0, 1, 1, 0, 0, 0])
})

test('dayRange: from = start of its day, to = start of the next day, local time', () => {
  const r = dayRange('2026-12-10', '2026-12-14')
  assert.equal(new Date(r.from).getTime(), new Date(2026, 11, 10).getTime())
  assert.equal(new Date(r.to).getTime(), new Date(2026, 11, 15).getTime())
  assert.equal(new Date(dayRange('', '2026-12-31').to).getTime(), new Date(2027, 0, 1).getTime())
  assert.deepEqual(dayRange('', ''), {})
  assert.deepEqual(dayRange('2026-02-30', 'nope'), {})
})

test('isoOrNull: real dates normalised, anything else null', () => {
  assert.equal(isoOrNull('2026-12-10T00:00:00.000Z'), '2026-12-10T00:00:00.000Z')
  assert.equal(isoOrNull('abc'), null)
  assert.equal(isoOrNull("2026-01-01'); drop table x;--"), null)
  assert.equal(isoOrNull(null), null)
})
