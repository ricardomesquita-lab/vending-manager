import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { runInThisContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const source = await readFile(new URL('../src/features/products/product-catalogue-search.tsx', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
const require = createRequire(import.meta.url);
function render(panel, query = "", isAdmin = true, visited = panel === "create") {
  const values = [panel, visited, query];
  const react = { useState: () => [values.shift(), () => {}], useRef: () => ({ current: null }), useEffect: () => {} };
  const exports = {};
  runInThisContext('(function(require,exports){' + outputText + '\n})')(key => key === 'react' ? react : require(key), exports);
  const names = ['Água Exemplo', 'Bolacha Teste'];
  return renderToStaticMarkup(createElement(exports.ProductCatalogueSearch, {
    entries: names.map(name => ({ id: name, name, category: name.startsWith('Água') ? 'Bebidas' : 'Snacks',
      row: createElement('tr', { key: name }, createElement('td', null, name)),
    })),
    catalogueError: false,
    createContent: isAdmin ? createElement('form', null, 'Criar produto teste') : null,
    removedContent: createElement('details', null, createElement('summary', null, 'Produtos eliminados')),
  }));
}

test('search input and two entry buttons are shown initially; creation is limited to owners', () => {
  const html = render(null);
  assert.deepEqual([...html.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map(match => match[1]), ['Novo Produto', 'Lista Completa']);
  assert.match(html, /type="search" aria-label="Pesquisar produtos"/);
  assert.doesNotMatch(html, /<form|<table|Produtos eliminados/);
  assert.doesNotMatch(render(null, '', false), /Novo Produto/);
});

test('each panel only shows its own contents, including previously deleted products inside the list', () => {
  assert.match(render('create'), /<form>Criar produto teste/);
  assert.match(render('create'), /type="search"/);
  assert.doesNotMatch(render('create'), /<table/);
  assert.match(render('search', 'agua bebidas'), /type="search".*Água Exemplo/);
  assert.doesNotMatch(render('search', 'agua bebidas'), /Bolacha Teste|Criar produto teste|Produtos eliminados/);
  assert.doesNotMatch(render('search'), /<table/);
  assert.match(render('list', 'agua'), /Água Exemplo.*Bolacha Teste.*Produtos eliminados/);
  assert.match(render('list', 'agua'), /type="search"/);
  assert.doesNotMatch(render('list', 'agua'), /Criar produto teste/);
  assert.match(render('list', 'agua', true, true), /id="products-create"[^>]+hidden=""/);
});
