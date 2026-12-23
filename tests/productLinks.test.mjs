import { test } from 'node:test'
import assert from 'node:assert/strict'
import { productLinks, pickMain } from '../lib/scanV2/productLinks.ts'

const O = 'https://bellroy.com'
const page = (body, extra = '') => `<html><header><a href="/products/menu-item">menu</a></header><main>${body}</main><footer><a href="/products/footer-item">f</a></footer>${extra}</html>`

test('unchanged: product links in page order, absolute, no header/footer links', () => {
  const html = page('<a href="/products/a">a</a><a href="https://bellroy.com/products/b?variant=1">b</a><a href="/collections/x/products/c">c</a>')
  assert.deepEqual(productLinks(html, O), [`${O}/products/a`, `${O}/products/b`, `${O}/products/c`])
})

test('unchanged: locale folders, duplicates, other origins, gift cards, max', () => {
  const html = page('<a href="/en-au/products/a">a</a><a href="/products/a">dup</a><a href="https://other.com/products/z">z</a><a href="/products/gift-card">g</a><a href="/products/b">b</a>')
  assert.deepEqual(productLinks(html, O), [`${O}/en-au/products/a`, `${O}/products/a`, `${O}/products/b`])
  const many = page(Array.from({ length: 10 }, (_, i) => `<a href="/products/p${i}">x</a>`).join(''))
  assert.equal(productLinks(many, O).length, 6)
  assert.equal(productLinks(many, O, 2).length, 2)
})

test('bellroy: /products/category/… is not a product', () => {
  const html = page('<a href="/products/category/backpacks">Backpacks</a><a href="/products/category/wallets/">W</a><a href="/products/lite-tech-kit">kit</a>')
  assert.deepEqual(productLinks(html, O), [`${O}/products/lite-tech-kit`])
})

test('a product handle that only starts with "category" still counts', () => {
  assert.deepEqual(productLinks(page('<a href="/products/category-tee">t</a>'), O), [`${O}/products/category-tee`])
})

test('a trailing slash on a product link is accepted and dropped', () => {
  assert.deepEqual(productLinks(page('<a href="/products/a/">a</a>'), O), [`${O}/products/a`])
})

// pickMain: the best seller to scan, skipping add-ons (Ticket 10: sugarshape.de's #1 was a tape measure)
const c = (h, price = null) => ({ url: `https://www.sugarshape.de/products/${h}`, price })

test('sugarshape: the tape measure is skipped, the first bra wins', () => {
  assert.equal(pickMain([c('massband', 5), c('bh-pure-conscious-black', 59.95), c('bustier-freeda-black', 49.95)]), c('bh-pure-conscious-black').url)
})

test('add-on names are skipped without prices too', () => {
  assert.equal(pickMain([c('massband'), c('bh-true-black')]), c('bh-true-black').url)
  assert.equal(pickMain([c('size-guide'), c('gift-wrap'), c('tee')]), c('tee').url)
})

test('much cheaper than the rest is skipped, even with a neutral name', () => {
  assert.equal(pickMain([c('mini', 3), c('a', 40), c('b', 45), c('c', 50)]), c('a').url)
})

test('fewer than 3 known prices: the price rule is off', () => {
  assert.equal(pickMain([c('mini', 3), c('a', 40)]), c('mini').url)
  assert.equal(pickMain([c('mini', 3), c('a'), c('b', 40)]), c('mini').url)
})

test('a free product is dropped, an unknown price is kept', () => {
  assert.equal(pickMain([c('a', 0), c('b', 40), c('c', 45), c('d', 50)]), c('b').url)
  assert.equal(pickMain([c('a', null), c('b', 40), c('c', 45), c('d', 50)]), c('a').url)
})

test('add-on words inside other words are not add-ons', () => {
  assert.equal(pickMain([c('tapered-jeans'), c('bagel-mix')]), c('tapered-jeans').url)
  assert.equal(pickMain([c('spareribs-rub')]), c('spareribs-rub').url)
})

test('all candidates look like add-ons → the first; none → null', () => {
  assert.equal(pickMain([c('massband'), c('size-guide')]), c('massband').url)
  assert.equal(pickMain([]), null)
})

// Ticket 11: theoodie.com builds its grid in JS; the raw HTML only holds template placeholders, which
// were taken for products and scanned as a 404 (https://theoodie.com/products/${pData.handle})
test('theoodie: template placeholders are not products', () => {
  const html = page(
    '<a href="/products/${pData.handle}">x</a><a href="/products/${productHandle}">y</a>' +
    '<a href="/products/{{ product.handle }}">z</a><a href="/products/%7B%7Bhandle%7D%7D">e</a>' +
    '<a href="/products/<%= handle %>">t</a><a href="/products/oodie-e-gift-card">g</a><a href="/products/kuromi-oodie">k</a>',
  )
  assert.deepEqual(productLinks(html, 'https://theoodie.com'), ['https://theoodie.com/products/kuromi-oodie'])
})

test('real handles with accents, dots and underscores still count', () => {
  const html = page('<a href="/products/caf%C3%A9-cr%C3%A8me">a</a><a href="/products/tee_v2.0">b</a>')
  assert.deepEqual(productLinks(html, O), [`${O}/products/caf%C3%A9-cr%C3%A8me`, `${O}/products/tee_v2.0`])
})
