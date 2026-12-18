import test from 'node:test';
import assert from 'node:assert/strict';
import { saleMargin, suggestedSalePrice } from '../src/features/products/sale-margin.mjs';

test('unit margin is gross sale price minus gross purchase price, without a deposit', () => {
  assert.deepEqual(saleMargin('2.40', '23', '1'), {grossPurchase: 1.23, grossSale: 2.4, perUnit: 1.17, fraction: 0.4875});
  assert.deepEqual(saleMargin('1.23', '23', '0.75'), {grossPurchase: 0.9225, grossSale: 1.23, perUnit: 0.3075, fraction: 0.25});
  assert.deepEqual(saleMargin('1.00', '6', '0.50'), {grossPurchase: 0.53, grossSale: 1, perUnit: 0.47, fraction: 0.47});
});
test('unit margin handles losses, zero prices and incomplete input', () => {
  assert.deepEqual(saleMargin(1, 0, 1.2), {grossPurchase: 1.2, grossSale: 1, perUnit: -0.2, fraction: -0.2});
  assert.deepEqual(saleMargin(0, 23, 0.8), {grossPurchase: 0.984, grossSale: 0, perUnit: -0.984, fraction: null});
  for (const args of [['', '23', '0.8'], [1, '', 0.8], [1, 23, ''], [1, 101, 0], [1, 23, -1]]) {
    assert.equal(saleMargin(...args), null);
  }
});
test('suggested sale price uses unit cost before VAT, times 2.4, rounded to cents', () => {
  assert.equal(suggestedSalePrice('1.00'), 2.4);
  assert.equal(suggestedSalePrice('0.7351'), 1.76);
  assert.equal(suggestedSalePrice('1.0063'), 2.42);
  assert.equal(suggestedSalePrice(0), 0);
  assert.equal(suggestedSalePrice(''), null);
});
