import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { runInThisContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = await readFile(new URL('../src/features/inventory/inventory-form.tsx', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});
const inventory = {};
runInThisContext('(function(require,exports){' + outputText + '\n})')(
  key => key === 'next/navigation' ? { useRouter: () => ({}) } : key.startsWith('@/') ? {} : require(key), inventory,
);

test('the inventory form starts with a required warehouse reason and exactly three choices', () => {
  const html = renderToStaticMarkup(createElement(inventory.InventoryForm, { products: [], machines: [], isAdmin: true }));
  const select = html.match(/<select name="justification" required=""[^>]*>(.*?)<\/select>/)?.[1];
  assert.ok(select);
  assert.match(select, /^<option value="" disabled="" selected="">Escolher justificação<\/option>/);
  assert.deepEqual([...select.matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)].map(([, value, label]) => [value, label]), [
    ['Stock inicial', 'Stock inicial'],
    ['Atualização por reposição', 'Atualização por reposição'],
    ['Retirada por Data Expirada', 'Retirada por Data Expirada'],
  ]);
});

test('machine counts keep the existing free-text reason field', () => {
  const html = renderToStaticMarkup(createElement(inventory.InventoryJustificationField, { scope: 'machine' }));
  assert.match(html, /<textarea name="justification" required=""/);
  assert.doesNotMatch(html, /<select|Stock inicial/);
});
