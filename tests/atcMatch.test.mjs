import { test } from 'node:test'
import assert from 'node:assert/strict'
import { namesProduct } from '../lib/scanV2/atcMatch.ts'

test('a drawer listing the product names it', () => {
  assert.ok(namesProduct('1 Your shopping cart Venture Ready Sling 4L Color:Black Finish:Baida Nylon Size:', 'Venture Ready Sling 4L'))
  assert.ok(namesProduct('Added to your cart: AWAKE – Arbequina Olive Oil  $40', 'Awake'))
})

test('an empty drawer or a menu does not name the product (Brightland, Bellroy, 15 Dec)', () => {
  assert.equal(namesProduct('Your Cart ( 0 ) Close Your cart is empty. SHOP BEST SELLERS THE HOLIDAY COLLECTI', 'Awake'), false)
  assert.equal(namesProduct('ShopBags & LuggageCrossbody Bags NEW US$99 Size: Material & color: Recycled fabr', 'Venture Ready Sling 4L'), false)
})

test('accents, punctuation and case do not matter; one stray word is not enough', () => {
  assert.ok(namesProduct('PANIER · Crème Hydratante Intense (50 ml)', 'Crème hydratante intense'))
  assert.equal(namesProduct('Shop the ready-to-wear collection', 'Venture Ready Sling 4L'), false)
  assert.equal(namesProduct('anything', ''), false)
})

test('a headless store whose page title names another size still matches (Bellroy 2.5L page, 4L in the cart)', () => {
  assert.ok(namesProduct('1 Your shopping cart Venture Ready Sling 4L Color:Black Qty: 1', 'Venture Ready Sling 2.5L'))
  assert.equal(namesProduct('ShopBags & LuggageCrossbody Bags NEW US$99 Size: Material & color', 'Venture Ready Sling 2.5L'), false)
})
