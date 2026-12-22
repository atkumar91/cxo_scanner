import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isTransientFailure, failurePlan, stuckPagePlan } from '../lib/scanJobs/sweepRules.ts'

// Ticket 2, point 6: "On failure: retry once, then email info@cxo.studio". A failure the store causes
// (bad URL, password, bot wall, page gone) is final: a retry can't fix it and would only delay the alert.
// A failure on our side (network, time limit, browser crash) is run once more before the alert.

test('failures the store causes are final', () => {
  for (const e of [
    'scan failed in the browser: This store blocks automated visits, so we could not see the page.',
    'scan failed in the browser: This store is password-protected, so we could not see it.',
    'scan failed in the browser: This page returns "page not found". Check the link and try again.',
    'scan failed in the browser: This link redirects away from the product page (the product may be gone).',
    "We couldn't open this page (net::ERR_NAME_NOT_RESOLVED at https://nosuchstore.example/).",
    'scan failed in the browser: checkpoints 404',
    'scan failed in the browser: no checkpoints',
  ]) assert.equal(isTransientFailure(e), false, e)
})

test('failures on our side are worth one more run', () => {
  for (const e of [
    'scan failed in the browser: Failed to fetch',
    'scan failed in the browser: NetworkError when attempting to fetch resource.',
    'scan failed in the browser: Load failed',
    'scan failed in the browser: HTTP 504',
    'FUNCTION_INVOCATION_TIMEOUT',
    'Navigation timeout of 40000 ms exceeded',
    'Protocol error (Target.createTarget): Target closed',
    'fetch failed',
    'socket hang up',
  ]) assert.equal(isTransientFailure(e), true, e)
})

test('an unknown error is final (alert now, as before)', () => {
  assert.equal(isTransientFailure('scan failed in the browser: unknown error'), false)
  assert.equal(isTransientFailure(''), false)
})

test('a page timeout is final when the store itself is unreachable', () => {
  assert.equal(isTransientFailure("We couldn't open this page (net::ERR_NAME_NOT_RESOLVED)."), false)
  assert.equal(isTransientFailure("We couldn't open this page (Navigation timeout of 40000 ms exceeded)."), true)
})

test('retry once: first failure on our side retries, the second fails', () => {
  assert.equal(failurePlan({ attempts: 0 }, 'fetch failed'), 'retry')
  assert.equal(failurePlan({ attempts: null }, 'fetch failed'), 'retry')
  assert.equal(failurePlan({}, 'fetch failed'), 'retry')
  assert.equal(failurePlan({ attempts: 1 }, 'fetch failed'), 'fail')
})

test('a final failure never retries, even on the first try', () => {
  assert.equal(failurePlan({ attempts: 0 }, 'This store is password-protected, so we could not see it.'), 'fail')
})

test('a report page that timed out runs once more, then fails', () => {
  assert.equal(stuckPagePlan({ attempts: 0 }), 'retry')
  assert.equal(stuckPagePlan({ attempts: null }), 'retry')
  assert.equal(stuckPagePlan({ attempts: 1 }), 'fail')
})
