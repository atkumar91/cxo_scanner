import { test } from 'node:test'
import assert from 'node:assert/strict'
import { brokeUnderUs } from '../lib/previewRetry.ts'

// Ticket 11, test 6 (loopearplugs.com, Vercel only): /api/locate broke a few seconds in, so the results page
// showed the first-screen preview (no scroll) and the desktop frame in the phone. One more run in a new browser.

test('the store reloading under us is worth one more run', () => {
  assert.equal(brokeUnderUs(new Error('Attempted to use detached Frame "7F3A".'), false), true)
  assert.equal(brokeUnderUs(new Error('Execution context was destroyed, most likely because of a navigation.'), false), true)
})

test('the browser, the tab or the page process going away is worth one more run', () => {
  assert.equal(brokeUnderUs(new Error('Protocol error: Connection closed.'), false), true)
  assert.equal(brokeUnderUs(new Error('Protocol error (Target.createTarget): Target closed'), false), true)
  assert.equal(brokeUnderUs(new Error('Protocol error (Page.navigate): Session closed. Most likely the page has been closed.'), false), true)
  assert.equal(brokeUnderUs(new Error('Page crashed!'), false), true)
  assert.equal(brokeUnderUs(new Error('anything'), true), true)
})

test('a slow page, a refusal or a bug is not retried', () => {
  assert.equal(brokeUnderUs(new Error('Navigation timeout of 30000 ms exceeded'), false), false)
  assert.equal(brokeUnderUs(new Error('net::ERR_CONNECTION_REFUSED at https://example.com'), false), false)
  assert.equal(brokeUnderUs(new TypeError("Cannot read properties of undefined (reading 'box')"), false), false)
  assert.equal(brokeUnderUs(undefined, false), false)
})
