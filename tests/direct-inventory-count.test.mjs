import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInThisContext } from 'node:vm';
import ts from 'typescript';

const source = await readFile(new URL('../src/features/inventory/actions.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });

function actionFor(role, calls = [], error = null) {
  const store = {
    auth: { getUser: async () => ({ data: { user: { id: 'user' } } }) },
    from: () => ({ select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: { role } }) }),
    confirmInventoryCount: async (values) => { calls.push(['direct', values]); return { error }; },
    rpc: async (name, values) => { calls.push([name, values]); return { error: null }; },
  };
  const exports = {};
  const deps = { 'next/cache': { revalidatePath() {} }, '@/lib/postgres/server': { createClient: async () => store } };
  runInThisContext('(function(require,exports){' + outputText + '\n})')(key => deps[key], exports);
  return exports;
}

const lines = [{ product_id: 'p1', quantity_counted: 9 }, { product_id: 'p2', quantity_counted: 9 }];
const form = () => {
  const data = new FormData();
  data.set('scope', 'warehouse');
  data.set('justification', 'Stock inicial');
  data.set('lines_json', JSON.stringify(lines));
  return data;
};

test('the owner applies the count with one atomic call and no separate approval', async () => {
  const calls = [];
  assert.equal(await actionFor('administrator', calls).registerInventoryCount(form()), null);
  assert.deepEqual(calls, [['direct', { scope: 'warehouse', machineId: null, justification: 'Stock inicial', lines }]]);
});

test('operator permissions are not elevated and admin errors do not fall back to a duplicate count', async () => {
  const calls = [];
  assert.equal(await actionFor('operator', calls).registerInventoryCount(form()), null);
  assert.equal(calls[0][0], 'record_inventory_count');
  const failed = [];
  assert.match(await actionFor('administrator', failed, { code: '40001' }).registerInventoryCount(form()), /não foi confirmado/);
  assert.deepEqual(failed.map(([name]) => name), ['direct']);
});
