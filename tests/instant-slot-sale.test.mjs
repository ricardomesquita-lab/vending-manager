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

test('direct sale guards repeat submissions and uses only the existing atomic slot sale operation', async () => {
  const component = await load('../src/features/machines/machine-slot-map.tsx');
  const action = await load('../src/features/machines/actions.ts');
  assert.match(component, /if \(saleBusy\.current \|\| salePending/);
  assert.match(component, /saleBusy\.current = true;[\s\S]+await registerMachineSlotSale\(formData\)[\s\S]+finally \{\s*saleBusy\.current = false/);
  assert.match(component, /disabled=\{!slot \|\| salePending/);
  assert.match(component, /if \(slot\.quantity < 1\)/);
  const sale = component.slice(component.indexOf("function sellOne"), component.indexOf("function replenishOne"));
  assert.doesNotMatch(sale, /warehouseQuantity|stockUnavailable|replenishMachineSlot/);
  assert.match(component, /if \(result\) fail\(result\)/);
  assert.match(action, /rpc\("register_machine_slot_sale"/);
  assert.match(action, /revalidatePath\("\/replenishments"\)/);
});

test('replenishment is a separate one-unit tap; edit remains independently accessible', async () => {
  const component = await load('../src/features/machines/machine-slot-map.tsx');
  const action = await load('../src/features/machines/actions.ts');
  const restock = component.slice(component.indexOf("function replenishOne"), component.indexOf("function tapSlot"));
  assert.match(restock, /if \(slot\.quantity >= slot\.capacity\)/);
  assert.match(restock, /if \(available < 1\)/);
  assert.match(restock, /formData\.set\("quantity", "1"\)/);
  assert.match(restock, /await replenishMachineSlot\(formData\)/);
  assert.match(restock, /restockBusy\.current = true;[\s\S]+finally \{\s*restockBusy\.current = false/);
  assert.match(action, /rpc\("replenish_machine_slot"/);
  assert.match(component, /if \(slot\.product_id && slot\.product\?\.active\) \{\s*replenishOne\(slot\);\s*return;/);
  assert.match(component, /slot\.quantity < slot\.capacity/);
  assert.match(component, /needsRefill \? "bg-orange-100 text-orange-800"/);
  assert.match(component, /aria-label=\{`Editar posição \$\{code\}`\}/);
});
