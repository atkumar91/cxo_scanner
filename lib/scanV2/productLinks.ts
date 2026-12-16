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
      const clean = u.origin + u.pathname
      if (!out.includes(clean)) out.push(clean)
    } catch {}
  }
  return out
}

export { IGNORE as IGNORED_PRODUCT }
