import test from 'node:test';
import assert from 'node:assert/strict';
import { saleMargin } from '../src/features/products/sale-margin.mjs';

test('unit margin excludes VAT and is measured against net sale value', () => {
  assert.deepEqual(saleMargin('1.23', '23', '0.75'), {netSale: 1, perUnit: 0.25, fraction: 0.25});
  assert.deepEqual(saleMargin('1.23', '23', '0.7351'), {netSale: 1, perUnit: 0.2649, fraction: 0.2649});
  assert.deepEqual(saleMargin('1.00', '6', '0.56'), {netSale: 0.94, perUnit: 0.38, fraction: 38/94});
});
test('unit margin handles losses, zero prices and incomplete input', () => {
  assert.deepEqual(saleMargin(1, 0, 1.2), {netSale: 1, perUnit: -0.2, fraction: -0.2});
  assert.deepEqual(saleMargin(0, 23, 0.8), {netSale: 0, perUnit: -0.8, fraction: null});
  for (const args of [['', '23', '0.8'], [1, '', 0.8], [1, 23, ''], [1, 101, 0], [1, 23, -1]]) {
    assert.equal(saleMargin(...args), null);
  }
});
