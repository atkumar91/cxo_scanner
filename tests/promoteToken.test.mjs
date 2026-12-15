import { test } from 'node:test'
import assert from 'node:assert/strict'
import { signPromoteToken, verifyPromoteToken, PROMOTE_TOKEN_DAYS } from '../lib/lab/promoteToken.ts'

const KEY = 'lab-key-for-tests'
const NOW = 1_800_000_000_000
const EXP = NOW + PROMOTE_TOKEN_DAYS * 86_400_000

test('a signed link verifies for its checkpoint until it expires', () => {
  assert.equal(PROMOTE_TOKEN_DAYS, 8)
  const t = signPromoteToken('recAAAAAAAAAAAAAA', EXP, KEY)
  assert.equal(verifyPromoteToken('recAAAAAAAAAAAAAA', EXP, t, KEY, NOW), true)
})

test('it does nothing for another checkpoint, another expiry, after expiry or with another key', () => {
  const t = signPromoteToken('recAAAAAAAAAAAAAA', EXP, KEY)
  assert.equal(verifyPromoteToken('recBBBBBBBBBBBBBB', EXP, t, KEY, NOW), false)
  assert.equal(verifyPromoteToken('recAAAAAAAAAAAAAA', EXP + 1, t, KEY, NOW), false)
  assert.equal(verifyPromoteToken('recAAAAAAAAAAAAAA', EXP, t, KEY, EXP + 1), false)
  assert.equal(verifyPromoteToken('recAAAAAAAAAAAAAA', EXP, t, 'other-key', NOW), false)
  assert.equal(verifyPromoteToken('recAAAAAAAAAAAAAA', EXP, 'x', KEY, NOW), false)
  assert.equal(verifyPromoteToken('recAAAAAAAAAAAAAA', EXP, '', KEY, NOW), false)
})

test('without a lab key there are no links and nothing verifies', () => {
  assert.equal(signPromoteToken('recAAAAAAAAAAAAAA', EXP, undefined), null)
  assert.equal(signPromoteToken('recAAAAAAAAAAAAAA', EXP, '  '), null)
  assert.equal(verifyPromoteToken('recAAAAAAAAAAAAAA', EXP, signPromoteToken('recAAAAAAAAAAAAAA', EXP, KEY), undefined, NOW), false)
})
