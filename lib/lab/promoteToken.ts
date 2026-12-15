// Promote links in the weekly email (lib/lab/weekly.ts): the lab key never goes into an email. Each link carries
// a signature that allows exactly one thing, promoting that checkpoint to Live, until it expires.
// Only Node's crypto: node --test loads it directly (tests/promoteToken.test.mjs).
import { createHmac, timingSafeEqual } from 'crypto'

/** Until the next Monday's email, plus a day. */
export const PROMOTE_TOKEN_DAYS = 8

export function signPromoteToken(checkpoint: string, exp: number, key: string | undefined): string | null {
  if (!key?.trim()) return null
  return createHmac('sha256', key.trim()).update(`promote:${checkpoint}:${exp}`).digest('base64url')
}

export function verifyPromoteToken(checkpoint: string, exp: number, token: string, key: string | undefined, now: number): boolean {
  if (!Number.isFinite(exp) || now > exp || !token) return false
  const expected = signPromoteToken(checkpoint, exp, key)
  if (!expected) return false
  const a = Buffer.from(token)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}
