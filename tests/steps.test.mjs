import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JOB_STEPS, isJobStep, isMissingColumnError, stepWriter } from '../lib/scanJobs/steps.ts'

test('JOB_STEPS lists the 8 steps in order', () => {
  assert.deepEqual([...JOB_STEPS], ['resolve', 'capture', 'pagespeed', 'judge', 'pin', 'checkout', 'email', 'finalize'])
})

test('isJobStep', () => {
  assert.equal(isJobStep('judge'), true)
  assert.equal(isJobStep('nope'), false)
  assert.equal(isJobStep(null), false)
})

test('isMissingColumnError', () => {
  assert.equal(isMissingColumnError('column scan_jobs.step does not exist'), true)
  assert.equal(isMissingColumnError("Could not find the 'step' column of 'scan_jobs' in the schema cache"), true)
  assert.equal(isMissingColumnError('duplicate key value'), false)
})

// A fake Supabase table: records the update and its filters, answers with `error`.
function fakeTable(error = null) {
  const calls = []
  const table = () => ({
    update(values) {
      const call = { values, filters: [] }
      calls.push(call)
      const q = {
        eq(c, v) { call.filters.push(['eq', c, v]); return q },
        neq(c, v) { call.filters.push(['neq', c, v]); return q },
        then(ok, ko) { return Promise.resolve({ data: null, error }).then(ok, ko) },
      }
      return q
    },
  })
  return { table, calls }
}

test('setStep writes only the step (not updated_at), never on a done or failed job', async () => {
  const { table, calls } = fakeTable()
  await stepWriter(table, () => {}).setStep('job1', 'capture')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].values.step, 'capture')
  assert.equal(calls[0].values.updated_at, undefined)
  assert.deepEqual(calls[0].filters, [['eq', 'id', 'job1'], ['neq', 'status', 'done'], ['neq', 'status', 'failed']])
})

test('setStep email is written on a done job (the email goes out after the job is stored)', async () => {
  const { table, calls } = fakeTable()
  await stepWriter(table, () => {}).setStep('job1', 'email')
  assert.deepEqual(calls[0].filters, [['eq', 'id', 'job1'], ['neq', 'status', 'failed']])
})

test('failedStep only touches a failed job (a done job keeps status and step)', async () => {
  const { table, calls } = fakeTable()
  await stepWriter(table, () => {}).failedStep('job1', 'judge')
  assert.equal(calls[0].values.step, 'judge')
  assert.deepEqual(calls[0].filters, [['eq', 'id', 'job1'], ['eq', 'status', 'failed']])
})

test('missing step column: swallowed, logged once, later writes skipped', async () => {
  const { table, calls } = fakeTable({ message: "Could not find the 'step' column of 'scan_jobs' in the schema cache" })
  const logs = []
  const w = stepWriter(table, (m) => logs.push(m))
  await w.setStep('job1', 'resolve')
  await w.failedStep('job1', 'capture')
  await w.setStep('job1', 'judge')
  assert.equal(calls.length, 1)
  assert.equal(logs.length, 1)
  assert.match(logs[0], /step not saved/)
})

test('other errors and throws are swallowed and logged', async () => {
  const { table } = fakeTable({ message: 'network down' })
  const logs = []
  await stepWriter(table, (m) => logs.push(m)).setStep('job1', 'pin')
  const boom = () => { throw new Error('Supabase is not configured') }
  await stepWriter(boom, (m) => logs.push(m)).setStep('job1', 'pin')
  assert.equal(logs.length, 2)
})
