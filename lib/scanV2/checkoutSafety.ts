// The scanner never places an order and never types payment details, email, phone or a name.
// These rules make that checkable: which fields may be typed into, which requests are aborted, and the
// patterns used to get past age gates and minimum-quantity apps. Pure: no imports, never throws, so
// node --test loads it directly (tests/checkoutSafety.test.mjs).

type Field = { name?: string | null; type?: string | null; autocomplete?: string | null; tag?: string | null; id?: string | null; placeholder?: string | null; ariaLabel?: string | null; label?: string | null }

/** The only checkout fields the scanner may fill, by Shopify's `name` attribute. */
export const CHECKOUT_FIELDS = ['countryCode', 'zone', 'address1', 'postalCode', 'city'] as const

// whatever its name says, a field that announces contact, name or card data is never typed into
const PERSONAL_AUTOCOMPLETE = /email|tel|name|cc-|card/i
const PERSONAL_TYPE = /email|tel|password/i

/** May the scanner type into (or select in) this checkout field? */
export function isSafeCheckoutField(f: Field): boolean {
  if (!(CHECKOUT_FIELDS as readonly string[]).includes(f.name || '')) return false
  return !PERSONAL_TYPE.test(f.type || '') && !PERSONAL_AUTOCOMPLETE.test(f.autocomplete || '')
}

/** May the scanner type "Test" into this product-page field (engraving, gift message)? Never in checkout. */
export function isSafeProductField(f: Field): boolean {
  const tag = (f.tag || '').toLowerCase()
  const type = (f.type || 'text').toLowerCase()
  if (!(tag === 'textarea' || (tag === 'input' && type === 'text'))) return false
  if (/e-?mail|phone|\btel\b|contact|card/i.test(f.name || '')) return false
  // the name can be meaningless (properties[_field1]): what the shopper sees or the id must not say contact data either
  const shown = [f.id, f.placeholder, f.ariaLabel, f.label].filter(Boolean).join(' ')
  if (/e-?mail|courriel|phone|\btel\b|telefon|téléphone|mobile|contact|card/i.test(shown)) return false
  return !PERSONAL_AUTOCOMPLETE.test(f.autocomplete || '')
}

/** Is this request one that completes an order or sends card data? Then it is aborted. */
export function isOrderOrPaymentRequest(r: { url: string; method: string; postData?: string | null }): boolean {
  if ((r.method || '').toUpperCase() !== 'POST') return false
  let u: URL
  try { u = new URL(r.url) } catch { return false }
  // the operation itself, never a mention: the shipping-rates query may name the submit mutation in a field
  const body = r.postData || ''
  if (/[?&]operationName=(SubmitForCompletion|CompleteCheckout)\b/i.test(u.search)) return true
  if (/"operationName"\s*:\s*"(SubmitForCompletion|CompleteCheckout)"/i.test(body) || /\bmutation\s+(SubmitForCompletion|CompleteCheckout)\b/i.test(body)) return true
  // the card vault: card numbers travel here, never anything the screenshots need
  if (/(^|\.)deposit\.[a-z0-9.-]*shopifycs\.com$|^checkout\.pci\.shopifyinc\.com$/i.test(u.hostname)) return true
  // classic checkout: the payment step and the processing page come after "Pay now"
  if (/\/checkouts\//.test(u.pathname) && (/(^|[?&])(previous_)?step=payment_method/.test(u.search) || /\/processing\/?$/.test(u.pathname))) return true
  return false
}

/** URLs Chrome pauses for the guard on pages without our own interception (Browserbase checkout): only these
 *  wait for isOrderOrPaymentRequest, every other request runs untouched. Chrome's wildcards: `*` any text. */
export const GUARD_URL_PATTERNS = ['*graphql*', '*shopifycs.com/*', '*pci.shopifyinc.com/*', '*/checkouts/*'] as const

/** Does a URL fall inside GUARD_URL_PATTERNS (as Chrome matches them)? */
export function matchesGuardPattern(url: string): boolean {
  return GUARD_URL_PATTERNS.some((p) => new RegExp(`^${p.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\/]/g, '\\$&')).join('.*')}$`, 'i').test(url))
}

/** A dialog asking the visitor's age (alcohol, CBD, vape stores). */
export const AGE_QUESTION = /(are you|êtes-vous|bist du|ben je) (over |at least )?(18|19|21)|of legal (drinking )?age|age verification|majeur|volljährig|meerderjarig/i

/** Its confirming button: short, and never a newsletter or email button. */
export const AGE_YES = /^(?![\s\S]*(e-?mail|newsletter|subscribe|sign))(yes|oui|ja|enter|i('| a)m (over |at least )?(18|19|21)\+?|confirm)(?=\W|$)[\s\S]{0,40}$/i

/** Which button confirms an age gate: the index of the first AGE_YES button of a dialog that asks the
 *  visitor's age, or -1 (not an age question, or no yes button). Product pages only, never checkout. */
export function pickAgeYes(dialogText: string, buttons: string[]): number {
  if (!AGE_QUESTION.test(dialogText || '')) return -1
  return buttons.findIndex((b) => AGE_YES.test((b || '').trim()))
}

/** The quantity a minimum-quantity app asks for, from Shopify's refusal; only 2 to 10, else null. */
export function minQuantity(description: string | null | undefined): number | null {
  const m = (description || '').match(/(minimum|at least|min\.?\s*(qty|quantity))\D{0,20}(\d{1,3})/i)
  const n = m ? Number(m[3]) : NaN
  return n >= 2 && n <= 10 ? n : null
}
