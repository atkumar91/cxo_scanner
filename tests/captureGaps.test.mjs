import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addNote, captureGaps, captureSummary, gapSentence } from '../lib/scanV2/captureGaps.ts'

const full = { cartView: {}, mobileCartView: {}, checkout: [{}], mobileCheckout: [{}], cartTest: 'one item added, cart now holds 1' }
const noCheckout = (checkoutNote) => ({ ...full, checkout: [], mobileCheckout: [], checkoutNote })
const noCart = (cartTest) => ({ ...full, cartTest, cartView: undefined, mobileCartView: undefined, cartPage: [], mobileCartPage: [] })
const code = (ev, area, device = 'desktop') => captureGaps(ev).find((g) => g.area === area && g.device === device)?.code

test('no gaps when every picture is there', () => {
  assert.deepEqual(captureGaps(full), [])
})

test('a cart page counts as a cart picture', () => {
  assert.deepEqual(captureGaps({ ...full, cartView: undefined, cartPage: [{}] }), [])
})

test('checkout notes map to one code each', () => {
  const cases = [
    ['remote browser: no checkout form found (/password); page says: Enter store using password', 'password'],
    ['remote browser: the checkout refused our automated visit (bot check or error page); page says: x', 'blocked'],
    ['our browser: the checkout refused our automated visit (bot check or error page); page says: x', 'blocked'],
    ['remote browser: remote browser unavailable (500)', 'remote_down'],
    ['remote browser: remote browser did not connect', 'remote_down'],
    ['remote browser: took too long', 'timeout'],
    ['our browser: checkout did not load', 'timeout'],
    ['remote browser: no checkout form found (/checkouts/cn/abc); page says: x', 'no_form'],
    ['remote browser: cart empty, checkout not opened', 'not_run'],
    [undefined, 'not_run'],
    ['remote checkout failed', 'other'],
  ]
  for (const [note, want] of cases) assert.equal(code(noCheckout(note), 'checkout'), want, String(note))
})

test('cart notes map to one code each', () => {
  const cases = [
    ['add-to-cart button stays disabled (option needed)', 'option_needed'],
    ['no add-to-cart button found', 'no_add_button'],
    ['clicked add to cart, nothing changed', 'add_refused'],
    ['add to cart refused (422)', 'add_refused'],
    ["add to cart refused (422: The product 'X' is already sold out.)", 'sold_out'],
    ['add to cart refused (all products sold out)', 'sold_out'],
    ['not a Shopify product endpoint (404, page: X)', 'not_shopify'],
    ['one item added, cart now holds 1', 'cart_not_opened'],
  ]
  for (const [note, want] of cases) {
    assert.equal(code(noCart(note), 'cart'), want, note)
    assert.equal(code(noCart(note), 'cart', 'mobile'), want, `mobile: ${note}`)
  }
})

test('mobile checkout missing while desktop has it', () => {
  assert.deepEqual(captureGaps({ ...full, mobileCheckout: [] }), [{ area: 'checkout', device: 'mobile', code: 'other', note: 'mobile checkout not captured' }])
})

test('both checkouts missing give two gaps with the same code', () => {
  const gaps = captureGaps(noCheckout('remote browser: took too long')).filter((g) => g.area === 'checkout')
  assert.deepEqual(gaps.map((g) => [g.device, g.code]), [['desktop', 'timeout'], ['mobile', 'timeout']])
})

test('the gap keeps the raw note for us', () => {
  assert.equal(captureGaps(noCheckout('remote browser: took too long'))[0].note, 'remote browser: took too long')
})

test('customer sentence names the area and never the raw note', () => {
  const s = gapSentence('blocked', 'checkout')
  assert.match(s, /checkout/)
  assert.doesNotMatch(s, /remote browser/)
  assert.match(gapSentence('blocked', 'cart'), /cart/)
  assert.doesNotMatch(gapSentence('blocked', 'cart'), /checkout/)
})

test('capture summary: booleans, counts, notes and gaps, never images', () => {
  const ev = { ...full, cartPage: [{}, {}], mobileCartPage: undefined, checkout: [{}, {}], mobileCheckout: [], cartKind: 'drawer', checkoutNote: undefined, checkoutShippingNote: 'shipping methods did not appear for the test address' }
  const s = captureSummary(ev)
  assert.deepEqual(s, {
    cartView: true, mobileCartView: true, cartPage: 2, mobileCartPage: 0, checkout: 2, mobileCheckout: 0,
    cartKind: 'drawer', cart: 'one item added, cart now holds 1', checkoutNote: undefined,
    checkoutShippingNote: 'shipping methods did not appear for the test address',
    cartPageNote: undefined, mobileCartPageNote: undefined, mobileCheckoutNote: undefined,
    captureGaps: [{ area: 'checkout', device: 'mobile', code: 'other', note: 'mobile checkout not captured' }],
  })
})

test('add-to-cart notes keep the "one item" prefix the capture relies on', () => {
  assert.equal(addNote({ ok: true, count: 1 }), 'one item added, cart now holds 1')
  assert.equal(addNote({ ok: true, count: 1, fallback: true }), 'one item added (another product: the one scanned is sold out), cart now holds 1')
  assert.equal(addNote({ ok: true, count: 2, quantity: 2 }), "one item added (quantity 2: the store's minimum), cart now holds 2")
})

test('refused adds carry Shopify\'s reason, and it classifies', () => {
  const sold = addNote({ ok: false, status: 422, description: "The product 'X' is already sold out." })
  assert.equal(sold, "add to cart refused (422: The product 'X' is already sold out.)")
  assert.equal(code(noCart(sold), 'cart'), 'sold_out')
  assert.equal(addNote({ ok: false, status: 422 }), 'add to cart refused (422)')
  assert.equal(code(noCart(addNote({ ok: false, status: 422, description: 'The minimum quantity is 20' })), 'cart'), 'add_refused')
  assert.equal(addNote({ ok: false, allSoldOut: true }), 'add to cart refused (all products sold out)')
  assert.equal(code(noCart(addNote({ ok: false, allSoldOut: true })), 'cart'), 'sold_out')
})

test('item in the cart, no drawer: the /cart page reason decides the cart code (rothys.com, 15 Dec)', () => {
  const ev = (cartPageNote, mobileCartPageNote) => ({ ...noCart('one item added, cart now holds 1'), cartPageNote, mobileCartPageNote })
  assert.equal(code(ev('cart page refused our automated visit (429 too many requests)'), 'cart'), 'blocked')
  assert.equal(code(ev('cart page: bot check'), 'cart'), 'blocked')
  assert.equal(code(ev('cart page did not load'), 'cart'), 'timeout')
  // a redirect or a 404 means the store has no cart page: the drawer did not open, that is the reason
  assert.equal(code(ev('no cart page (/cart goes to /)'), 'cart'), 'cart_not_opened')
  assert.equal(code(ev('no cart page (/cart answered 404)'), 'cart'), 'cart_not_opened')
  assert.equal(code(ev(undefined), 'cart'), 'cart_not_opened')
  // each device has its own reason
  assert.equal(code(ev(undefined, 'cart page: bot check'), 'cart', 'mobile'), 'blocked')
  assert.match(captureGaps(ev('cart page did not load')).find((g) => g.area === 'cart').note, /one item added.*; cart page did not load/)
})

test('mobile checkout keeps its own reason when desktop got in', () => {
  const ev = (mobileCheckoutNote) => ({ ...full, mobileCheckout: [], mobileCheckoutNote })
  assert.equal(code(ev('remote browser: took too long (time limit reached before the mobile checkout)'), 'checkout', 'mobile'), 'timeout')
  assert.equal(code(ev('our browser: bot check on the checkout'), 'checkout', 'mobile'), 'blocked')
  assert.equal(code(ev(undefined), 'checkout', 'mobile'), 'other')
})

test('checkout skipped because the order guard did not start: its own reason, never a picture', () => {
  assert.equal(code(noCheckout('order guard could not start, checkout skipped'), 'checkout'), 'guard_off')
  assert.equal(code(noCheckout('remote browser: order guard could not start, checkout skipped'), 'checkout'), 'guard_off')
  assert.match(gapSentence('guard_off', 'checkout'), /could not open checkout/)
})

test('a mobile visit that timed out is coded timeout, not other (deferred minor, 14 Dec review)', () => {
  const full = { cartTest: 'one item added, cart now holds 1', cartView: {}, mobileCartView: {}, checkout: [{}], mobileCheckout: [{}] }
  const g = captureGaps({ ...full, mobileCheckout: [], mobileCheckoutNote: 'our browser: mobile visit took too long' })
  assert.deepEqual(g.map((x) => [x.device, x.code]), [['mobile', 'timeout']])
  for (const note of ['Navigation timeout of 30000 ms exceeded', 'our browser: TimeoutError: waiting for selector', 'request timed out'])
    assert.equal(captureGaps({ ...full, mobileCheckout: [], mobileCheckoutNote: note })[0].code, 'timeout', note)
})

test('the note keeps "another product" when that product also needed the minimum quantity', () => {
  const n = addNote({ ok: true, count: 2, fallback: true, quantity: 2 })
  assert.ok(n.startsWith('one item added'), n)
  assert.match(n, /another product/)
  assert.match(n, /quantity 2/)
})
