// Parts of a finished report that have no results because their page failed or was never found.
// The report shows them as "could not be checked" with a plain reason, never a silent gap.
// Pure: no imports, so node --test can load it directly (tests/unchecked.test.mjs).

export type UncheckedArea = 'homepage' | 'category' | 'product' | 'cart' | 'checkout' | 'site'
type PageKey = 'homepage' | 'category' | 'product'

/** The page each part of the report comes from (the product page scan also covers cart, checkout, store-wide). */
export const AREA_PAGE: Record<UncheckedArea, PageKey> = {
  homepage: 'homepage', category: 'category', product: 'product', cart: 'product', checkout: 'product', site: 'product',
}

const PAGE_NAME: Record<PageKey, string> = { homepage: 'homepage', category: 'collection page', product: 'product page' }

/** A scan error in words a store owner understands. Never the raw error. */
export function plainReason(error: string | null | undefined): string {
  const e = (error || '').toLowerCase()
  if (/block|bot|captcha|cloudflare|challenge|403|password/.test(e)) return 'The page blocked our scan (often a bot check or a password page).'
  if (/timed? ?out|timeout|took too long/.test(e)) return 'The page took too long to load for our scan.'
  if (/not.?found|404/.test(e)) return 'The page could not be found.'
  if (/redirect/.test(e)) return 'The page redirected somewhere our scan could not follow.'
  if (/unreachable|enotfound|econn|fetch failed|dns/.test(e)) return 'Our scan could not reach the page.'
  return 'Our scan could not load this page.'
}

/**
 * For each part of the report with no results: the reason it could not be checked, if its page
 * failed or was never found. A part whose page is done but simply has no checkpoints stays hidden.
 */
export function uncheckedAreas(
  areas: readonly UncheckedArea[],
  withResults: ReadonlySet<string>,
  pages: readonly { key: string; status: string; error?: string | null }[],
): Map<UncheckedArea, string> {
  const out = new Map<UncheckedArea, string>()
  for (const a of areas) {
    if (withResults.has(a)) continue
    const key = AREA_PAGE[a]
    const page = pages.find((p) => p.key === key)
    if (page?.status === 'done') continue
    out.set(a, page ? plainReason(page.error) : `We could not find a ${PAGE_NAME[key]} on your store to scan.`)
  }
  return out
}
