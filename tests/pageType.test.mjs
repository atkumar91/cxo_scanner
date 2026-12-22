import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detectPageTypeFromUrl as t } from '../lib/conversionCheckpoints/pageType.ts'

test('unchanged: homepages', () => {
  assert.equal(t('https://bellroy.com'), 'homepage')
  assert.equal(t('https://bellroy.com/'), 'homepage')
  assert.equal(t('https://store.com/en-us'), 'homepage')
})

test('unchanged: product pages', () => {
  assert.equal(t('https://bellroy.com/products/lite-tech-kit'), 'product')
  assert.equal(t('https://store.com/collections/shoes/products/runner'), 'product')
  assert.equal(t('https://store.com/en-de/products/runner'), 'product')
  assert.equal(t('https://store.com/products/category-tee'), 'product', 'a handle that starts with "category" is still a product')
  assert.equal(t('https://espacemode.be/femme/111278-579067-veste-cuir.html'), 'product')
})

test('unchanged: category pages', () => {
  assert.equal(t('https://store.com/collections/all'), 'category')
  assert.equal(t('https://store.com/collections/products'), 'category')
})

test('bellroy: /products/category/… is a category, not a product', () => {
  assert.equal(t('https://bellroy.com/products/category/backpacks'), 'category')
  assert.equal(t('https://bellroy.com/products/category/backpacks/'), 'category')
  assert.equal(t('https://store.com/products/categories/bags'), 'category')
  assert.equal(t('https://store.com/en-au/products/category/wallets'), 'category')
})
