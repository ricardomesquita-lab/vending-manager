import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInThisContext } from 'node:vm';
import ts from 'typescript';

const source = await readFile(new URL('../src/features/products/price-history-actions.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
const target = '10000000-0000-4000-8000-000000000001';
const other = '10000000-0000-4000-8000-000000000002';
const rows = [
  { product_id: target, id: 'base', sale_price_gross: '1.45', changed_at: '2026-12-19T13:00:00Z', machine_id: null, machines: [] },
  { product_id: other, id: 'other', sale_price_gross: '2', changed_at: '2026-12-20T13:00:00Z', machine_id: null, machines: [] },
  { product_id: target, id: 'machine', sale_price_gross: '1.60', changed_at: '2026-12-20T00:00:00Z', machine_id: 'm', machines: [{ name: 'Máquina Castanha' }] },
];

function actionFor(role, calls = []) {
  const store = {
    auth: { getUser: async () => ({ data: { user: { id: 'user' } } }) },
    from: (table) => {
      let productId;
      return {
        select() { calls.push(['table', table]); return this; },
        eq(key, value) { calls.push(['eq', key, value]); if (key === 'product_id') productId = value; return this; },
        order(key, value) { calls.push(['order', key, value]); return this; },
        maybeSingle: async () => ({ data: { role } }),
        then(resolve) { return resolve({ data: rows.filter(row => row.product_id === productId), error: null }); },
      };
    },
  };
  const exports = {};
  runInThisContext('(function(require,exports){' + outputText + '\n})')(
    () => ({ createClient: async () => role ? store : null }), exports,
  );
  return exports.getProductPriceHistory;
}

test('price history queries only the product opened and asks for newest changes first', async () => {
  const calls = [];
  const result = await actionFor('administrator', calls)(target);
  assert.deepEqual(result.entries.map(row => [row.id, row.scope, row.priceGross]), [
    ['base', 'Preço base', 1.45], ['machine', 'Máquina Castanha', 1.60],
  ]);
  assert.deepEqual(calls.slice(2), [
    ['table', 'product_price_history'],
    ['eq', 'product_id', target],
    ['order', 'changed_at', { ascending: false }],
    ['order', 'id', { ascending: false }],
  ]);
});

test('invalid input, no session and non-administrators cannot query the history', async () => {
  const calls = [];
  assert.match((await actionFor('administrator', calls)('invalid')).error, /Produto inválido/);
  assert.match((await actionFor(null, calls)(target)).error, /Inicia sessão/);
  assert.match((await actionFor('operator', calls)(target)).error, /Não tens acesso/);
  assert.equal(calls.some(entry => entry.includes('product_price_history')), false);
});

test('catalog no longer loads global history or offers machine pricing', async () => {
  const page = await readFile(new URL('../src/app/products/page.tsx', import.meta.url),'utf8');
  assert.doesNotMatch(page, /product_price_history|Histórico de preços/);
  assert.doesNotMatch(page, /Preços por máquina|machine_product_prices/);
});
