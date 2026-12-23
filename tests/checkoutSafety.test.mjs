import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CHECKOUT_FIELDS, isSafeCheckoutField, isSafeProductField, isOrderOrPaymentRequest, AGE_QUESTION, AGE_YES, minQuantity, pickAgeYes, GUARD_URL_PATTERNS, matchesGuardPattern } from '../lib/scanV2/checkoutSafety.ts'

test('only the five address fields may be filled in checkout', () => {
  assert.deepEqual([...CHECKOUT_FIELDS], ['countryCode', 'zone', 'address1', 'postalCode', 'city'])
  for (const name of CHECKOUT_FIELDS) assert.equal(isSafeCheckoutField({ name }), true, name)
})

test('contact, name, card and unknown checkout fields are refused', () => {
  for (const f of [{ name: 'email' }, { name: 'phone' }, { name: 'firstName' }, { name: 'lastName' }, { name: 'cardnumber' }, { name: 'address1', autocomplete: 'email' }, { name: 'address1', type: 'tel' }, { name: 'x' }, {}])
    assert.equal(isSafeCheckoutField(f), false, JSON.stringify(f))
})

test('product personalisation fields may get "Test"', () => {
  assert.equal(isSafeProductField({ name: 'properties[Engraving]', type: 'text', tag: 'input' }), true)
  assert.equal(isSafeProductField({ name: 'properties[Message]', tag: 'textarea' }), true)
})

test('email, phone and contact fields in a product form are never filled', () => {
  for (const f of [{ name: 'email', type: 'email', tag: 'input' }, { name: 'contact[email]', type: 'text', tag: 'input' }, { name: 'properties[Phone]', type: 'tel', tag: 'input' }, { name: 'properties[Name]', type: 'text', tag: 'input', autocomplete: 'name' }, { name: 'quantity', type: 'number', tag: 'input' }, { name: 'properties[Size]', tag: 'select' }])
    assert.equal(isSafeProductField(f), false, JSON.stringify(f))
})

test('a field whose id, placeholder, aria-label or label says email or phone is never filled, whatever its name', () => {
  for (const f of [
    { name: 'properties[_field1]', type: 'text', tag: 'input', id: 'recipient-email' },
    { name: 'properties[Recipient]', type: 'text', tag: 'input', placeholder: 'Recipient e-mail address' },
    { name: 'properties[_r]', type: 'text', tag: 'input', ariaLabel: 'Phone number for delivery' },
    { name: 'properties[Gift]', tag: 'textarea', label: "Send to this email" },
    { name: 'properties[x]', type: 'text', tag: 'input', label: 'Adresse courriel' },
    { name: 'properties[x]', type: 'text', tag: 'input', placeholder: 'Telefonnummer' },
  ])
    assert.equal(isSafeProductField(f), false, JSON.stringify(f))
  // an engraving field still gets "Test" when nothing about it says contact data
  assert.equal(isSafeProductField({ name: 'properties[Engraving]', type: 'text', tag: 'input', id: 'engraving-1', placeholder: 'Up to 12 letters', label: 'Engraving' }), true)
})

const shop = 'https://store.example.com'
test('order and payment requests are aborted', () => {
  assert.equal(isOrderOrPaymentRequest({ url: `${shop}/checkouts/unstable/graphql?operationName=SubmitForCompletion`, method: 'POST', postData: '{"operationName":"SubmitForCompletion"}' }), true)
  assert.equal(isOrderOrPaymentRequest({ url: `${shop}/checkouts/unstable/graphql`, method: 'POST', postData: '{"query":"mutation SubmitForCompletion($input: NegotiationInput!) { submitForCompletion(input: $input) { id } }"}' }), true)
  assert.equal(isOrderOrPaymentRequest({ url: 'https://deposit.us.shopifycs.com/sessions', method: 'POST' }), true)
  assert.equal(isOrderOrPaymentRequest({ url: 'https://checkout.pci.shopifyinc.com/sessions', method: 'POST' }), true)
  assert.equal(isOrderOrPaymentRequest({ url: `${shop}/checkouts/abc?previous_step=payment_method`, method: 'POST' }), true)
  assert.equal(isOrderOrPaymentRequest({ url: `${shop}/checkouts/abc?step=payment_method`, method: 'POST' }), true)
  assert.equal(isOrderOrPaymentRequest({ url: `${shop}/checkouts/abc/processing`, method: 'POST' }), true)
})

test('what the checkout screenshots need is never aborted', () => {
  assert.equal(isOrderOrPaymentRequest({ url: 'https://checkout.pci.shopifyinc.com/build/a1/card-fields.html', method: 'GET' }), false)
  assert.equal(isOrderOrPaymentRequest({ url: `${shop}/checkouts/cn/abc`, method: 'GET' }), false)
  assert.equal(isOrderOrPaymentRequest({ url: `${shop}/checkouts/unstable/graphql?operationName=Proposal`, method: 'POST', postData: '{"operationName":"Proposal"}' }), false)
  assert.equal(isOrderOrPaymentRequest({ url: `${shop}/cart/add.js`, method: 'POST', postData: '{"items":[{"id":1,"quantity":1}]}' }), false)
  assert.equal(isOrderOrPaymentRequest({ url: 'not a url', method: 'POST' }), false)
})

test('age questions are recognised, discount banners are not', () => {
  for (const t of ['Are you over 18?', 'Êtes-vous majeur ? Avez-vous 18 ans', 'Age verification', 'Are you of legal drinking age?', 'Are you at least 21 years old?']) assert.match(t, AGE_QUESTION, t)
  assert.doesNotMatch('Sign up for 18% off', AGE_QUESTION)
})

test('only a short "yes" button confirms the age', () => {
  for (const t of ['Yes', 'Yes, I am 21', 'I am over 18', 'Enter', 'Oui']) assert.match(t, AGE_YES, t)
  for (const t of ['No', 'Enter your email', 'Yes, sign me up for the newsletter and discounts']) assert.doesNotMatch(t, AGE_YES, t)
})

test('minimum quantity is read from the refusal, 2 to 10 only', () => {
  assert.equal(minQuantity('The minimum quantity is 2'), 2)
  assert.equal(minQuantity('You must buy at least 3'), 3)
  assert.equal(minQuantity('Min. qty: 4'), 4)
  assert.equal(minQuantity('minimum 50'), null)
  assert.equal(minQuantity('sold out'), null)
  assert.equal(minQuantity(undefined), null)
})

test('age gate: the yes button of an age question is picked', () => {
  assert.equal(pickAgeYes('Are you over 18? You must be of legal age to enter.', ['No', 'Yes, I am 18+']), 1)
  assert.equal(pickAgeYes('Êtes-vous majeur ?', ['Non', 'Oui']), 1)
})

test('age gate: nothing is clicked on other dialogs or without a yes button', () => {
  assert.equal(pickAgeYes('Get 10% off your first order', ['Yes, sign me up', 'No thanks']), -1)
  assert.equal(pickAgeYes('Are you over 18?', ['No', 'Leave']), -1)
  assert.equal(pickAgeYes('', []), -1)
})

test('a shipping-rates request that only mentions the submit mutation is not aborted', () => {
  const body = JSON.stringify({ operationName: 'Proposal', query: 'query Proposal { session { negotiate { result { ... on NegotiationResultAvailable { checkpointData submitForCompletionHint } } } } }' })
  assert.equal(isOrderOrPaymentRequest({ url: `${shop}/checkouts/unstable/graphql?operationName=Proposal`, method: 'POST', postData: body }), false)
})

test('common age-gate buttons confirm', () => {
  for (const t of ["I'm over 18", "I'm 21+", "Yes, I'm of legal drinking age", 'Yes, I am over 21 years old']) assert.match(t, AGE_YES, t)
})

test('every request the guard blocks is inside the URL patterns Chrome pauses', () => {
  assert.ok(GUARD_URL_PATTERNS.length > 0)
  for (const u of [`${shop}/checkouts/unstable/graphql?operationName=SubmitForCompletion`, 'https://deposit.us.shopifycs.com/sessions', 'https://checkout.pci.shopifyinc.com/sessions', `${shop}/checkouts/abc?previous_step=payment_method`, `${shop}/checkouts/abc/processing`, `${shop}/api/unstable/graphql.json`])
    assert.equal(matchesGuardPattern(u), true, u)
})

test('ordinary page requests are never paused', () => {
  for (const u of ['https://cdn.shopify.com/s/files/1/x.png', `${shop}/cart.js`, 'https://fonts.gstatic.com/s/a.woff2', `${shop}/products/x.js`])
    assert.equal(matchesGuardPattern(u), false, u)
})
