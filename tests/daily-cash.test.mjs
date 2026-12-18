import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dailyCash } from '../src/features/cash/daily-cash.mjs';

test('daily Vendas combines both withdrawal types and keeps change separate', () => {
  assert.deepEqual(dailyCash([
    {operation_date:'2026-12-17',operation_type:'collection',amount:'12.45'},
    {operation_date:'2026-12-17',operation_type:'withdrawal',amount:'2.25'},
    {operation_date:'2026-12-17',operation_type:'float_reinforcement',amount:'5.00'},
    {operation_date:'2026-12-18',operation_type:'withdrawal',amount:'3.50'},
    {operation_date:'2026-12-18',operation_type:'sale',amount:'123.00'}
  ]), [
    {day:'2026-12-18',withdrawn:350,replenished:0},
    {day:'2026-12-17',withdrawn:1470,replenished:500}
  ]);
});
test('warehouse minimum remains and product actions do not overwrite old machine minimums', async () => {
  const sources = await Promise.all(['product-form.tsx','actions.ts'].map(name=>readFile(new URL('../src/features/products/'+name,import.meta.url),'utf8')));
  for (const source of sources) {
    assert.match(source,/warehouse_minimum/);
    assert.doesNotMatch(source,/machine_minimum/);
  }
  const nav = await readFile(new URL('../src/components/phase-two-nav.tsx',import.meta.url),'utf8');
  assert.match(nav,/\["\/sales", "Vendas"\]/);
  assert.doesNotMatch(nav,/Compras|Histórico de vendas/);
});
