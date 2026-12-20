import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readPostgresMigration, schemaSql } from '../scripts/prepare-postgres-schema.mjs';

const load = path => readFile(new URL(path, import.meta.url), 'utf8');

test('schematics and sale estimates both use the same product price, even if it is zero', async () => {
  const page = await load('../src/app/replenishments/page.tsx');
  const map = await load('../src/features/machines/machine-slot-map.tsx');
  assert.doesNotMatch(page, /machine_product_prices|priceOverrides/);
  assert.match(map, /slotSalePrice = .* => slot\.product\?\.sale_price_gross \?\? null/);
  assert.match(map, /unit_price: slotSalePrice\(slot\)/);
  assert.match(map, /const price = slot\?\.product \? slotSalePrice\(slot\) : null/);
});

test('the production and fresh-install migration use base product price without altering old sales', async () => {
  const filename = '202612200002_use_product_sale_price.sql';
  const sql = await readPostgresMigration(filename);
  const init = await load('../scripts/initialize-postgres.mjs');
  assert.ok(schemaSql.includes(sql));
  assert.match(init, /readPostgresMigration\('202612200002_use_product_sale_price\.sql'\)/);
  assert.match(sql, /create or replace function public\.register_sale/);
  assert.match(sql, /select name, sale_price_gross, vat_rate, average_cost_ex_vat[\s\S]+from public\.products/);
  assert.match(sql, /vending_private\.actor_id\(\)/);
  assert.doesNotMatch(sql, /machine_product_prices|update public\.sale_lines|delete from/i);
});
