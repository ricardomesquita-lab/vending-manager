import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const load = path => readFile(new URL(path, import.meta.url), 'utf8');

test('sale mode submits exactly one unit on the tapped slot, with no pending basket or validation button', async () => {
  const component = await load('../src/features/machines/machine-slot-map.tsx');
  assert.match(component, /onClick=\{\(\) => tapSlot\(slot\)\}/);
  assert.match(component, /if \(mode === "sale"\) \{\s*sellOne\(slot\);\s*return;/);
  assert.match(component, /formData\.set\("machine_id", machineId\)/);
  assert.match(component, /formData\.set\("sale_date", saleDay\)/);
  assert.match(component, /formData\.set\("request_key", crypto\.randomUUID\(\)\)/);
  assert.match(component, /formData\.set\("lines_json", JSON\.stringify\(\[\{ slot_id: slot\.id, quantity: 1 \}\]\)\)/);
  assert.match(component, /await registerMachineSlotSale\(formData\)/);
  assert.doesNotMatch(component, /Vendas por validar|Validar vendas|lastSaleTap|finishSale|setBasket/);
});

test('direct sale guards repeat submissions and preserves existing atomic sale/replenishment operation', async () => {
  const component = await load('../src/features/machines/machine-slot-map.tsx');
  const action = await load('../src/features/machines/actions.ts');
  assert.match(component, /if \(saleBusy\.current \|\| salePending/);
  assert.match(component, /saleBusy\.current = true;[\s\S]+await registerMachineSlotSale\(formData\)[\s\S]+finally \{\s*saleBusy\.current = false/);
  assert.match(component, /disabled=\{!slot \|\| salePending/);
  assert.match(component, /if \(slot\.quantity < 1\)/);
  assert.match(component, /if \(warehouseQuantity < 1\)/);
  assert.match(component, /if \(result\) fail\(result\)/);
  assert.match(action, /rpc\("register_machine_slot_sale_and_replenish"/);
  assert.match(action, /revalidatePath\("\/replenishments"\)/);
});
