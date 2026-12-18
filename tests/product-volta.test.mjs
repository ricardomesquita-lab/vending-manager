import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { runInThisContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import * as margin from '../src/features/products/sale-margin.mjs';
import * as volta from '../src/features/products/volta.mjs';
import { schemaSql } from '../scripts/prepare-postgres-schema.mjs';

const require = createRequire(import.meta.url);
async function load(path, mocks) {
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

test('VOLTA adds exactly ten cents per unit without rounding the base cost to cents', () => {
  assert.equal(volta.VOLTA_DEPOSIT, 0.10);
  assert.equal(volta.purchaseCostWithVolta('0.7351', true), 0.8351);
  assert.equal(volta.purchaseCostWithVolta('0.7351', false), 0.7351);
  assert.equal(volta.purchaseCostWithVolta('0.00', true), 0.1);
});

test('the product form shows a saved VOLTA selection and a separate total', async () => {
  const { ProductForm } = await load('../src/features/products/product-form.tsx', {
    '@/features/products/volta.mjs': volta,
    '@/features/products/sale-margin.mjs': margin,
    '@/components/product-thumbnail': { ProductThumbnail: () => null },
    '@/features/products/actions': {},
  });
  const categories = [{ id: 'bebidas', name: 'Bebidas' }];
  const product = { id: 'agua', name: 'Água', category_id: 'bebidas', vat_rate: 23, sale_price_gross: 1.23, average_cost_ex_vat: 0.75, warehouse_minimum: 5, active: true };
  const display = props => renderToStaticMarkup(createElement(ProductForm, { categories, suppliers: [], ...props }));
  assert.match(display({}), /name="has_volta" value="off"/);
  assert.match(display({}), /Preenche os preços e o IVA para ver a margem/);
  assert.doesNotMatch(display({ product }), /Custo sem IVA \+ depósito/);
  const marked = display({ product: { ...product, has_volta: true } });
  assert.match(marked, /type="checkbox"[^>]*checked=""[^>]*\/>Embalagem com sistema VOLTA/);
  assert.match(marked, /name="has_volta" value="on"/);
  assert.match(marked, /Preço de compra sem IVA/);
  assert.match(marked, /name="average_cost_ex_vat" value="0.75"/);
  assert.match(marked, /Depósito por embalagem: \+0,10\s*€/);
  assert.match(marked, /Custo sem IVA \+ depósito: 0,85\s*€/);
  for (const html of [marked, display({ product })]) {
    assert.match(html, /Margem de venda por unidade com IVA/);
    assert.match(html, /0,3075\s*€ · 25\s*%/);
    assert.match(html, /compra com IVA \(0,9225\s*€\)/);
    assert.match(html, /Preço de venda sugerido<\/p><div[^>]*><p[^>]*>1,80\s*€/);
    assert.match(html, /name="sale_price_gross" value="1.23"/);
  }
  assert.match(display({ product: { ...product, average_cost_ex_vat: 1.1 } }), /-0,123\s*€ · -10\s*%/);
});

test('create and edit persist the selection, without folding the deposit into product prices', async () => {
  const writes = [];
  const query = {
    select() { return this; },
    eq() { return this; },
    maybeSingle: async () => ({ data: { role: 'administrator' } }),
    insert(data) { writes.push(data); return this; },
    update(data) { writes.push(data); return this; },
    withImage: async () => ({ error: null }),
  };
  const { createProduct, updateProduct } = await load('../src/features/products/actions.ts', {
    'next/cache': { revalidatePath() {} },
    '@/lib/postgres/server': { createClient: async () => ({
      auth: { getUser: async () => ({ data: { user: { id: 'admin' } } }) },
      from: () => query,
    }) },
  });
  const form = new FormData();
  for (const [k,v] of Object.entries({ name: 'Água', category_id: 'bebidas', sale_price_gross: '1.20', average_cost_ex_vat: '0.75', vat_rate: '23', warehouse_minimum: '5' })) form.set(k,v);
  form.set('has_volta', 'on');
  assert.equal(await createProduct(form), null);
  assert.equal(writes[0].has_volta, true);
  assert.equal(writes[0].average_cost_ex_vat, 0.75);
  assert.equal(writes[0].sale_price_gross, 1.20);
  form.set('average_cost_ex_vat', '0,8241');
  form.set('preferred_supplier_id', 'novo-fornecedor');
  assert.equal(await updateProduct('agua', form), null);
  assert.equal(writes[1].has_volta, true);
  assert.equal(writes[1].average_cost_ex_vat, 0.8241);
  assert.equal(writes[1].preferred_supplier_id, 'novo-fornecedor');
  assert.equal(writes[1].sale_price_gross, 1.20);
  form.set('has_volta', 'off');
  assert.equal(await updateProduct('agua', form), null);
  assert.equal(writes[2].has_volta, false);
  form.delete('has_volta');
  form.delete('average_cost_ex_vat');
  assert.equal(await updateProduct('agua', form), null);
  assert.ok(!('has_volta' in writes[3]));
  assert.ok(!('average_cost_ex_vat' in writes[3]));
  for (const invalid of ['', '-1', '0.12345', '100000000', 'foo']) {
    form.set('average_cost_ex_vat', invalid);
    assert.match(await updateProduct('agua', form), /preço de compra válido/);
  }
  assert.equal(writes.length, 4);
  form.set('average_cost_ex_vat', '0');
  assert.equal(await updateProduct('agua', form), null);
  assert.equal(writes[4].average_cost_ex_vat, 0);
});

test('new and existing installations use the same additive default-off migration', async () => {
  const pattern = /alter table public\.products\s+add column if not exists has_volta boolean not null default false/;
  assert.match(schemaSql, pattern);
  const upgrade = await readFile(new URL('../scripts/initialize-postgres.mjs', import.meta.url), 'utf8');
  assert.match(upgrade, /if \(!present\)[\s\S]*202612180001_product_volta\.sql/);
});
