import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('global wordmark uses the brand green and links to the dashboard', async () => {
  const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
  const [layout, header, svg, css] = await Promise.all([
    read('src/app/layout.tsx'), read('src/components/brand-header.tsx'),
    read('public/brand/vending-manager-the-x.svg'), read('src/app/globals.css')
  ]);
  assert.match(layout, /<BrandHeader \/>\{children\}/);
  assert.match(header, /<Link href="\/dashboard"/);
  assert.match(header, /Vending Manager · The X/);
  assert.match(svg, /<title[^>]*>Vending Manager · The X<\/title>/);
  assert.match(svg, /fill="#087e70"/);
  assert.match(css, /--brand: #087e70/);
  assert.doesNotMatch(svg, /<script|https?:[^"]*(?:\.js|\.css)/i);
});
