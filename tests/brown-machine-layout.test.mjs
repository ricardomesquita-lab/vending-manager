import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('the brown machine displays positions 21 through 28 in its second row', () => {
  const component = readFileSync(new URL('../src/features/machines/machine-slot-map.tsx', import.meta.url), 'utf8');
  const layout = JSON.parse(component.match(/^  M2: (\[.*\]),$/m)[1]);
  assert.deepEqual(layout[1], ['21', '22', '23', '24', '25', '26', '27', '28']);
  assert.equal(layout.flat().filter((code) => code === '28').length, 1);
});

test('existing installations also receive the brown machine slot migration', () => {
  const initializer = readFileSync(new URL('../scripts/initialize-postgres.mjs', import.meta.url), 'utf8');
  const migration = '202612190002_brown_machine_slot_28.sql';
  assert.ok(initializer.includes(migration));
  const sql = readFileSync(new URL(`../supabase/migrations/${migration}`, import.meta.url), 'utf8');
  assert.match(sql, /select id, '28'\s+from public\.machines\s+where code = 'M2'/i);
  assert.match(sql, /on conflict \(machine_id, selection_code\) do nothing/i);
});

test('position 27 is reactivated in the existing brown machine without overwriting slot data', () => {
  const name = '202612190003_reactivate_brown_machine_slot_27.sql';
  const initializer = readFileSync(new URL('../scripts/initialize-postgres.mjs', import.meta.url), 'utf8');
  assert.ok(initializer.includes(name));
  const sql = readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');
  assert.match(sql, /select id, '27', true\s+from public\.machines\s+where code = 'M2'/i);
  assert.match(sql, /on conflict \(machine_id, selection_code\) do update\s+set active = excluded\.active, updated_at = now\(\)\s+where not slot\.active;/i);
});
