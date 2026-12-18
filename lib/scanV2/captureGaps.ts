// Why a cart or checkout picture is missing: one reason code per area and device, read from the notes the
// capture writes (lib/scanV2/capture.ts). The raw note stays for us (audit, lab, team alert); customers read
// gapSentence. Pure: no imports, never throws, so node --test loads it directly (tests/captureGaps.test.mjs).

export type GapArea = 'cart' | 'checkout'
export type GapDevice = 'desktop' | 'mobile'
export type GapCode =
  | 'password'
  | 'guard_off'
  | 'blocked'
  | 'not_shopify'
  | 'sold_out'
  | 'option_needed'
  | 'add_refused'
  | 'no_add_button'
  | 'cart_not_opened'
  | 'remote_down'
  | 'timeout'
  | 'no_form'
  | 'not_run'
  | 'other'
export type CaptureGap = { area: GapArea; device: GapDevice; code: GapCode; note: string }

type GapEvidence = {
  cartTest?: string
  checkoutNote?: string
  checkoutShippingNote?: string
  cartPageNote?: string
  mobileCartPageNote?: string
  mobileCheckoutNote?: string
  cartKind?: string
  cartView?: unknown
  cartPage?: unknown[]
  mobileCartView?: unknown
  mobileCartPage?: unknown[]
  checkout?: unknown[]
  mobileCheckout?: unknown[]
}

// first match wins: a password page also has "no checkout form", a bot wall also "refused"
const RULES: [GapCode, RegExp][] = [
  ['password', /\/password\b/i],
  // the order/payment block did not start, so checkout was not opened (never placed an order)
  ['guard_off', /order guard could not start/i],
  ['blocked', /refused our automated|bot check|captcha|access denied|problem with (our|the) checkout/i],
  ['remote_down', /remote browser (unavailable|did not connect)/i],
  ['timeout', /took too long|did not load|time ?out|timed out/i],
  ['sold_out', /sold ?out/i],
  ['option_needed', /option needed/i],
  ['no_add_button', /no add-to-cart button/i],
  ['add_refused', /refused|nothing changed|click failed/i],
  ['not_shopify', /not a shopify/i],
  ['no_form', /no checkout form/i],
  ['not_run', /cart empty/i],
]

function codeOf(note: string | undefined): GapCode {
  if (!note || !note.trim()) return 'not_run'
  for (const [code, re] of RULES) if (re.test(note)) return code
  return 'other'
}

/** Missing cart and checkout pictures, per device, with one reason each. Empty when all four are there. */
export function captureGaps(ev: GapEvidence): CaptureGap[] {
  const out: CaptureGap[] = []
  const cartNote = ev.cartTest || ''
  const itemInCart = cartNote.startsWith('one item')
  const hasCart = { desktop: !!ev.cartView || !!ev.cartPage?.length, mobile: !!ev.mobileCartView || !!ev.mobileCartPage?.length }
  const pageNote = { desktop: ev.cartPageNote, mobile: ev.mobileCartPageNote }
  for (const device of ['desktop', 'mobile'] as const) {
    if (hasCart[device]) continue
    if (!itemInCart) {
      out.push({ area: 'cart', device, code: codeOf(cartNote), note: cartNote })
      continue
    }
    // the item is in the cart, no drawer opened, and the /cart page failed: the page's own reason
    // (rate limit, bot check, time) says more than "not opened"; a redirect or 404 stays "not opened"
    const p = pageNote[device]
    const code = p ? codeOf(p) : 'other'
    out.push({ area: 'cart', device, code: code === 'other' || code === 'not_run' ? 'cart_not_opened' : code, note: p ? `${cartNote}; ${p}` : cartNote })
  }
  const checkoutNote = ev.checkoutNote || ''
  const desktopCheckout = !!ev.checkout?.length
  if (!desktopCheckout) out.push({ area: 'checkout', device: 'desktop', code: codeOf(checkoutNote), note: checkoutNote })
  if (!ev.mobileCheckout?.length) {
    // mobile checkout only runs after desktop got in: without desktop it shares desktop's reason
    out.push(desktopCheckout
      ? { area: 'checkout', device: 'mobile', code: ev.mobileCheckoutNote ? codeOf(ev.mobileCheckoutNote) : 'other', note: ev.mobileCheckoutNote || 'mobile checkout not captured' }
      : { area: 'checkout', device: 'mobile', code: codeOf(checkoutNote), note: checkoutNote })
  }
  return out
}

/** The cart note for one add to cart through Shopify's /cart/add.js. A success always starts with
 *  "one item": the capture and measured.ts key on it. A refusal keeps Shopify's own reason for codeOf. */
export function addNote(r: { ok: boolean; count?: number; status?: number; description?: string; fallback?: boolean; quantity?: number; allSoldOut?: boolean }): string {
  if (r.allSoldOut) return 'add to cart refused (all products sold out)'
  if (!r.ok) return `add to cart refused (${r.status ?? 'no answer'}${r.description ? `: ${r.description.slice(0, 140)}` : ''})`
  const parts = [r.fallback ? 'another product: the one scanned is sold out' : '', r.quantity && r.quantity > 1 ? `quantity ${r.quantity}: the store's minimum` : ''].filter(Boolean)
  const how = parts.length ? ` (${parts.join('; ')})` : ''
  return `one item added${how}, cart now holds ${r.count ?? '?'}`
}

/** What the audit and the scan diagnostics report about cart and checkout: no images, no page text. */
export function captureSummary(ev: GapEvidence) {
  return {
    cartView: !!ev.cartView,
    mobileCartView: !!ev.mobileCartView,
    cartPage: ev.cartPage?.length || 0,
    mobileCartPage: ev.mobileCartPage?.length || 0,
    checkout: ev.checkout?.length || 0,
    mobileCheckout: ev.mobileCheckout?.length || 0,
    cartKind: ev.cartKind,
    cart: ev.cartTest,
    checkoutNote: ev.checkoutNote,
    checkoutShippingNote: ev.checkoutShippingNote,
    cartPageNote: ev.cartPageNote,
    mobileCartPageNote: ev.mobileCartPageNote,
    mobileCheckoutNote: ev.mobileCheckoutNote,
    captureGaps: captureGaps(ev),
  }
}

/** The sentence a store owner reads in place of "couldn't check". Never the raw note. */
export function gapSentence(code: GapCode, area: GapArea): string {
  const place = area === 'cart' ? 'the cart' : 'checkout'
  switch (code) {
    case 'password':
      return `Your store is password protected, so our scan could not reach ${place}.`
    case 'blocked':
      return area === 'cart'
        ? 'Your store blocked our automated visit to the cart (a bot check), so we could not check this.'
        : 'Your checkout blocked our automated visit (a bot check), so we could not check this.'
    case 'not_shopify':
      return area === 'cart'
        ? "Your cart is not Shopify's standard cart, which our scan cannot open yet."
        : "Your checkout is not Shopify's standard checkout, which our scan cannot open yet."
    case 'sold_out':
      return 'The product we scanned was sold out, so we could not add it to the cart.'
    case 'option_needed':
    case 'add_refused':
    case 'no_add_button':
      return 'We could not add the product to the cart on your store, so we could not check this.'
    default:
      return `Our scan could not open ${place} on your store this time, so we could not check this.`
  }
}
