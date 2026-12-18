import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { runInThisContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = await readFile(new URL('../src/app/sales/page.tsx', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
});

const movements = [
  { id: 'a', machine_id: 'preta', operation_date: '2026-12-18', operation_type: 'collection', amount: '30.00' },
  { id: 'b', machine_id: 'preta', operation_date: '2026-12-18', operation_type: 'float_reinforcement', amount: '5.00' },
  { id: 'c', machine_id: 'outra', operation_date: '2026-12-15', operation_type: 'withdrawal', amount: '12.45' },
];

async function render(filters) {
  const conditions = [];
  const query = {
    select() { return this; },
    order() { return this; },
    eq(column, value) { conditions.push([column, value]); return this; },
    then(resolve) {
      return resolve({ data: movements.filter(row => conditions.every(([column, value]) => row[column] === value)), error: null });
    },
  };
  const createClient = async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'owner' } } }) },
    from: table => table === 'cash_operations' ? query : {
      select: () => ({ order: async () => ({ data: [{ id: 'preta', name: 'Preta' }, { id: 'outra', name: 'Outra' }], error: null }) }),
    },
  });
  const mocks = {
    'next/link': ({ children, ...props }) => createElement('a', props, children),
    'next/navigation': { redirect() { assert.fail('Unexpected redirect'); } },
    '@/components/phase-two-nav': { PhaseTwoNav: () => null },
    '@/lib/postgres/server': { createClient },
  };
  const output = {};
  runInThisContext('(function(require,exports){' + outputText + '\n})')(
    (path) => path in mocks ? mocks[path] : require(path), output,
  );
  const element = await output.default({ searchParams: Promise.resolve(filters) });
  return { html: renderToStaticMarkup(element), conditions };
}

test('Vendas shows just the recorded date on each row, keeping same-day cash entries separate', async () => {
  const { html } = await render({});
  assert.equal((html.match(/<time[^>]+>18\/12\/2026<\/time>/g) ?? []).length, 2);
  assert.match(html, /<time[^>]+>15\/12\/2026<\/time>/);
  assert.match(html, />30,00\s*€<\/td><td[^>]*>—<\/td>/);
  assert.match(html, />—<\/td><td[^>]*>5,00\s*€<\/td>/);
  assert.equal((html.match(/type="date"/g) ?? []).length, 1);
  assert.doesNotMatch(html, /name="(?:from|to)"/);
});

test('Vendas filters by exact movement date and machine, without requiring a period', async () => {
  const { html, conditions } = await render({ machine: 'preta', date: '2026-12-18' });
  assert.deepEqual(conditions, [['machine_id', 'preta'], ['operation_date', '2026-12-18']]);
  assert.doesNotMatch(html, /15\/12\/2026|12,45/);
  assert.match(html, /Limpar filtros/);
  const empty = await render({ date: '2026-12-16' });
  assert.match(empty.html, /Sem movimentos nesta data/);
  assert.deepEqual((await render({ date: '2026-02-31' })).conditions, []);
});
