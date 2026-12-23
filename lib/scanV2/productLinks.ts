// Product links in a store page (used by /api/resolve-product to pick the product to scan).
// Pure: no imports, so node --test can load it directly (tests/productLinks.test.mjs).

const IGNORE = /gift-?card|carte-cadeau|cadeaubon|gutschein|sample|test-product|shipping-protection|route-package|insurance/i

/** Real product links in a page, in page order, as absolute URLs on the store's own origin. */
export function productLinks(html: string, origin: string, max = 6): string[] {
  // skip the header and footer: product links there are menus, not the catalogue
  const main = html.replace(/<header[\s\S]*?<\/header>/gi, '').replace(/<footer[\s\S]*?<\/footer>/gi, '')
  const out: string[] = []
  // a product is /products/<handle>, one segment (an optional trailing slash): /products/category/backpacks
  // is a category listing (bellroy), not a product
  for (const m of Array.from(main.matchAll(/href=["']((?:https?:\/\/[^"'/]+)?(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(?:collections\/[^"'/?#]+\/)?products\/[^"'?#/]+)\/?(?=["'?#])/gi))) {
    if (out.length >= max) break
    const href = m[1]
    if (IGNORE.test(href)) continue
    try {
      const u = new URL(href, origin)
      if (u.origin !== origin) continue
      u.pathname = u.pathname.replace(/\/collections\/[^/]+(?=\/products\/)/, '')
      if (!isRealHandle(u.pathname.split('/').pop() || '')) continue
      const clean = u.origin + u.pathname
      if (!out.includes(clean)) out.push(clean)
    } catch {}
  }
  return out
}

/** A handle a store really has, not a template placeholder left in the raw HTML for its scripts to
 *  fill in (theoodie.com: /products/${pData.handle}, Liquid {{ … }}, ERB <%= … %>), which is a 404. */
export function isRealHandle(segment: string): boolean {
  let h = segment
  try { h = decodeURIComponent(segment) } catch { return false }
  return h.length > 0 && !/[\s${}<>%=`]/.test(h)
}

export { IGNORE as IGNORED_PRODUCT }

/** Add-ons that sell often but don't stand for the store (sugarshape.de's #1 best seller was its tape
 *  measure): whole hyphen-separated words of the product handle, so 'tapered-jeans' is not 'tape'. */
export const ADDON = /(?:^|-)(?:massband|masband|maßband|measuring-tape|tape-measure|size-guide|gift-wrap(?:ping)?|geschenkverpackung|wash-bag|waschbeutel|waschsack|laundry-bag|pouch|stofftasche|tote-bag|stickers?|swatch(?:es)?|stoffprobe|extra-straps?|spare-parts?)(?:-|$)/i

/** The product to scan among the best-seller candidates (in order): the first that is not an add-on by
 *  name, nor priced under a quarter of the median (only when 3+ prices are known). All skipped: the first. */
export function pickMain(cands: { url: string; price: number | null }[]): string | null {
  if (!cands.length) return null
  const prices = cands.map((c) => c.price).filter((p): p is number => typeof p === 'number' && p >= 0).sort((a, b) => a - b)
  const median = prices.length >= 3 ? prices[Math.floor(prices.length / 2)] : null
  const handle = (u: string) => decodeURIComponent(u.split('?')[0].replace(/\/$/, '').split('/').pop() || '')
  const main = cands.find((c) => !ADDON.test(handle(c.url)) && !(median != null && typeof c.price === 'number' && c.price < median / 4))
  return (main || cands[0]).url
}
