import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MEASURED } from '../lib/scanV2/measured.ts'

const judge = (cookieBanner) => MEASURED.recqdZbBbXoGLLZYV({ mobileFacts: { cookieBanner } }, {})

test('no banner from the EU and no consent tool: not relevant', () => {
  assert.equal(judge({ found: false, tool: null, region: 'fra1' }).answer, 'na')
})

test('no banner but a consent tool is installed: could not check, never not relevant (kyliejennercosmetics.eu)', () => {
  const v = judge({ found: false, tool: 'OneTrust', region: 'fra1' })
  assert.equal(v.answer, 'unknown')
  assert.match(v.evidence, /OneTrust/)
})

test('no banner from outside the EU (or a local run): could not check', () => {
  assert.equal(judge({ found: false, tool: null, region: 'iad1' }).answer, 'unknown')
  assert.equal(judge({ found: false, tool: null, region: null }).answer, 'unknown')
})

test('a banner seen: judged on reject and size, wherever it was seen', () => {
  assert.equal(judge({ found: true, wall: false, coversPct: 30, accept: true, reject: true, region: null }).answer, 'pass')
  assert.equal(judge({ found: true, wall: false, coversPct: 30, accept: true, reject: false, region: 'fra1' }).answer, 'fail')
})
