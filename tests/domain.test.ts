import { test } from 'node:test';
import assert from 'node:assert/strict';
import { totals, canTransition, orderInput, variantInput } from '../src/domain.js';
test('discount applies before shipping threshold and tax rounds to minor units', () => {
  assert.deepEqual(totals(10000, 1000, { shippingFee: 500, freeShippingThreshold: 10000, taxBasisPoints: 1800 }), { subtotal: 10000, discount: 1000, shipping: 500, tax: 1620, total: 11120 });
});
test('discount cannot make order negative', () => { assert.equal(totals(500, 1000, { shippingFee: 0, freeShippingThreshold: 0, taxBasisPoints: 0 }).total, 0); });
test('cancelled orders cannot restock a second time; shipped orders cannot cancel', () => {
  assert.equal(canTransition('PENDING','CANCELLED'), true);
  assert.equal(canTransition('CANCELLED','CANCELLED'), false);
  assert.equal(canTransition('SHIPPED','CANCELLED'), false);
  assert.equal(canTransition('DELIVERED','PENDING'), false);
});
test('stock and price reject negative numbers', () => { assert.equal(variantInput.safeParse({ sku: 'A', size: 'M', color: 'Red', price: -1, stock: -1 }).success, false); });
test('orders reject duplicate variants and customer supplied prices', () => {
  const address = { name: 'A', email: 'a@example.com', phone: '1234567890', line1: '1 Main', city: 'City', region: 'State', postalCode: '12345', country: 'IN' };
  assert.equal(orderInput.safeParse({ items: [{ variantId: 'v', quantity: 1 }, { variantId: 'v', quantity: 1 }], shippingAddress: address }).success, false);
  assert.equal(orderInput.safeParse({ items: [{ variantId: 'v', quantity: 1, price: 1 }], shippingAddress: address }).success, false);
});

test('18 percent GST adds once to product subtotal and excludes shipping', () => {
 assert.deepEqual(totals(100000, 0, {shippingFee:9900,freeShippingThreshold:350000,taxBasisPoints:1800}), {subtotal:100000,discount:0,shipping:9900,tax:18000,total:127900});
 assert.equal(totals(9999,0,{shippingFee:0,freeShippingThreshold:0,taxBasisPoints:1800}).tax,1800);
});
