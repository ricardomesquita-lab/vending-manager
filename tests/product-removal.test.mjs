import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { runInThisContext } from 'node:vm';
import { schemaSql } from '../scripts/prepare-postgres-schema.mjs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
async function load(path, mocks = {}) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const result = {};
  runInThisContext('(function(require,exports){' + outputText + '\n})')(
    key => key in mocks ? mocks[key] : require(key), result,
  );
  return result;
}

test('the red removal button has a separate confirmation and cancel state', async () => {
  const display = async confirm => {
    let stateIndex = 0;
    const { ProductRemovalControl } = await load('../src/features/products/product-removal-control.tsx', {
      '@/features/products/actions': {},
      react: { useState: initial => [stateIndex++ === 0 ? confirm : initial, () => {}] },
    });
    return renderToStaticMarkup(createElement(ProductRemovalControl, { id: 'test', name: 'Sumo' }));
  };
  const button = await display(false);
  assert.match(button, /type="button" class="[^"]*bg-red-700[^"]*">Eliminar produto/);
  assert.doesNotMatch(button, /Confirmar eliminação/);
  const confirm = await display(true);
  assert.match(confirm, /Eliminar «Sumo» do catálogo/);
  assert.match(confirm, /Confirmar eliminação/);
  assert.match(confirm, /Cancelar/);
});

test('only an administrator can remove or restore a product, and stock and slots have specific errors', async () => {
  const calls = [];
  let role = 'operator';
  let outcome = 'ok';
  const id = '00000000-0000-4000-8000-000000000033';
  const { setProductRemoved } = await load('../src/features/products/actions.ts', {
    'next/cache': { revalidatePath() {} },
    '@/lib/postgres/server': { createClient: async () => ({
      auth: { getUser: async () => ({ data: { user: { id: 'owner' } } }) },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role } }) }) }) }),
      rpc: async (method, params) => { calls.push([method, params]); return { data: outcome }; },
    }) },
  });
  assert.match(await setProductRemoved(id, true), /administrador/);
  assert.equal(calls.length, 0);
  role = 'administrator';
  assert.match(await setProductRemoved('invalid', true), /inválido/);
  assert.equal(calls.length, 0);
  outcome = 'stock';
  assert.match(await setProductRemoved(id, true), /Ainda há stock/);
  outcome = 'slot';
  assert.match(await setProductRemoved(id, true), /posições das máquinas/);
  outcome = 'ok';
  assert.equal(await setProductRemoved(id, false), null);
  assert.deepEqual(calls.at(-1), ['set_product_removed', { p_product_id: id, p_remove: false }]);
});

test('removal is additive and only updates the product record; editing refuses removed rows', async () => {
  assert.match(schemaSql, /alter table public\.products add column if not exists removed_at timestamptz/);
  const migration = await readFile(new URL('../supabase/migrations/202612190001_product_removal.sql', import.meta.url), 'utf8');
  assert.match(migration, /removed_at = now\(\), active = false/);
  assert.doesNotMatch(migration, /\bdelete\s+from\b/i);
  const { SqlQuery } = await load('../src/lib/postgres/query.ts');
  const result = new SqlQuery('products').update({ active: true }).eq('id', 'test').isNull('removed_at').build();
  assert.match(result.text, /source\."removed_at" is null/);
  assert.deepEqual(result.parameters, ['test', true]);
});
