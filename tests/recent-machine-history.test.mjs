import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { recentMachineHistorySql } from '../src/features/replenishments/recent-history.ts';

test('recent history aggregates manual and historical auto-replenished sales by date, machine, product and exact position before limiting', () => {
  assert.match(recentMachineHistorySql, /from public\.sales s\s+join public\.sale_lines l on l\.sale_id = s\.id\s+left join public\.sale_auto_replenishments a on a\.sale_id = s\.id/);
  assert.match(recentMachineHistorySql, /where l\.machine_slot_id is not null or a\.sale_id is not null/);
  assert.match(recentMachineHistorySql, /sum\(l\.quantity\)::integer as quantity/);
  assert.match(recentMachineHistorySql, /group by s\.machine_id, s\.sale_date, s\.created_by, s\.status,\s+l\.product_id, l\.machine_slot_id, separate_sale_id/);
  assert.match(recentMachineHistorySql, /case when s\.status <> 'confirmed' or l\.machine_slot_id is null then s\.id end/);
  assert.match(recentMachineHistorySql, /where not exists \(select 1 from public\.sale_auto_replenishments a where a\.replenishment_id = r\.id\)/);
  assert.match(recentMachineHistorySql, /select \* from history order by created_at desc, id limit 50/);
  assert.doesNotMatch(recentMachineHistorySql, /\b(insert|update|delete|void_sale)\b/i);
});

test('machines page renders grouped quantities, date and position while distinguishing manual replenishments and voids', async () => {
  const page = await readFile(new URL('../src/app/replenishments/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /store\.recentMachineHistory\(\)/);
  assert.match(page, /× \{line\.quantity\}/);
  assert.match(page, /Posição \$\{line\.selection_code\}/);
  assert.match(page, /"Venda registada".*"Venda anulada".*"Reposição"/);
  assert.match(page, /item\.sale_date \? saleDateFormat/);
});
