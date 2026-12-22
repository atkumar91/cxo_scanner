import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isPageResetError, needsFreshTab } from '../lib/previewRetry.ts'

// Ticket 2, P2-07: on 9 stores the live preview failed with "Attempted to use detached Frame" and no
// mobile screenshot was saved. A page that reloads or redirects swaps its main frame: that is a reset
// to wait out and retry on the same tab, like a destroyed execution context.

test('a destroyed or missing execution context is a page reset (as before)', () => {
  assert.equal(isPageResetError(new Error('Execution context was destroyed, most likely because of a navigation.')), true)
  assert.equal(isPageResetError(new Error('Cannot find context with specified id')), true)
  assert.equal(isPageResetError(new Error('Execution context is not available in detached frame')), true)
})

test('a detached frame is a page reset', () => {
  assert.equal(isPageResetError(new Error("Attempted to use detached Frame 'A1B2C3'.")), true)
  assert.equal(isPageResetError(new Error('Navigating frame was detached')), true)
  assert.equal(isPageResetError("Protocol error (Page.captureScreenshot): Attempted to use detached Frame 'x'"), true)
})

test('other errors are not page resets', () => {
  assert.equal(isPageResetError(new Error('Navigation timeout of 60000 ms exceeded')), false)
  assert.equal(isPageResetError(new Error('net::ERR_NAME_NOT_RESOLVED')), false)
  assert.equal(isPageResetError(undefined), false)
})

test('the mobile shot is taken again in a fresh tab after a reset or a closed tab', () => {
  assert.equal(needsFreshTab(new Error("Attempted to use detached Frame 'x'")), true)
  assert.equal(needsFreshTab(new Error('Execution context was destroyed')), true)
  assert.equal(needsFreshTab(new Error('Protocol error (Page.captureScreenshot): Target closed')), true)
  assert.equal(needsFreshTab(new Error('Protocol error: Session closed. Most likely the page has been closed.')), true)
})

test('no fresh tab when the browser itself is gone or the site refuses us', () => {
  assert.equal(needsFreshTab(new Error('Protocol error: Connection closed.')), false)
  assert.equal(needsFreshTab(new Error('net::ERR_CONNECTION_REFUSED')), false)
  assert.equal(needsFreshTab(null), false)
})
