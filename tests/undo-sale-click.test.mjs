import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const load = path => readFile(new URL(path, import.meta.url), 'utf8');

test('undo targets the latest confirmed one-unit sale, never the entire grouped history or a multi-product click', async () => {
  const history = await load('../src/features/replenishments/recent-history.ts');
  assert.match(history, /array_agg\(s\.id order by s\.created_at desc, s\.id desc\) filter/);
  assert.match(history, /s\.status = 'confirmed' and l\.quantity = 1 and l\.machine_slot_id is not null/);
  assert.match(history, /not exists \(select 1 from public\.sale_lines other where other\.sale_id = s\.id and other\.id <> l\.id\)/);
  assert.match(history, /select public\.void_sale\(s\.id, 'Clique por engano'\)/);
  assert.match(history, /where s\.id = \$1::uuid and s\.status = 'confirmed'/);
  assert.match(history, /having count\(\*\) = 1 and sum\(l\.quantity\) = 1 and count\(l\.machine_slot_id\) = 1/);
  const undoSql = history.slice(history.indexOf("export const voidRecentMachineClickSql"));
  assert.doesNotMatch(undoSql, /sale_auto_replenishments/);
});
test('undo control requires confirmation and only one in-flight request, with server-side authorization', async () => {
  const page = await load('../src/app/replenishments/page.tsx');
  const control = await load('../src/features/sales/undo-sale-click-control.tsx');
  const action = await load('../src/features/sales/actions.ts');
  const server = await load('../src/lib/postgres/server.ts');
  assert.match(page, /item\.kind === "sale" && item\.undo_sale_id && profile\?\.role === "administrator"/);
  assert.match(page, /key=\{item\.undo_sale_id\} saleId=\{item\.undo_sale_id\}/);
  assert.match(control, /Anular 1 venda/);
  assert.match(control, /Confirmar anulação/);
  assert.match(control, /if \(busy\.current \|\| done\) return;/);
  assert.match(control, /await undoMachineSaleClick\(saleId\)/);
  assert.match(action, /undoMachineSaleClick[\s\S]+profile\?\.role !== "administrator"[\s\S]+store\.voidRecentMachineClick\(saleId\)/);
  assert.match(server, /execute\(voidRecentMachineClickSql, \[saleId\]\)/);
  assert.match(server, /if \(rows\.length !== 1\)/);
});
