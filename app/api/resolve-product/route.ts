import { homeMarket, homeUrl } from '@/lib/scanV2/market'
import { NextRequest, NextResponse } from 'next/server'
import { IGNORED_PRODUCT as IGNORE, pickMain, productLinks } from '@/lib/scanV2/productLinks'

/**
 * GET /api/resolve-product?url=…  → { url, resolved, how }
 *
 * The free scan is a product-page scan (the 40 free checkpoints are product, header and footer
 * checks). When a store owner pastes their homepage or a collection, we scan their best-selling
 * product instead, so every free checkpoint applies:
 *   1. /collections/all?sort_by=best-selling (Shopify), first product link that is not an add-on
 *   2. the page they gave, first product link in the main content
 *   3. /products.json, first product
 * A product URL, or a store we cannot read, comes back unchanged (resolved: false).
 */

export const runtime = 'nodejs'
export const maxDuration = 20

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

async function get(u: string) {
  const r = await fetch(u, { headers: { 'user-agent': UA, accept: 'text/html,application/json' }, redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(9000) })
  if (!r.ok) throw new Error(String(r.status))
  return { text: await r.text(), finalUrl: r.url }
}

/** A product a visitor can buy here: Shopify says it is available and it is not a hidden listing
 *  (graza.co's homepage led to 'potato-chips', tagged hidden and sold in stores only). Not found = no;
 *  unknown (blocked, timed out, not Shopify) = yes. */
async function productInfo(u: string): Promise<{ url: string; ok: boolean; price: number | null }> {
  try {
    const r = await fetch(`${u}.js`, { headers: { 'user-agent': UA, accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(4000) })
    // no such product (theoodie.com: a template placeholder taken for a link), when the page itself is
    // gone too: a store that isn't Shopify has no .js at all. A block (403) stays unknown.
    if (r.status === 404 || r.status === 410) {
      const page = await fetch(u, { headers: { 'user-agent': UA, accept: 'text/html' }, redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(4000) }).catch(() => null)
      if (page && (page.status === 404 || page.status === 410)) return { url: u, ok: false, price: null }
    }
    if (!r.ok) return { url: u, ok: true, price: null }
    const p = (await r.json()) as { available?: boolean; tags?: string[]; price?: number }
    const price = typeof p.price === 'number' ? p.price / 100 : null // Shopify: in cents
    if (p.available === false) return { url: u, ok: false, price }
    if ((p.tags || []).some((t) => /^(hidden|hide|not-for-sale|in-store-only|retail-only)$/i.test(t))) return { url: u, ok: false, price }
    return { url: u, ok: true, price }
  } catch {
    return { url: u, ok: true, price: null }
  }
}

/** The product to scan among the candidates (in order): buyable here, and not an add-on like a tape
 *  measure (pickMain). Looked up at once, so the extra checks add no time. */
async function firstBuyable(urls: string[]): Promise<string | null> {
  const info = await Promise.all(urls.map(productInfo))
  return pickMain(info.filter((i) => i.ok))
}

/** The product as the store's home shoppers see it: no /en-de folder on an American store (like the scan). */
async function atHome(res: { url: string; resolved: boolean; how?: string }) {
  if (!/^https?:\/\/[^/]+\/[a-z]{2}-[a-z]{2}\//i.test(res.url)) return NextResponse.json(res)
  const home = await homeMarket(res.url).catch(() => null)
  return NextResponse.json(home ? { ...res, url: homeUrl(res.url, home.country) } : res)
}

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get('url') || ''
  let start: URL
  try {
    start = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch {
    return NextResponse.json({ error: 'Invalid URL' }, { status: 400 })
  }
  const same = { url: start.toString(), resolved: false }
  // already a product (a /products/category/… listing is not: bellroy)
  if (/\/products\/[^/]+/.test(start.pathname) && !/\/products\/categor(y|ies)(\/|$)/i.test(start.pathname)) return NextResponse.json(same)

  // the store's real origin (www, a custom domain after a redirect)
  let origin = start.origin
  let pageHtml = ''
  try {
    const page = await get(start.toString())
    origin = new URL(page.finalUrl).origin
    pageHtml = page.text
  } catch {}

  try {
    const best = await get(`${origin}/collections/all?sort_by=best-selling`)
    const u = await firstBuyable(productLinks(best.text, origin))
    if (u) return atHome({ url: u, resolved: true, how: 'best-selling' })
  } catch {}

  if (pageHtml) {
    const u = await firstBuyable(productLinks(pageHtml, origin))
    if (u) return atHome({ url: u, resolved: true, how: 'page' })
  }

  try {
    const j = JSON.parse((await get(`${origin}/products.json?limit=10`)).text) as { products?: { handle: string }[] }
    const u = await firstBuyable((j.products || []).filter((x) => !IGNORE.test(x.handle)).map((x) => `${origin}/products/${x.handle}`))
    if (u) return atHome({ url: u, resolved: true, how: 'catalog' })
  } catch {}

  return NextResponse.json(same)
}
